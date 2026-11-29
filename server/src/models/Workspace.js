import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

const workspaceSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['individual', 'company'], required: true },
    logoUrl: { type: String, default: null },
    timezone: { type: String, default: 'Europe/London' },
    logoUploadId: { type: ObjectId, ref: 'Upload', default: null },
    accentColor: { type: String, default: 'lime' }, // lime | sky | violet | orange | mint | pink
    weekStartDay: { type: Number, min: 1, max: 7, default: 1 }, // 1 = Monday … 7 = Sunday
    monthStartDay: { type: Number, min: 1, max: 28, default: 1 }, // financial month start
    ownerId: { type: ObjectId, ref: 'User', required: true },
    pendingOwnerId: { type: ObjectId, ref: 'User', default: null },
    approvalSettings: {
      autoApproveLimit: { type: Number, default: null }, // pence; null = off
      receiptRequiredAbove: { type: Number, default: 2500 }, // £25
      reminderDays: { type: Number, default: 3 },
    },
    isDemo: { type: Boolean, default: false },
    demoExpiresAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON },
);

export const Workspace = mongoose.model('Workspace', workspaceSchema);
