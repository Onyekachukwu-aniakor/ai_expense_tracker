// Vercel serverless entry point: every /api/* request is rewritten here (vercel.json).
// The Express app connects to MongoDB on first use and reuses the connection
// while the function instance stays warm (server/src/db/connect.js).
import app from '../server/src/app.js';

export default app;
