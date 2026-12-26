import mongoose, { Schema } from "mongoose";

const studyPlanSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    weakTopics: { type: [String], required: true, default: [] },
    hoursPerWeek: { type: Number, required: true },
    weeks: { type: Number, required: true },
    planData: { type: Schema.Types.Mixed, required: true },
    approvedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

export const StudyPlanModel =
  mongoose.models.StudyPlan ?? mongoose.model("StudyPlan", studyPlanSchema);
