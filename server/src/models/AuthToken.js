import mongoose from 'mongoose';
import { Schema, ObjectId } from './_shared.js';

const authTokenSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['verify_email', 'reset_password'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 }, // TTL index
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const AuthToken = mongoose.model('AuthToken', authTokenSchema);
