import mongoose, { Schema } from "mongoose";

const chunkSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    fileId: { type: String, required: true, index: true },
    chatId: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    section: { type: String, required: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chunkSchema.index({ userId: 1, fileId: 1 });
chunkSchema.index({ userId: 1, chatId: 1 });

export const ChunkModel =
  mongoose.models.DocumentChunk ?? mongoose.model("DocumentChunk", chunkSchema);
