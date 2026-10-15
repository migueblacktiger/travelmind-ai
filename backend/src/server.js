import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { connectDb, getMongoInfo } from './db.js';
import { initDatabase } from '../scripts/init.js';
import { registerRoutes } from './routes.js';

const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json());

registerRoutes(app);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor', detalle: err.message });
});

await connectDb();
const seed = await initDatabase({ seedIfEmpty: true });
const info = getMongoInfo();

app.listen(config.port, () => {
  console.log(`TravelMind API (Entrega 1) en http://localhost:${config.port}`);
  console.log(`MongoDB: ${info.modo}`);
  console.log('Inicialización:', seed);
});
