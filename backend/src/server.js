import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { connectDb, getMongoInfo } from './db.js';
import { initDatabase } from '../scripts/init.js';
import { registerRoutes } from './routes.js';
import { registerDocs } from './docs.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use('/data', express.static(path.resolve(__dirname, '../data')));
app.use(cors({ origin: config.corsOrigins, allowedHeaders: ['Content-Type', 'X-User-Email'] }));
app.use(express.json());

registerDocs(app);
registerRoutes(app);

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json(status >= 500
    ? { error: 'Error interno del servidor', detalle: err.message }
    : { error: err.message });
});

await connectDb();
const seed = await initDatabase({ seedIfEmpty: true });
const info = getMongoInfo();

app.listen(config.port, () => {
  console.log(`TravelMind API (Entrega 2) en http://localhost:${config.port}`);
  console.log(`MongoDB: ${info.modo}`);
  console.log('Inicialización:', seed);
});
