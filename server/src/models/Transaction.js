import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON, TRANSACTION_TYPES, TRANSACTION_STATUSES } from './_shared.js';

const transactionSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    // Pence. Positive, except Finance reversal entries (reversalOf set), which are negative.
    amount: {
      type: Number,
      required: true,
      validate: { validator: (v) => Number.isInteger(v) && v !== 0, message: 'Amount must be a whole, non-zero number of pence' },
    },
    date: { type: Date, required: true },
    accountId: { type: ObjectId, ref: 'Account', default: null },
    toAccountId: { type: ObjectId, ref: 'Account', default: null }, // transfers only
    categoryId: { type: ObjectId, ref: 'Category', default: null },
    costCentreId: { type: ObjectId, ref: 'CostCentre', default: null },
    paymentMethod: { type: String, default: null },
    note: { type: String, default: '', trim: true },
    tags: { type: [String], default: [] },
    receipt: {
      uploadId: { type: ObjectId, ref: 'Upload' },
      format: { type: String },
      contentType: { type: String },
    },
    recurringRuleId: { type: ObjectId, ref: 'RecurringRule', default: null },
    // Company only
    paidBy: { type: String, enum: ['company', 'personal', null], default: null },
    reimbursedAt: { type: Date, default: null },
    reimbursedBy: { type: ObjectId, ref: 'User', default: null },
    reversalOf: { type: ObjectId, ref: 'Transaction', default: null },
    // Individual workspaces are always `approved`.
    status: { type: String, enum: TRANSACTION_STATUSES, default: 'approved' },
    currentApproverId: { type: ObjectId, ref: 'User', default: null },
    returnedAtStep: { type: String, enum: ['manager', 'finance', null], default: null },
    returnedAmount: { type: Number, default: null }, // amount when returned; a changed amount restarts at the line manager
    remindedAt: { type: Date, default: null }, // approval reminder sent
    submittedAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON },
);

transactionSchema.index({ workspaceId: 1, date: -1 });
transactionSchema.index({ workspaceId: 1, categoryId: 1, date: -1 });
transactionSchema.index({ workspaceId: 1, status: 1, currentApproverId: 1 });
transactionSchema.index({ workspaceId: 1, paidBy: 1, reimbursedAt: 1 });
transactionSchema.index({ workspaceId: 1, createdBy: 1, status: 1 });
transactionSchema.index({ note: 'text' });

export const Transaction = mongoose.model('Transaction', transactionSchema);
