import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON, PERIODS } from './_shared.js';

const budgetSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true, index: true },
    categoryId: { type: ObjectId, ref: 'Category', default: null }, // null = overall budget
    costCentreId: { type: ObjectId, default: null },
    period: { type: String, enum: PERIODS, required: true },
    amount: { type: Number, required: true, min: 1 }, // pence
    rollover: { type: Boolean, default: false }, // stored now, applied in Phase 3
    startDate: { type: Date, default: () => new Date() },
  },
  { timestamps: true, toJSON },
);

export const Budget = mongoose.model('Budget', budgetSchema);
