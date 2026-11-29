import mongoose from 'mongoose';

export const { Schema } = mongoose;
export const ObjectId = Schema.Types.ObjectId;

// JSON output: `_id` becomes `id`, no `__v`.
export const toJSON = {
  versionKey: false,
  transform(_doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    return ret;
  },
};

export const ROLES = ['owner', 'admin', 'finance', 'member', 'auditor'];
export const PERIODS = ['daily', 'weekly', 'monthly', 'yearly'];
export const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'savings', 'other'];
export const TRANSACTION_TYPES = ['income', 'expense', 'transfer'];
export const TRANSACTION_STATUSES = ['draft', 'pending_manager', 'pending_finance', 'approved', 'returned', 'rejected'];
