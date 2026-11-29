// The Express app. Used by index.js locally and can be re-exported by a
// Vercel function (api/index.js) in production.
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { connectDB } from './db/connect.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { originCheck } from './middleware/originCheck.js';
import routes from './routes/index.js';

const app = express();

app.set('trust proxy', 1); // correct req.ip behind Vercel's proxy (used by rate limiting)
app.disable('x-powered-by');
app.use(helmet());
// CSV import sends up to 2,000 rows, so it gets a larger limit (parsed first; the
// general parser then skips the already-parsed body).
app.use('/api/w/:workspaceId/import', express.json({ limit: '2mb' }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(originCheck);

// Make sure MongoDB is connected before any route runs (cached after the first call).
app.use(async (_req, _res, next) => {
  await connectDB();
  next();
});

app.use('/api', routes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
