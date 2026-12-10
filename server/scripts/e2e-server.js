// API for end-to-end tests: starts a private in-memory MongoDB and the Express app.
// It never loads server/.env, so it can't reach Atlas, send real email or use Cloudinary.
//   E2E_PORT (default 8101) — API port; E2E_ORIGIN (default http://localhost:5175) — the test client.
import { MongoMemoryServer } from 'mongodb-memory-server-core';

const port = process.env.E2E_PORT ?? '8101';
const origin = process.env.E2E_ORIGIN ?? 'http://localhost:5175';

const mongo = await MongoMemoryServer.create();
Object.assign(process.env, {
  NODE_ENV: 'development', // dev tokens on, so tests can follow "emailed" links
  PORT: port,
  MONGODB_URI: mongo.getUri('expense-tracker-e2e'),
  APP_URL: origin,
  ALLOWED_ORIGINS: origin,
  RESEND_API_KEY: '',
  CLOUDINARY_CLOUD_NAME: '',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  CRON_SECRET: 'e2e-cron-secret',
});

const { connectDB } = await import('../src/db/connect.js');
const { default: app } = await import('../src/app.js');
await connectDB();
const server = app.listen(Number(port), () => console.log(`E2E API on http://localhost:${port}/api (in-memory MongoDB)`));

const stop = async () => {
  server.close();
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
