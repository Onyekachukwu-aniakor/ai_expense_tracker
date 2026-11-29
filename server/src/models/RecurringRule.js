import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON, TRANSACTION_TYPES } from './_shared.js';

// A repeating income, expense or transfer (scope §6.5). Occurrence n falls on
// startDate + n × interval × frequency, so monthly rules keep their day of month.
const recurringRuleSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    // Template for each posted transaction
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    amount: { type: Number, required: true, min: 1 }, // pence
    note: { type: String, default: '', trim: true },
    categoryId: { type: ObjectId, ref: 'Category', default: null },
    accountId: { type: ObjectId, ref: 'Account', default: null },
    toAccountId: { type: ObjectId, ref: 'Account', default: null },
    costCentreId: { type: ObjectId, ref: 'CostCentre', default: null },
    paidBy: { type: String, enum: ['company', 'personal', null], default: null },
    // Schedule
    frequency: { type: String, enum: ['daily', 'weekly', 'monthly', 'yearly'], required: true },
    interval: { type: Number, default: 1, min: 1, max: 12 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, default: null },
    maxOccurrences: { type: Number, default: null },
    nextIndex: { type: Number, default: 0 }, // index of the next occurrence (skipped ones included)
    postedCount: { type: Number, default: 0 },
    nextRunAt: { type: Date, default: null }, // null = series finished
    lastPostedAt: { type: Date, default: null },
    paused: { type: Boolean, default: false },
    // Company approval: approved once, then occurrences post as approved. Individuals: always approved.
    status: { type: String, enum: ['draft', 'pending_manager', 'pending_finance', 'approved', 'returned', 'rejected'], default: 'approved' },
    currentApproverId: { type: ObjectId, ref: 'User', default: null },
    returnedAtStep: { type: String, enum: ['manager', 'finance', null], default: null },
    returnedAmount: { type: Number, default: null },
    submittedAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    remindedAt: { type: Date, default: null },
    billReminderFor: { type: Date, default: null }, // occurrence the "due in 3 days" alert was sent for
  },
  { timestamps: true, toJSON },
);

recurringRuleSchema.index({ status: 1, paused: 1, nextRunAt: 1 });
recurringRuleSchema.index({ workspaceId: 1, createdBy: 1 });

export const RecurringRule = mongoose.model('RecurringRule', recurringRuleSchema);
