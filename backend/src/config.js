import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

export const config = {
  port: Number(process.env.PORT || 3000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/travelmind',
  mongoDb: process.env.MONGODB_DB || 'travelmind',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200'
};
