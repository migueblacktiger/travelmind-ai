import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Swagger UI en /docs (interfaz) y /openapi.json (especificación). La fuente es backend/openapi.yaml. */
export function registerDocs(app) {
  const spec = YAML.parse(fs.readFileSync(path.join(__dirname, '../openapi.yaml'), 'utf8'));
  app.get('/openapi.json', (_req, res) => res.json(spec));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(spec, {
    customSiteTitle: 'TravelMind AI · API',
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true }
  }));
}
