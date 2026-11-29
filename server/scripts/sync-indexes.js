// Creates/updates all MongoDB indexes (production has autoIndex turned off).
// Usage: npm run db:indexes
import dotenv from 'dotenv';
dotenv.config({ quiet: true });

const { connectDB } = await import('../src/db/connect.js');
const models = await import('../src/models/index.js');
const mongoose = (await import('mongoose')).default;

await connectDB();
for (const [name, model] of Object.entries(models)) {
  await model.syncIndexes();
  console.log(`✔ ${name}`);
}
await mongoose.disconnect();
console.log('Indexes are up to date');
