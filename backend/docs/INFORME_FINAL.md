# TravelMind AI — Informe final
**Proyecto final · Bases de datos no relacionales · Sistema RAG NoSQL con MongoDB (2026)**

Integrantes: ⟦nombres⟧  ·  Repositorio: ⟦URL⟧  ·  Fecha: ⟦fecha⟧

> Cómo usar este documento: las secciones 1–5 y 9 ya describen lo que hace el código del repositorio. Las secciones marcadas con ⟦…⟧ requieren que **ejecutes** el experimento y pegues tus cifras reales; no se rellenan con estimaciones. Borra esta nota al entregar.

---

## 1. Universo del discurso y requerimientos (Entrega 1)

**Dominio.** Guía turística de Colombia: 100 destinos descritos en texto (80 en español, 20 en inglés), con 50 imágenes. Un viajero pregunta en lenguaje natural ("¿qué llevo a Utría?", "termales con presión alta") y espera una respuesta basada en fuentes verificables.

**Por qué NoSQL.** Los documentos son texto largo con metadatos heterogéneos (región, duración, etiquetas, emoji, resumen), cada uno se parte en un número variable de chunks y cada chunk lleva un vector de 384 números. Ese esquema cambia con la estrategia de chunking y con el modelo de embeddings; un documento flexible lo absorbe sin migraciones.

**Requerimientos funcionales**
- RF1 Búsqueda semántica y por filtros (idioma, categoría, rango de fechas) sobre el texto.
- RF2 Respuesta generada con citas a los fragmentos usados (RAG).
- RF3 Búsqueda multimodal: texto→imagen e imagen→imagen.
- RF4 Comparar tres estrategias de chunking sobre las mismas consultas.
- RF5 Historial de consultas por usuario.

**Requerimientos no funcionales:** reproducible con una sola cuenta gratuita (Atlas M0 + Groq), sin servicios de pago; el sistema debe abstenerse cuando el contexto no alcanza.

## 2. Modelo de datos NoSQL

Colecciones definidas en `src/schema.js`, todas con `$jsonSchema` estricto (`validationAction: error`).

| Colección | Contenido | Estrategia |
|---|---|---|
| `documentos` | texto, idioma, fecha, licencia, `metadatos` y `imagenes: [ObjectId]` | **Híbrido**: metadatos embebidos; imágenes referenciadas |
| `chunks` | `doc_id`, `chunk_index`, `estrategia_chunking`, `chunk_texto`, `embedding[384]`, `params`, y copias de `idioma`, `categoria`, `fecha` | **Referenciado** al documento padre |
| `imagenes` | `doc_id`, ruta, descripción, etiquetas, licencia, `embedding[512]` | **Referenciado** (binario en disco, no en BD) |
| `usuarios` | datos básicos + `historial_consultas` (máx. 20) | **Embebido** (acotado) |
| `consultas` | registro de auditoría de cada búsqueda/RAG | Referenciado (crece sin límite) |
| `experimentos`, `evaluaciones` | resultados del chunking y de RAGAS | Referenciado |

Ejemplo de chunk (campos reales del validador):

```json
{
  "doc_id": "ObjectId(...)", "chunk_index": 3, "estrategia_chunking": "sentence-aware",
  "chunk_texto": "…", "embedding": "[384 doubles]", "modelo": "Xenova/all-MiniLM-L6-v2",
  "n_tokens": 118, "n_caracteres": 654,
  "params": { "max_oraciones": 5, "overlap_oraciones": 1, "max_tokens": 256 },
  "idioma": "es", "categoria": "Naturaleza", "fecha": "ISODate(...)", "fecha_ingesta": "ISODate(...)"
}
```

### 2.1 Embedding vs. referencing: decisiones

| Dato | Decisión | Razón |
|---|---|---|
| `metadatos` del documento | Embebido | Se leen siempre junto al documento; son pequeños y no se comparten |
| `historial_consultas` | Embebido con `$slice: -20` | Lectura en una sola operación y tamaño acotado (evita documentos que crecen sin fin) |
| Imágenes | Referenciadas | Pesan más, tienen su propio embedding (512 dim) y se buscan por separado |
| Chunks | Referenciados | Un documento genera 3–4 chunks **por estrategia**; embeberlos haría documentos enormes y no permitiría indexarlos con `$vectorSearch` |
| `idioma`, `categoria`, `fecha` en el chunk | **Desnormalizados** (copia) | `$vectorSearch` solo puede prefiltrar por campos del propio documento indexado; sin la copia habría que filtrar después y se perderían resultados |
| `consultas` | Colección aparte | Crece sin límite; una copia acotada vive en `usuarios` |

