import { Router, type RequestHandler } from "express";
import multer from "multer";
import type { createFileController } from "#controllers/fileController";
import { HttpError } from "#utils/httpError";
import { isAllowedFile } from "#utils/isAllowedFile";

export function createFileRouter(
  controller: ReturnType<typeof createFileController>,
  requireAuth: RequestHandler,
  maxFileSizeMb: number,
  uploadLimiter: RequestHandler
): Router {
  const router = Router();
  // Keep uploads strictly in RAM — Render free tier has an ephemeral disk.
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSizeMb * 1024 * 1024 },
    // Validate extension before Multer enforces fileSize so a large .png/.mp4
    // gets a clear 400 unsupported_file_type instead of a misleading 413.
    fileFilter(_req, file, cb) {
      if (!isAllowedFile(file.originalname)) {
        cb(
          new HttpError(
            400,
            "Unsupported file type. Allowed: PDF, DOCX, TXT, MD.",
            "unsupported_file_type"
          )
        );
        return;
      }
      cb(null, true);
    },
  });

  router.use(requireAuth);
  router.get("/", controller.listFiles);
  router.post("/", uploadLimiter, upload.single("file"), controller.uploadFile);
  router.delete("/:fileId", controller.deleteFile);

  return router;
}
