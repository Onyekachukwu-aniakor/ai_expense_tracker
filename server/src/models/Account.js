import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON, ACCOUNT_TYPES } from './_shared.js';

const accountSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true, index: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ACCOUNT_TYPES, default: 'bank' },
    openingBalance: { type: Number, default: 0 }, // pence
    isDefault: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON },
);

export const Account = mongoose.model('Account', accountSchema);
