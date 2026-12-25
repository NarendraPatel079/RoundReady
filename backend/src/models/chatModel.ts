import mongoose, { Schema } from "mongoose";

const chatSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { timestamps: true }
);

chatSchema.index({ userId: 1, updatedAt: -1 });

export const ChatModel = mongoose.models.Chat ?? mongoose.model("Chat", chatSchema);
