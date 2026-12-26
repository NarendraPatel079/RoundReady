import mongoose, { Schema } from "mongoose";

const fileSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    chatId: { type: String, required: true, index: true },
    fileName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sectionCount: { type: Number, required: true, default: 1 },
    chunkCount: { type: Number, required: true, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

fileSchema.index({ userId: 1, chatId: 1, createdAt: 1 });

export const FileModel = mongoose.models.UserFile ?? mongoose.model("UserFile", fileSchema);
