# TravelMind AI — Frontend Angular + API RAG (Node/Express + MongoDB)

Proyecto final de *Bases de datos no relacionales* (2026). Un solo repositorio:

```
/                 Frontend Angular 22 (puerto 4200)
backend/          API Express + MongoDB + RAG con Groq (puerto 3000) — ver backend/README.md
docker-compose.yml  MongoDB local con Atlas Vector Search (imagen mongodb-atlas-local)
```

## Puesta en marcha

```bash
npm run install:all                  # dependencias del frontend y del backend
cp backend/.env.example backend/.env # en Windows: copy backend\.env.example backend\.env
# edita backend/.env: MONGODB_URI (Atlas o Docker) y GROQ_API_KEY
docker compose up -d                 # solo si usas MongoDB local (opción B)

npm run init:db                      # colecciones + validación + índices + carga del dataset
npm run build:chunks                 # 3 estrategias de chunking + embeddings (1.ª vez descarga el modelo)
npm run vector-indexes               # índices vectoriales (Atlas / atlas-local)
npm run embed:images                 # embeddings CLIP de las 50 imágenes

npm run dev                          # API en :3000 y frontend en :4200 a la vez
```

Abre http://localhost:4200. Swagger de la API: http://localhost:3000/docs.
Si falta `build:chunks`, el banner del asistente lo indica (0 chunks → el RAG responde «sin información»).
Para ejecutar las pruebas automatizadas y validar el dataset: `npm test`.

## Cómo se conecta el frontend con el backend

URL base: `src/environments/environment.ts` (`apiUrl`, por defecto `http://localhost:3000`).

| Sección de la interfaz | Endpoint |
|---|---|
| Estado / banner | `GET /health` |
| Catálogo de destinos y filtros (categoría, fechas, texto) | `GET /destinos`, `POST /destinos/buscar` |
| Chat del asistente | `POST /rag` → `respuesta`, `fuentes[]` (con `fragmento`, `score`, `citada`), `modo`, `modelo` |
| Búsqueda semántica / textual | `POST /search` |
| Búsqueda multimodal (texto→imagen, imagen→imagen) | `POST /search/imagen` (multipart `imagen`) |
| Laboratorio: esquema, chunks, métricas, experimentos, historial | `/esquema`, `/chunks`, `/stats/chunks`, `/stats/documentos`, `/experimentos`, `/usuarios`, `/usuarios/:correo/historial` |

El encabezado `X-User-Email` atribuye cada consulta a un usuario demo (historial embebido, máx. 20).
CORS acepta `http://localhost:4200` y `http://127.0.0.1:4200` (`CORS_ORIGIN` en `backend/.env`, lista separada por comas).

## Notas

- Las imágenes de los destinos las sirve el backend en `/data/images/...`; el frontend no depende de Unsplash.
- No subas `backend/.env` (está en `.gitignore`). `backend/data/` **sí** debe versionarse (dataset e imágenes).
- `npm run build` (producción) descarga las fuentes de Google Fonts: requiere internet.
