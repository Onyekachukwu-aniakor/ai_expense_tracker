// Prevents the same alert (budget/income + threshold) being sent twice in one period.
import mongoose from 'mongoose';
import { Schema, ObjectId } from './_shared.js';

const alertLogSchema = new Schema(
  {
    workspaceId: { type: ObjectId, required: true },
    kind: { type: String, enum: ['budget', 'income'], required: true },
    budgetId: { type: ObjectId, default: null },
    threshold: { type: Number, required: true },
    periodStart: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

alertLogSchema.index({ workspaceId: 1, kind: 1, budgetId: 1, threshold: 1, periodStart: 1 }, { unique: true });

export const AlertLog = mongoose.model('AlertLog', alertLogSchema);
