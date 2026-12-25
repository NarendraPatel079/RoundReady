import { ChatModel } from "#models/chatModel";
import { DailyUsageModel } from "#models/dailyUsageModel";
import { MessageModel } from "#models/messageModel";
import { UserModel } from "#models/userModel";
import type {
  AnswerEvaluation,
  ChatRecord,
  InterviewQuestionSet,
  MessageKind,
  MessageMeta,
  MessageRecord,
  MessageRole,
  StoredUser,
} from "#types/domain";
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
  structuredData?: InterviewQuestionSet | AnswerEvaluation;
  meta?: MessageMeta;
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
  structuredData?: InterviewQuestionSet | AnswerEvaluation;
  meta?: MessageMeta;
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
    createdAt: toIso(doc.createdAt),
  };
}

export function createMongoRepositories(): {
  userRepo: UserRepository;
  chatRepo: ChatRepository;
  messageRepo: MessageRepository;
  usageRepo: UsageRepository;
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

  return { userRepo, chatRepo, messageRepo, usageRepo };
}
