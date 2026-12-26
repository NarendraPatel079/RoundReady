import { ChatModel } from "#models/chatModel";
import { ChunkModel } from "#models/chunkModel";
import { DailyUsageModel } from "#models/dailyUsageModel";
import { FileModel } from "#models/fileModel";
import { MessageModel } from "#models/messageModel";
import { UserModel } from "#models/userModel";
import type {
  AnswerEvaluation,
  ChatRecord,
  ChunkRecord,
  Citation,
  FileRecord,
  InterviewQuestionSet,
  MessageKind,
  MessageMeta,
  MessageRecord,
  MessageRole,
  RetrievedChunkMatch,
  StoredUser,
  ToolRunData,
} from "#types/domain";
import { cosineSimilarity } from "#utils/cosineSimilarity";
import { HttpError } from "#utils/httpError";

export interface UserRepository {
  findByEmail(email: string): Promise<StoredUser | null>;
  findById(id: string): Promise<StoredUser | null>;
  create(input: { email: string; name: string; passwordHash: string }): Promise<StoredUser>;
}

export interface ChatRepository {
  listByUser(userId: string): Promise<ChatRecord[]>;
  findByIdForUser(chatId: string, userId: string): Promise<ChatRecord | null>;
  create(userId: string, title: string): Promise<ChatRecord>;
  renameForUser(chatId: string, userId: string, title: string): Promise<ChatRecord | null>;
  touch(chatId: string, userId: string): Promise<void>;
  deleteForUser(chatId: string, userId: string): Promise<boolean>;
}

export interface CreateMessageInput {
  chatId: string;
  userId: string;
  role: MessageRole;
  kind: MessageKind;
  content: string;
  structuredData?: InterviewQuestionSet | AnswerEvaluation | ToolRunData;
  meta?: MessageMeta;
  citations?: Citation[];
  grounded?: boolean;
}

export interface MessageRepository {
  listByChatForUser(chatId: string, userId: string): Promise<MessageRecord[]>;
  listRecentForContext(chatId: string, userId: string, limit: number): Promise<MessageRecord[]>;
  create(input: CreateMessageInput): Promise<MessageRecord>;
  deleteLastAssistantMessage(chatId: string, userId: string): Promise<MessageRecord | null>;
  deleteAllByChatForUser(chatId: string, userId: string): Promise<void>;
}

export interface UsageRepository {
  getCount(userId: string, dateKey: string): Promise<number>;
  tryConsume(userId: string, dateKey: string, limit: number): Promise<{ allowed: boolean; count: number }>;
  refund(userId: string, dateKey: string): Promise<void>;
}

export interface FileRepository {
  countByUser(userId: string): Promise<number>;
  listByChatForUser(chatId: string, userId: string): Promise<FileRecord[]>;
  findByIdForUser(fileId: string, userId: string): Promise<FileRecord | null>;
  create(input: Omit<FileRecord, "id" | "createdAt">): Promise<FileRecord>;
  deleteForUser(fileId: string, userId: string): Promise<boolean>;
  deleteAllByChatForUser(chatId: string, userId: string): Promise<void>;
}

export interface ChunkRepository {
  insertMany(chunks: ChunkRecord[]): Promise<void>;
  deleteByFileForUser(fileId: string, userId: string): Promise<number>;
  deleteByChatForUser(chatId: string, userId: string): Promise<number>;
  searchSimilarForUser(params: {
    userId: string;
    chatId: string;
    queryEmbedding: number[];
    topK: number;
    vectorIndexName: string;
  }): Promise<RetrievedChunkMatch[]>;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? new Date().toISOString());
}

function mapUser(doc: {
  _id: unknown;
  email: string;
  name: string;
  passwordHash: string;
  createdAt?: Date;
}): StoredUser {
  return {
    id: String(doc._id),
    email: doc.email,
    name: doc.name,
    passwordHash: doc.passwordHash,
    createdAt: toIso(doc.createdAt),
  };
}

