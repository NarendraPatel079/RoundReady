import mongoose, { Schema } from "mongoose";

const dailyUsageSchema = new Schema(
  {
    userId: { type: String, required: true },
    dateKey: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

dailyUsageSchema.index({ userId: 1, dateKey: 1 }, { unique: true });

export const DailyUsageModel =
  mongoose.models.DailyUsage ?? mongoose.model("DailyUsage", dailyUsageSchema);
