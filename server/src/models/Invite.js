import mongoose from 'mongoose';
import { Schema, ObjectId } from './_shared.js';

// Email invite to a company workspace. The link token is stored hashed and expires after 7 days.
const inviteSchema = new Schema(
  {
    workspaceId: { type: ObjectId, ref: 'Workspace', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ['admin', 'finance', 'member', 'auditor'], required: true },
    lineManagerId: { type: ObjectId, ref: 'User', default: null },
    defaultCostCentreId: { type: ObjectId, ref: 'CostCentre', default: null },
    invitedBy: { type: ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.tokenHash;
        return ret;
      },
    },
  },
);

inviteSchema.index({ workspaceId: 1, email: 1 });

export const Invite = mongoose.model('Invite', inviteSchema);
