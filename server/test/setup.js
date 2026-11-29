// Runs before each test file, before the app is imported. server/.env is never
// loaded: tests can't reach Atlas, send real email (Resend) or upload to Cloudinary.
import { afterAll, beforeEach, inject } from 'vitest';

Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: inject('mongoUri'),
  APP_URL: 'http://localhost:5173',
  ALLOWED_ORIGINS: 'http://localhost:5173',
  RESEND_API_KEY: '',
  CLOUDINARY_CLOUD_NAME: '',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  CRON_SECRET: 'test-cron-secret',
});

if (!process.env.MONGODB_URI.startsWith('mongodb://127.0.0.1')) {
  throw new Error('Refusing to run tests against a non-local database');
}

const { connectDB } = await import('../src/db/connect.js');
const mongoose = (await import('mongoose')).default;
await connectDB();

// Many tests sign in from the same "IP"; reset the login/demo rate limits between tests.
beforeEach(async () => {
  await mongoose.connection.db.collection('ratelimits').deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
});
