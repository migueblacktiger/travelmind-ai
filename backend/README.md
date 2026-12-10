# TravelMind AI — Sistema RAG NoSQL con MongoDB

Asistente de viajes sobre destinos de Colombia. Proyecto final de *Bases de datos no relacionales* (2026).
Guarda documentos, imágenes y **chunks con embeddings** en MongoDB, recupera con `$vectorSearch` (más filtros por metadatos) y genera respuestas con un LLM gratuito (Groq) citando las fuentes.

| Componente | Tecnología |
|---|---|
| Base de datos | MongoDB Atlas M0 **o** Docker local (`mongodb-atlas-local`) **o** base embebida de respaldo |
| API | Node.js 20.19+ / Express, documentada con Swagger en `/docs` |
| Embeddings de texto | `all-MiniLM-L6-v2` (384 dim) con `@huggingface/transformers` |
| Embeddings de imagen | CLIP `clip-vit-base-patch32` (512 dim) |
| LLM | Groq (`openai/gpt-oss-20b` por defecto, configurable) |
| Evaluación (nota extra) | RAGAS en Python (`eval/`) |

## Dataset

- 100 documentos (80 en español, 20 en inglés), años 2022–2026, 6 categorías: `data/dataset/documentos.json`
- 50 imágenes asociadas con descripción, etiquetas y licencia: `data/images/` + `data/dataset/imagenes.json`
- Texto original de TravelMind AI (CC BY 4.0), con Colombia Visible citada como referencia.

## Instalación

Requisitos: Node.js 20.19 o superior. Python 3.10+ solo para RAGAS.

```bash
npm install
cp .env.example .env        # en Windows: copy .env.example .env
```

Edita `.env`:

1. **MongoDB** (elige una):
   - **Atlas:** crea un cluster M0, un usuario y permite tu IP en *Network Access*. Define `MONGODB_URI` y `MONGODB_DB=travelmind`; Atlas `mongodb+srv://` falla explícitamente si no conecta. Para una URI remota que no use `mongodb+srv://`, configura también `MONGODB_REQUIRE_URI=true` para impedir el fallback local.
   - **Docker local:** `docker compose up -d` y usa `MONGODB_URI=mongodb://127.0.0.1:27017/travelmind?directConnection=true`.
   - **Sin instalar nada:** deja la URI local por defecto; si no hay MongoDB, la API arranca una base embebida en `data/mongo` y usa un coseno en Node como respaldo (funciona, pero sin ANN).
2. **Groq:** clave gratuita en <https://console.groq.com/keys> → `GROQ_API_KEY`. Confirma que `GROQ_MODEL` siga vigente en la consola de Groq.

## Puesta en marcha (orden)

```bash
npm run init                                   # colecciones + schema validation + índices + carga del dataset
npm run build:chunks -- --estrategia all       # fixed-size, sentence-aware y semantic (descarga el modelo la 1.ª vez)
npm run vector-indexes                         # índices vectoriales vidx_chunks / vidx_imagenes (Atlas o atlas-local)
npm run embed:images                           # embeddings CLIP de las 50 imágenes
npm start                                      # API en http://localhost:3000  ·  Swagger en /docs
```

Los índices vectoriales de Atlas tardan unos segundos en quedar `READY`. Comprueba el estado con `GET /health` y `GET /esquema`.
`npm run init` importa de forma repetible los documentos y metadatos de imágenes del dataset a MongoDB. Los archivos de imagen permanecen en `data/images/` y se sirven desde la API; `npm run embed:images` guarda sus embeddings CLIP en MongoDB. En producción, aloja las imágenes en almacenamiento persistente/de objetos y configura las rutas correspondientes.
Durante la inicialización, los registros heredados de documentos sin `slug` y sus imágenes/chunks asociados se eliminan antes de crear índices únicos; los demás datos se conservan.

## API

