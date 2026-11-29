import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

// One document per approval action; together they form an expense's timeline (scope §6.8).
const approvalSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    transactionId: { type: ObjectId, ref: 'Transaction', default: null },
    recurringRuleId: { type: ObjectId, ref: 'RecurringRule', default: null },
    step: { type: String, enum: ['manager', 'finance', null], default: null },
    action: { type: String, enum: ['submit', 'approve', 'return', 'reject', 'withdraw', 'auto_approve'], required: true },
    actorId: { type: ObjectId, ref: 'User', required: true },
    comment: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON },
);

approvalSchema.index({ transactionId: 1, createdAt: 1 });
approvalSchema.index({ recurringRuleId: 1, createdAt: 1 });
approvalSchema.index({ workspaceId: 1, createdAt: -1 });

export const Approval = mongoose.model('Approval', approvalSchema);
