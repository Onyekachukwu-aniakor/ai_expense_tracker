// Local entry point: loads .env, connects to MongoDB, starts the HTTP server.
// On Vercel this file isn't used; the platform imports src/app.js directly.
import dotenv from 'dotenv';
dotenv.config({ quiet: true });

const { env } = await import('./src/config/env.js');
const { connectDB } = await import('./src/db/connect.js');
const { default: app } = await import('./src/app.js');

try {
  await connectDB();
  console.log('MongoDB connected');
} catch (err) {
  console.error('Could not connect to MongoDB:', err.message);
  process.exit(1);
}

app.listen(env.PORT, () => {
  console.log(`Expense Tracker API running on http://localhost:${env.PORT}/api`);
});
