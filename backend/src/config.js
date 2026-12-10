import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

const backendDir = path.join(__dirname, '..');

export const config = {
  port: Number(process.env.PORT || 3000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/travelmind',
  mongoDb: process.env.MONGODB_DB || 'travelmind',
  embeddingCacheDir: path.resolve(backendDir, process.env.EMBEDDING_CACHE_DIR || './data/models-cache'),
  groqApiKey: process.env.GROQ_API_KEY || '',
  textEmbeddingModel: process.env.TEXT_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2',
  textEmbeddingDim: Number(process.env.TEXT_EMBEDDING_DIM || 384),
  // Confirma el modelo vigente en https://console.groq.com/docs/models (los Llama 3.x antiguos se van retirando).
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  groqTimeoutMs: Number(process.env.GROQ_TIMEOUT_MS || 20000),
  ragK: Number(process.env.RAG_K || 6),
  // Score de Atlas $vectorSearch con coseno = (1 + cos) / 2. Se calibra con /rag y el experimento RAGAS.
  ragMinScore: Number(process.env.RAG_MIN_SCORE || 0.68),
  // Lista separada por comas. Por defecto acepta localhost y 127.0.0.1 (Angular en :4200).
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:4200,http://127.0.0.1:4200').split(',').map((o) => o.trim()).filter(Boolean)
};
