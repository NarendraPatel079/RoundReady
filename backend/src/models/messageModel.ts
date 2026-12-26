import mongoose, { Schema } from "mongoose";

const messageSchema = new Schema(
  {
    chatId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    kind: {
      type: String,
      enum: ["text", "questions", "evaluation", "tools", "plan_proposal"],
      default: "text",
    },
    content: { type: String, required: true },
    structuredData: { type: Schema.Types.Mixed, default: undefined },
    meta: { type: Schema.Types.Mixed, default: undefined },
    citations: { type: Schema.Types.Mixed, default: undefined },
    grounded: { type: Boolean, default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

messageSchema.index({ chatId: 1, userId: 1, createdAt: 1 });

export const MessageModel = mongoose.models.Message ?? mongoose.model("Message", messageSchema);
