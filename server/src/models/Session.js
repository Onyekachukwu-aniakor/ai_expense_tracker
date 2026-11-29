import mongoose from 'mongoose';
import { Schema, ObjectId } from './_shared.js';

// `tokenHash` is the SHA-256 of the cookie value, so a database leak can't be
// used to sign in.
const sessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: '' },
    expiresAt: { type: Date, required: true, expires: 0 }, // TTL index
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const Session = mongoose.model('Session', sessionSchema);
