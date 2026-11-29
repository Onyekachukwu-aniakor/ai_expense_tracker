import mongoose from 'mongoose';
import { Schema, ObjectId, toJSON } from './_shared.js';

const userSchema = new Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    emailVerifiedAt: { type: Date, default: null },
    avatarUrl: { type: String, default: null },
    avatarUploadId: { type: ObjectId, ref: 'Upload', default: null },
    onboardedAt: { type: Date, default: null },
    timezone: { type: String, default: 'Europe/London' },
    dateFormat: { type: String, default: 'DD/MM/YYYY' },
    notificationPrefs: { type: Schema.Types.Mixed, default: {} },
    lastWorkspaceId: { type: ObjectId, ref: 'Workspace', default: null },
    isDemo: { type: Boolean, default: false },
    demoExpiresAt: { type: Date, default: null },
    // Company demo: the three demo identities a visitor can switch between share a group id.
    demoGroupId: { type: String, default: null, index: true },
    demoRole: { type: String, enum: ['member', 'line_manager', 'finance', null], default: null },
  },
  {
    timestamps: true,
    toJSON: {
      ...toJSON,
      transform(doc, ret) {
        toJSON.transform(doc, ret);
        delete ret.passwordHash;
        return ret;
      },
    },
  },
);

export const User = mongoose.model('User', userSchema);
