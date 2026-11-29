import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON, ROLES } from './_shared.js';

const membershipSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true },
    lineManagerId: { type: ObjectId, ref: 'User', default: null },
    defaultCostCentreId: { type: ObjectId, default: null },
    lastAccountId: { type: ObjectId, ref: 'Account', default: null },
    lastWeeklySummaryAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON },
);

membershipSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ workspaceId: 1, lineManagerId: 1 });
membershipSchema.index({ userId: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