function mapChat(doc: {
  _id: unknown;
  userId: string;
  title: string;
  createdAt?: Date;
  updatedAt?: Date;
}): ChatRecord {
  return {
    id: String(doc._id),
    userId: doc.userId,
    title: doc.title,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

function mapMessage(doc: {
  _id: unknown;
  chatId: string;
  userId: string;
  role: MessageRole;
  kind?: MessageKind;
  content: string;
  structuredData?: InterviewQuestionSet | AnswerEvaluation | ToolRunData;
  meta?: MessageMeta;
  citations?: Citation[];
  grounded?: boolean;
  createdAt?: Date;
}): MessageRecord {
  return {
    id: String(doc._id),
    chatId: doc.chatId,
    userId: doc.userId,
    role: doc.role,
    kind: doc.kind ?? "text",
    content: doc.content,
    structuredData: doc.structuredData,
    meta: doc.meta,
    citations: doc.citations,
    grounded: doc.grounded,
    createdAt: toIso(doc.createdAt),
  };
}

function mapFile(doc: {
  _id: unknown;
  userId: string;
  chatId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sectionCount?: number;
  chunkCount?: number;
  createdAt?: Date;
}): FileRecord {
  return {
    id: String(doc._id),
    userId: doc.userId,
    chatId: doc.chatId,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    sectionCount: doc.sectionCount ?? 1,
    chunkCount: doc.chunkCount ?? 0,
    createdAt: toIso(doc.createdAt),
  };
}

export function createMongoRepositories(): {
  userRepo: UserRepository;
  chatRepo: ChatRepository;
  messageRepo: MessageRepository;
  usageRepo: UsageRepository;
  fileRepo: FileRepository;
  chunkRepo: ChunkRepository;
} {
  const userRepo: UserRepository = {
    async findByEmail(email) {
      const doc = await UserModel.findOne({ email }).lean();
      return doc ? mapUser(doc as never) : null;
    },
    async findById(id) {
      try {
        const doc = await UserModel.findById(id).lean();
        return doc ? mapUser(doc as never) : null;
      } catch {
        return null;
      }
    },
    async create(input) {
      try {
        const doc = await UserModel.create(input);
        return mapUser(doc.toObject() as never);
      } catch (err) {
        if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
          throw new HttpError(409, "An account with this email already exists", "email_exists");
        }
        throw err;
      }
    },
  };

  const chatRepo: ChatRepository = {
    async listByUser(userId) {
      const docs = await ChatModel.find({ userId }).sort({ updatedAt: -1 }).lean();
      return docs.map((d) => mapChat(d as never));
    },
    async findByIdForUser(chatId, userId) {
      try {
        const doc = await ChatModel.findOne({ _id: chatId, userId }).lean();
        return doc ? mapChat(doc as never) : null;
      } catch {
        return null;
      }
    },
    async create(userId, title) {
      const doc = await ChatModel.create({ userId, title });
      return mapChat(doc.toObject() as never);
    },
    async renameForUser(chatId, userId, title) {
      try {
        const doc = await ChatModel.findOneAndUpdate(
          { _id: chatId, userId },
          { $set: { title } },
          { returnDocument: "after" }
        ).lean();
        return doc ? mapChat(doc as never) : null;
      } catch {
        return null;
      }
    },
    async touch(chatId, userId) {
      await ChatModel.updateOne({ _id: chatId, userId }, { $set: { updatedAt: new Date() } });
    },
    async deleteForUser(chatId, userId) {
      try {
        const result = await ChatModel.deleteOne({ _id: chatId, userId });
        return result.deletedCount > 0;
      } catch {
        return false;
      }
    },
  };

  const messageRepo: MessageRepository = {
    async listByChatForUser(chatId, userId) {
      const docs = await MessageModel.find({ chatId, userId }).sort({ createdAt: 1 }).lean();
      return docs.map((d) => mapMessage(d as never));
    },
    async listRecentForContext(chatId, userId, limit) {
      const docs = await MessageModel.find({ chatId, userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return docs.reverse().map((d) => mapMessage(d as never));
    },
    async create(input) {
      const doc = await MessageModel.create(input);
      return mapMessage(doc.toObject() as never);
    },
    async deleteLastAssistantMessage(chatId, userId) {
      const last = await MessageModel.findOne({ chatId, userId, role: "assistant" })
        .sort({ createdAt: -1 })
        .lean();
      if (!last) {
        return null;
      }
      await MessageModel.deleteOne({ _id: last._id, userId });
      return mapMessage(last as never);
    },
    async deleteAllByChatForUser(chatId, userId) {
      await MessageModel.deleteMany({ chatId, userId });
    },
  };

  const usageRepo: UsageRepository = {
    async getCount(userId, dateKey) {
      const doc = await DailyUsageModel.findOne({ userId, dateKey }).lean();
      return doc ? Number((doc as { count?: number }).count ?? 0) : 0;
    },
    async tryConsume(userId, dateKey, limit) {
      // Atomic conditional increment prevents concurrent requests from bypassing the daily cap.
      const existing = await DailyUsageModel.findOneAndUpdate(
        { userId, dateKey, count: { $lt: limit } },
        { $inc: { count: 1 } },
        { returnDocument: "after" }
      ).lean();
      if (existing) {
        return { allowed: true, count: Number((existing as { count?: number }).count ?? 1) };
      }

      try {
        const created = await DailyUsageModel.create({ userId, dateKey, count: 1 });
        return { allowed: true, count: created.count };
      } catch (err) {
        if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
          const retry = await DailyUsageModel.findOneAndUpdate(
            { userId, dateKey, count: { $lt: limit } },
            { $inc: { count: 1 } },
            { returnDocument: "after" }
          ).lean();
          if (retry) {
            return { allowed: true, count: Number((retry as { count?: number }).count ?? 1) };
          }
          const current = await usageRepo.getCount(userId, dateKey);
          return { allowed: false, count: current };
        }
        throw err;
      }
    },
    async refund(userId, dateKey) {
      await DailyUsageModel.updateOne(
        { userId, dateKey, count: { $gt: 0 } },
        { $inc: { count: -1 } }
      );
    },
  };

  const fileRepo: FileRepository = {
    async countByUser(userId) {
      return FileModel.countDocuments({ userId });
    },
    async listByChatForUser(chatId, userId) {
      const docs = await FileModel.find({ chatId, userId }).sort({ createdAt: 1 }).lean();
      return docs.map((d) => mapFile(d as never));
    },
    async findByIdForUser(fileId, userId) {
      try {
        const doc = await FileModel.findOne({ _id: fileId, userId }).lean();
        return doc ? mapFile(doc as never) : null;
      } catch {
        return null;
      }
    },
    async create(input) {
      const doc = await FileModel.create(input);
      return mapFile(doc.toObject() as never);
    },
    async deleteForUser(fileId, userId) {
      try {
        const result = await FileModel.deleteOne({ _id: fileId, userId });
        return result.deletedCount > 0;
      } catch {
        return false;
      }
    },
    async deleteAllByChatForUser(chatId, userId) {
      await FileModel.deleteMany({ chatId, userId });
    },
  };

  const chunkRepo: ChunkRepository = {
    async insertMany(chunks) {
      if (chunks.length === 0) return;
      await ChunkModel.insertMany(chunks);
    },
    async deleteByFileForUser(fileId, userId) {
      const result = await ChunkModel.deleteMany({ fileId, userId });
      return result.deletedCount ?? 0;
    },
    async deleteByChatForUser(chatId, userId) {
      const result = await ChunkModel.deleteMany({ chatId, userId });
      return result.deletedCount ?? 0;
    },
    async searchSimilarForUser({ userId, chatId, queryEmbedding, topK, vectorIndexName }) {
      const runCosineFallback = async (reason: string): Promise<RetrievedChunkMatch[]> => {
        const docs = await ChunkModel.find({ userId, chatId }).lean();
        const ranked = docs
          .map((d) => {
            const chunk = d as {
              fileId: string;
              fileName: string;
              section: string;
              text: string;
              embedding: number[];
            };
            return {
              fileId: chunk.fileId,
              fileName: chunk.fileName,
              section: chunk.section,
              text: chunk.text,
              score: cosineSimilarity(queryEmbedding, chunk.embedding),
            };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, topK);

        const topScore = ranked[0]?.score ?? 0;
        console.warn(
          `RAG cosine fallback (${reason}): scanned=${docs.length}, topScore=${topScore.toFixed(4)}`
        );
        return ranked;
      };

      try {
        const docs = await ChunkModel.aggregate<RetrievedChunkMatch>([
          {
            $vectorSearch: {
              index: vectorIndexName,
              path: "embedding",
              queryVector: queryEmbedding,
              numCandidates: Math.max(topK * 10, 50),
              limit: topK,
              filter: { userId, chatId },
            },
          },
          {
            $project: {
              _id: 0,
              fileId: 1,
              fileName: 1,
              section: 1,
              text: 1,
              score: { $meta: "vectorSearchScore" },
            },
          },
        ]);

        if (docs.length > 0) {
          return docs;
        }
        // MongoDB Atlas $vectorSearch silently returns [] if the index is missing or still building.
        return await runCosineFallback(`$vectorSearch index "${vectorIndexName}" returned 0 hits`);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        return await runCosineFallback(`$vectorSearch error: ${reason}`);
      }
    },
  };

  return { userRepo, chatRepo, messageRepo, usageRepo, fileRepo, chunkRepo };
}
