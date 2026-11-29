import mongoose from 'mongoose';
import { Schema } from './_shared.js';

// Stored in MongoDB because in-memory counters don't work on serverless functions.
const rateLimitSchema = new Schema({
  _id: { type: String }, // e.g. "login:203.0.113.5"
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, expires: 0 }, // TTL index
});

export const RateLimit = mongoose.model('RateLimit', rateLimitSchema);
