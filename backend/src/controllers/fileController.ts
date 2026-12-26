import type { Request, Response } from "express";
import type {
  ChatRepository,
  ChunkRepository,
  FileRepository,
} from "#repositories/mongoRepositories";
import type { AiClient } from "#services/aiClientService";
import { HttpError } from "#utils/httpError";
import { isAllowedFile } from "#utils/isAllowedFile";
import { sanitizeFilename } from "#utils/sanitizeFilename";

export function createFileController(deps: {
  chatRepo: ChatRepository;
  fileRepo: FileRepository;
  chunkRepo: ChunkRepository;
  aiClient: AiClient;
  maxFilesPerUser: number;
  maxFileSizeMb: number;
}) {
  return {
    async listFiles(req: Request, res: Response): Promise<void> {
      const userId = req.user!.id;
      const chatId = String(req.query.chatId ?? "").trim();
      if (!chatId) {
        throw new HttpError(400, "chatId query parameter is required", "validation_error");
      }
      const chat = await deps.chatRepo.findByIdForUser(chatId, userId);
      if (!chat) {
        throw new HttpError(404, "Chat not found", "chat_not_found");
      }

      const [files, usedFiles] = await Promise.all([
        deps.fileRepo.listByChatForUser(chatId, userId),
        deps.fileRepo.countByUser(userId),
      ]);
      res.json({
        files,
        quota: {
          usedFiles,
          maxFilesPerUser: deps.maxFilesPerUser,
          maxFileSizeMb: deps.maxFileSizeMb,
        },
      });
    },

    async uploadFile(req: Request, res: Response): Promise<void> {
      const userId = req.user!.id;
      const chatId = String(req.body?.chatId ?? "").trim();
      if (!chatId) {
        throw new HttpError(400, "chatId is required", "validation_error");
      }
      const file = req.file;
      if (!file) {
        throw new HttpError(400, "No file uploaded", "validation_error");
      }
      if (!isAllowedFile(file.originalname)) {
        throw new HttpError(
          400,
          "Unsupported file type. Allowed: PDF, DOCX, TXT, MD.",
          "unsupported_file_type"
        );
      }

      const chat = await deps.chatRepo.findByIdForUser(chatId, userId);
      if (!chat) {
        throw new HttpError(404, "Chat not found", "chat_not_found");
      }

      const existingCount = await deps.fileRepo.countByUser(userId);
      if (existingCount >= deps.maxFilesPerUser) {
        throw new HttpError(
          429,
          `File limit of ${deps.maxFilesPerUser} files per user reached. Delete an older file first.`,
          "file_limit_reached"
        );
      }

      const safeName = sanitizeFilename(file.originalname);
      const ingested = await deps.aiClient.ingestDocument({
        buffer: file.buffer,
        fileName: safeName,
        mimeType: file.mimetype || "application/octet-stream",
      });

      const savedFile = await deps.fileRepo.create({
        userId,
        chatId,
        fileName: safeName,
        mimeType: file.mimetype || "application/octet-stream",
        sizeBytes: file.size,
        sectionCount: ingested.sectionCount,
        chunkCount: ingested.chunks.length,
      });

      await deps.chunkRepo.insertMany(
        ingested.chunks.map((c) => ({
          userId,
          fileId: savedFile.id,
          chatId,
          fileName: savedFile.fileName,
          section: c.section,
          chunkIndex: c.chunkIndex,
          text: c.text,
          embedding: c.embedding,
        }))
      );

      res.status(201).json({
        file: savedFile,
        quota: {
          usedFiles: existingCount + 1,
          maxFilesPerUser: deps.maxFilesPerUser,
          maxFileSizeMb: deps.maxFileSizeMb,
        },
      });
    },

    async deleteFile(req: Request, res: Response): Promise<void> {
      const userId = req.user!.id;
      const fileId = String(req.params.fileId ?? "");
      const existing = await deps.fileRepo.findByIdForUser(fileId, userId);
      if (!existing) {
        throw new HttpError(404, "File not found", "file_not_found");
      }

      // Remove chunks and embeddings alongside the file record.
      const deletedChunks = await deps.chunkRepo.deleteByFileForUser(fileId, userId);
      await deps.fileRepo.deleteForUser(fileId, userId);
      const usedFiles = await deps.fileRepo.countByUser(userId);

      res.json({
        status: "deleted",
        fileId,
        deletedChunks,
        quota: {
          usedFiles,
          maxFilesPerUser: deps.maxFilesPerUser,
          maxFileSizeMb: deps.maxFileSizeMb,
        },
      });
    },
  };
}
