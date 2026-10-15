import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let client;
let memoryServer;
let db;
let connectionMode = 'uri';

function isAtlasUri(uri) {
  return /mongodb\+srv:\/\/|\.mongodb\.net/i.test(uri || '');
}

function redactUri(uri) {
  return String(uri || '').replace(/\/\/([^:/@]+):([^@]+)@/, '//$1:***@');
}

export async function connectDb() {
  const uri = config.mongoUri;
  const atlas = isAtlasUri(uri);
  const requireUri = atlas || process.env.MONGODB_REQUIRE_URI === 'true';

  try {
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: atlas ? 25000 : 4000
    });
    await client.connect();
    await client.db('admin').command({ ping: 1 });
    connectionMode = atlas ? 'MongoDB Atlas' : 'MongoDB URI local';
  } catch (err) {
    await client?.close().catch(() => {});
    if (requireUri) {
      throw new Error(
        `No se pudo conectar a MongoDB Atlas. ${err.message}. ` +
        'Revisa usuario/contraseña y Network Access (permite tu IP o 0.0.0.0/0 para desarrollo).'
      );
    }

    const dbPath = path.join(__dirname, '../data/mongo');
    fs.mkdirSync(dbPath, { recursive: true });
    memoryServer = await MongoMemoryServer.create({
      instance: {
        dbPath,
        storageEngine: 'wiredTiger'
      }
    });
    client = new MongoClient(memoryServer.getUri());
    await client.connect();
    connectionMode = 'mongodb-memory-server persistente (sin Docker ni mongod instalado)';
  }

  db = client.db(config.mongoDb);
  return db;
}

export function getDb() {
  if (!db) {
    throw new Error('La base de datos aún no está conectada.');
  }
  return db;
}

export function getMongoInfo() {
  return {
    modo: connectionMode,
    base_datos: config.mongoDb,
    uri_configurada: redactUri(config.mongoUri)
  };
}
