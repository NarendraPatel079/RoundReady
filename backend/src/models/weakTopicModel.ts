import mongoose, { Schema } from "mongoose";

const weakTopicSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    topic: { type: String, required: true, trim: true, maxlength: 120 },
    lastScore: { type: Number, required: true },
    occurrences: { type: Number, required: true, default: 1 },
  },
  { timestamps: true }
);

weakTopicSchema.index({ userId: 1, topic: 1 }, { unique: true });

export const WeakTopicModel =
  mongoose.models.WeakTopic ?? mongoose.model("WeakTopic", weakTopicSchema);