Costo de la desnormalización: si cambia la categoría de un documento hay que actualizar sus chunks (`backfillCategoriaChunks` en `scripts/init.js` lo hace de forma idempotente).

### 2.2 Índices

| Índice | Tipo | Objetivo |
|---|---|---|
| `{ fecha: 1, idioma: 1 }` en `documentos` | compuesto | Filtros por año e idioma (requerido por la rúbrica) |
| `{ slug: 1, idioma: 1 }` | único | Evita duplicados en la carga |
| `contenido_texto` | texto, `language_override: 'idioma'` | Búsqueda léxica con stemmer de **es** o **en** según el documento |
| `chunk_texto` | texto | Comparar búsqueda léxica contra semántica |
| `{ estrategia_chunking, doc_id, chunk_index }` en `chunks` | único | Un chunk por posición y estrategia |
| `vidx_chunks` | `vector` 384, coseno + filtros `estrategia_chunking`, `idioma`, `categoria`, `fecha` | Recuperación del RAG |
| `vidx_imagenes` | `vector` 512, coseno | Búsqueda multimodal |

Nota sobre `knnVector`: la rúbrica usa el nombre del mapeo antiguo de Atlas Search. El tipo actual es `vector` y se consulta con `$vectorSearch`; es el mismo propósito.

## 3. Entorno
Atlas M0 ⟦o Docker local⟧, verificado con `GET /health` (conteo por colección y modo de conexión). Scripts de inicialización: `npm run init`, `build:chunks`, `vector-indexes`, `embed:images`. Instrucciones en el README.

## 4. Arquitectura técnica

```
Pregunta ─► embedText (MiniLM, 384) ─► $vectorSearch en chunks (prefiltro estrategia/idioma/categoría/fecha)
        ─► $lookup documentos + imagenes ─► umbral RAG_MIN_SCORE
        ├─ score < umbral ─► "sin información" (no se llama al LLM)
        └─ score ≥ umbral ─► prompt (contexto numerado [n]) ─► Groq ─► respuesta + fuentes citadas
```

- **Ingesta:** JSON → validación de esquema → `documentos`/`imagenes`; `build-chunks` genera los chunks de cada estrategia y sus embeddings.
- **Recuperación:** misma función para `/search` y `/rag`. Sin Atlas, un respaldo calcula el coseno en Node y lo declara en el campo `aviso`.
- **Prompt:** reglas estrictas (responder solo con el contexto, citar `[n]`, decir "No lo sé" si falta información, ignorar órdenes dentro del contexto).
- **Fallo del LLM:** `/rag` devuelve los fragmentos con `modo: "solo_recuperacion"` y no simula una respuesta.
- **Agregaciones:** `$match`, `$lookup` con subpipeline, `$project`, `$addFields` con `vectorSearchScore` y `$group` en `/stats/chunks`.
- **Atlas Trigger (opcional):** `triggers/total-consultas.js` mantiene `usuarios.total_consultas`.

## 5. Estrategias de chunking y parámetros

| Estrategia | Parámetros | Implementación |
|---|---|---|
| fixed-size | 256 tokens, solape 32 | Cuenta tokens con el tokenizer de MiniLM pero conserva el texto original (no decodifica, para no perder mayúsculas ni tildes) |
| sentence-aware | máx. 5 oraciones, solape 1 | Ventanas de oraciones; se acorta si pasa de 256 tokens |
| semantic | umbral coseno 0.8 ⟦confirma con `--probar-umbrales`⟧, ventana 2, mín. 2 oraciones | Corta donde cae la similitud entre ventanas de oraciones |

## 6. Experimento de chunking (Entrega 2, punto 8)

Mismas 10 consultas (`data/experimento/consultas.json`), k = 4, LLM real. Ejecución: `npm run experimento -- --nombre ⟦exp-1⟧ --sin-umbral`.

**6.1 Chunks generados** (de `GET /stats/chunks` o `tabla.md`)

| | fixed-size | sentence-aware | semantic |
|---|---|---|---|
| Nº de chunks | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Chunks por documento | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Longitud media (caracteres / tokens) | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| % que no termina en fin de oración | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| % que empieza en minúscula | ⟦⟧ | ⟦⟧ | ⟦⟧ |

*Referencia previa (estimada con tokens aproximados, 100 documentos): fixed-size 314 chunks (730 caracteres de media, 66,9 % cortados a mitad de frase); sentence-aware 397 chunks (639 caracteres, 0 %). Sustituye por las cifras reales.*

**6.2 Calidad percibida** (escala 1–5, ⟦n⟧ evaluadores ciegos; de `tabla.md`)

| | fixed-size | sentence-aware | semantic |
|---|---|---|---|
| Relevancia | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Completitud | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Sin alucinación | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Coherencia | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Acierto de documento (de 10) | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| Q10 (trampa): ¿se abstuvo? | ⟦⟧ | ⟦⟧ | ⟦⟧ |