| Método y ruta | Para qué |
|---|---|
| `POST /search` | Búsqueda **híbrida**: vector (o `modo: "texto"`) + filtros `estrategia`, `idioma`, `categoria`, `fechaDesde`, `fechaHasta` |
| `POST /rag` | Recupera contexto con `$vectorSearch`, arma el prompt y responde con Groq citando `[n]` |
| `POST /search/imagen` | Multimodal CLIP: texto→imagen (`query`) o imagen→imagen (archivo `imagen`) |
| `GET /stats/chunks`, `/stats/documentos` | Agregaciones con `$group` (nº y longitud de chunks por estrategia) |
| `GET /experimentos`, `/chunks`, `/usuarios`, `/health`, `/esquema` | Apoyo y verificación |

Ejemplos:

```bash
curl -X POST localhost:3000/search -H "Content-Type: application/json" \
  -d '{"query":"hiking in nature reserves","idioma":"en","fechaDesde":"2024-01-01","fechaHasta":"2025-12-31","estrategia":"sentence-aware"}'

curl -X POST localhost:3000/rag -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Qué debo llevar para visitar el Parque Nacional Natural Utría?","estrategia":"sentence-aware"}'

curl -X POST localhost:3000/search/imagen -F "imagen=@data/images/barichara.jpg"
```

El encabezado opcional `X-User-Email` atribuye la consulta a un usuario de demostración (historial embebido, máximo 20 entradas).
Si no se alcanza el score mínimo (`RAG_MIN_SCORE`), `/rag` responde "sin información" sin llamar al LLM; si Groq falla, devuelve los fragmentos y lo declara.

## Experimento de chunking (obligatorio)

```bash
npm run experimento -- --nombre exp-1 --sin-umbral
npm run experimento:informe -- plantilla --nombre exp-1 --evaluador Ana     # una hoja ciega por evaluador
npm run experimento:informe -- importar  --nombre exp-1 --evaluador Ana --archivo docs/resultados/exp-1/calificar-Ana.csv
npm run experimento:informe -- informe   --nombre exp-1
```

Detalle completo en [`docs/EXPERIMENTO_CHUNKING.md`](docs/EXPERIMENTO_CHUNKING.md). Resultados en MongoDB (`experimentos`) y en `docs/resultados/<nombre>/`.

## Demostración de consultas

```bash
npm run demo -- --nombre demo-1       # 5 casos obligatorios → docs/evidencias/demo-1.md
```

Cubre: búsqueda semántica, filtros híbridos, multimodal (texto→imagen e imagen→imagen), RAG complejo y comparativo de chunking.

## Evaluación con RAGAS (nota extra)

```bash
python -m venv .venv-eval && source .venv-eval/bin/activate    # Windows: .venv-eval\Scripts\activate
pip install -r eval/requirements.txt
npm run eval:validar
npm run eval -- --nombre ragas-1        # 24 preguntas × 3 estrategias; guarda en la colección `evaluaciones`
```

Ver [`eval/README.md`](eval/README.md).

## Pruebas sin red ni MongoDB

```bash
npm test                     # desde la raíz del repositorio: pruebas y validación del dataset
npm run test:experimento     # lógica del experimento
npm run test:chunking        # algoritmos de chunking
npm run dataset:validate     # integridad del dataset
```

## Estructura

```
src/            API (routes, rag, search), chunking/, embeddings/, llm/
scripts/        init, ingest, build-chunks, vector-indexes, embed-images, experimento, demo, tests
data/           dataset/ (JSON + contenidos), images/, experimento/consultas.json
eval/           RAGAS (Python)
triggers/       Atlas Trigger opcional (total_consultas)
docs/           EXPERIMENTO_CHUNKING.md, INFORME_FINAL.md, evidencias/ y resultados/ (se generan)
openapi.yaml    especificación de la API
```

## Notas

- La rúbrica menciona `knnVector` (mapeo antiguo de Atlas Search); el tipo vigente es `vector`, consultado con `$vectorSearch`. Ver `src/schema.js`.
- **Nunca subas `.env`** (está en `.gitignore`). Las claves van solo en tu copia local.
- Atlas Trigger opcional: `triggers/total-consultas.js` mantiene `usuarios.total_consultas`.
