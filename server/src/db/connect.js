// One cached Mongoose connection per process / serverless function instance
// (project-scope.md §17). Warm requests reuse it instead of reconnecting.
import mongoose from 'mongoose';
import { env } from '../config/env.js';

const cached = globalThis.__mongoose ?? { conn: null, promise: null };
globalThis.__mongoose = cached;

export async function connectDB() {
  if (cached.conn) return cached.conn;
  cached.promise ??= mongoose.connect(env.MONGODB_URI, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 5000,
    autoIndex: !env.isProduction, // in production run `npm run db:indexes` instead
  });
  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null; // allow a retry on the next request
    throw err;
  }
  return cached.conn;
}