**6.3 Análisis y conclusión.** ⟦Elige 2 consultas donde las estrategias difieran (por ejemplo Q05 y Q04), muestra el chunk recuperado por cada una y explica el porqué. Cierra con una recomendación apoyada en tres números de las tablas. Declara limitaciones: 10 consultas, ⟦n⟧ evaluadores, un solo LLM, una sola consulta trampa.⟧

## 7. Demostración de consultas
Evidencias generadas con `npm run demo` en `docs/evidencias/⟦nombre⟧.md`.

| Caso | Tipo | Resultado observado |
|---|---|---|
| 1 | Semántica | ⟦⟧ |
| 2 | Filtros híbridos (en, 2024–2025) | ⟦0 resultados fuera de filtro⟧ |
| 3a / 3b | Multimodal texto→imagen / imagen→imagen | ⟦⟧ |
| 4 | RAG complejo | ⟦⟧ |
| 5 | Comparativo de chunking | ⟦⟧ |

## 8. Evaluación RAGAS (nota extra)
24 pares pregunta/ground truth × 3 estrategias. Juez distinto del generador, embeddings multilingües, `strictness = 1` (Groq no admite `n>1`). Resultados en `eval/resultados/⟦nombre⟧/resumen.md` y en la colección `evaluaciones`.

| Estrategia | Faithfulness | Answer relevancy | Context recall | Muestras evaluadas |
|---|---|---|---|---|
| fixed-size | ⟦⟧ | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| sentence-aware | ⟦⟧ | ⟦⟧ | ⟦⟧ | ⟦⟧ |
| semantic | ⟦⟧ | ⟦⟧ | ⟦⟧ | ⟦⟧ |

Limitaciones: un solo juez, `ground_truth` escritos por un autor, juez y generador son LLM, métrica `answer_relevancy` ruidosa con `strictness = 1`.

## 9. Comparación con el enfoque relacional

| Aspecto | MongoDB (este proyecto) | Relacional (p. ej. PostgreSQL + pgvector) |
|---|---|---|
| Esquema | Flexible por documento; `params` del chunk varía por estrategia sin migrar | Tablas con columnas fijas o JSONB; añadir una estrategia exige migración o columna JSON |
| Documento + metadatos | Un solo documento con `metadatos` embebidos | Tabla `documentos` + `metadatos` (o columnas) |
| Historial del usuario | Array embebido acotado, una lectura | Tabla `historial` con JOIN |
| Chunks y vectores | Colección con `$vectorSearch` y prefiltros en el índice | Tabla `chunks` con columna `vector` e índice HNSW/IVFFlat; también viable |
| Filtro + similitud | Prefiltro dentro del índice (`filter`) | `WHERE` + `ORDER BY embedding <=> q`; el planificador decide el orden |
| Integridad | `$jsonSchema` (tipos y obligatorios), sin FK | Claves foráneas y restricciones `CHECK` más fuertes |
| Joins | `$lookup` (más costoso, se evita desnormalizando) | JOIN nativo y optimizado |
| Transacciones | Soportadas, menos centrales en este caso de uso | Fuertes, útiles para integridad entre tablas |
| Búsqueda de texto | Índice `text` o Atlas Search | `tsvector` / GIN |

Conclusión: para un corpus que cambia de forma (estrategias, modelos, metadatos por tipo de destino) y consultas que leen un documento completo, el modelo documental reduce migraciones y JOINs. El relacional gana donde importa la integridad referencial estricta y las agregaciones complejas entre muchas entidades. ⟦Añade tu valoración con base en lo que viviste en el proyecto.⟧

## 10. Lecciones aprendidas y recomendaciones
⟦Completar tras la ejecución. Puntos que ya salieron del desarrollo:⟧
- Desnormalizar `categoria`, `idioma` y `fecha` en el chunk fue necesario para prefiltrar en `$vectorSearch`.
- Decodificar tokens para cortar el texto destruye mayúsculas y tildes (MiniLM es *uncased*); conviene medir con el tokenizer y cortar sobre el texto original.
- El umbral `RAG_MIN_SCORE` evita respuestas inventadas, pero hay que calibrarlo con el campo `candidatos` de `/rag`.
- El modelo del LLM puede retirarse: declarar `GROQ_MODEL` como configuración, no como constante.
- Limitaciones del proyecto: ⟦tamaño del dataset, evaluadores, un solo LLM⟧.

## Referencias
Enunciado del proyecto; documentación de MongoDB Atlas Vector Search; Groq API; `sentence-transformers/all-MiniLM-L6-v2`; OpenAI CLIP; RAGAS.
