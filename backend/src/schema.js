export const CATEGORIAS = ['Naturaleza', 'Cultura', 'Aventura', 'Playa', 'Ciudad', 'Gastronomía'];

export const validators = {
  documentos: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['slug', 'titulo', 'idioma', 'fecha', 'contenido_texto', 'licencia', 'metadatos'],
      properties: {
        slug: { bsonType: 'string', minLength: 3 },
        titulo: { bsonType: 'string', minLength: 3 },
        idioma: { enum: ['es', 'en'] },
        fecha: { bsonType: 'date' },
        fuente: { bsonType: 'string' },
        url_fuente: { bsonType: 'string' },
        licencia: { bsonType: 'string', minLength: 5 },
        contenido_texto: { bsonType: 'string', minLength: 300 },
        imagenes: { bsonType: 'array', items: { bsonType: 'objectId' } },
        metadatos: {
          bsonType: 'object',
          required: ['categoria'],
          properties: {
            autor: { bsonType: 'string' },
            categoria: { enum: CATEGORIAS },
            etiquetas: { bsonType: 'array', items: { bsonType: 'string' } },
            region: { bsonType: 'string' },
            duracion: { bsonType: 'string' },
            etiqueta: { bsonType: 'string' },
            emoji: { bsonType: 'string' },
            resumen: { bsonType: 'string' },
            actividades: { bsonType: 'array', items: { bsonType: 'string' } },
            temporada: { bsonType: 'string' },
            presupuesto: { bsonType: 'string' },
            restricciones: { bsonType: 'array', items: { bsonType: 'string' } },
            en_catalogo: { bsonType: 'bool' },
            id_catalogo: { bsonType: 'int' }
          }
        }
      }
    }
  },
  chunks: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['doc_id', 'chunk_index', 'estrategia_chunking', 'chunk_texto', 'embedding', 'modelo', 'n_tokens', 'n_caracteres', 'params'],
      properties: {
        doc_id: { bsonType: 'objectId' },
        chunk_index: { bsonType: 'int', minimum: 0 },
        estrategia_chunking: { enum: ['fixed-size', 'sentence-aware', 'semantic'] },
        chunk_texto: { bsonType: 'string', minLength: 1 },
        embedding: { bsonType: 'array', minItems: 384, maxItems: 384, items: { bsonType: 'double' } },
        modelo: { bsonType: 'string' },
        n_tokens: { bsonType: 'int', minimum: 1 },
        n_caracteres: { bsonType: 'int', minimum: 1 },
        params: { bsonType: 'object' },
        idioma: { enum: ['es', 'en'] },
        categoria: { enum: CATEGORIAS }, // copiada del documento padre para poder usarla como filter en vidx_chunks
        fecha: { bsonType: 'date' },
        fecha_ingesta: { bsonType: 'date' }
      }
    }
  },
  imagenes: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['doc_id', 'ruta_archivo', 'descripcion', 'etiquetas', 'fuente', 'licencia'],
      properties: {
        doc_id: { bsonType: 'objectId' },
        ruta_archivo: { bsonType: 'string', minLength: 1 },
        url_original: { bsonType: ['string', 'null'] },
        url_referencia: { bsonType: 'string' },
        descripcion: { bsonType: 'string', minLength: 10 },
        etiquetas: { bsonType: 'array', minItems: 1, items: { bsonType: 'string' } },
        fuente: { bsonType: 'string' },
        licencia: { bsonType: 'string' },
        embedding: { bsonType: 'array', minItems: 512, maxItems: 512, items: { bsonType: 'double' } },
        modelo: { bsonType: 'string' }
      }
    }
  },
  usuarios: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['nombre', 'correo', 'idioma', 'historial_consultas'],
      properties: {
        nombre: { bsonType: 'string' },
        correo: { bsonType: 'string', maxLength: 254, pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' },
        idioma: { enum: ['es', 'en'] },
        total_consultas: { bsonType: ['int', 'long', 'double'], minimum: 0 }, // lo mantiene el Atlas Trigger (opcional)
        historial_consultas: {
          bsonType: 'array', maxItems: 20,
          items: {
            bsonType: 'object', required: ['pregunta', 'fecha', 'endpoint'],
            properties: {
              pregunta: { bsonType: 'string' }, fecha: { bsonType: 'date' },
              endpoint: { enum: ['/search', '/search/imagen', '/rag'] }, filtros: { bsonType: 'object' }
            }
          }
        }
      }
    }
  },
  consultas: {
    $jsonSchema: {
      bsonType: 'object', required: ['pregunta', 'endpoint', 'fecha'],
      properties: {
        usuario_id: { bsonType: 'objectId' }, pregunta: { bsonType: 'string' },
        endpoint: { enum: ['/search', '/search/imagen', '/rag'] }, idioma: { enum: ['es', 'en'] },
        fecha: { bsonType: 'date' }, resultados: { bsonType: 'int' }, filtros: { bsonType: 'object' }
      }
    }
  },
  experimentos: {
    $jsonSchema: {
      bsonType: 'object', required: ['nombre', 'estrategia_chunking', 'fecha', 'metricas'],
      properties: {
        nombre: { bsonType: 'string' },
        estrategia_chunking: { enum: ['fixed-size', 'sentence-aware', 'semantic'] },
        fecha: { bsonType: 'date' }, metricas: { bsonType: 'object' },
        consultas: { bsonType: 'array', items: { bsonType: 'object' } }
      }
    }
  },
  evaluaciones: {
    $jsonSchema: {
      bsonType: 'object', required: ['id_consulta', 'fecha', 'metricas'],
      properties: {
        id_consulta: { bsonType: 'objectId' }, fecha: { bsonType: 'date' },
        metricas: { bsonType: 'object' }, modelo_eval: { bsonType: 'string' }
      }
    }
  }
};

export const indexes = {
  documentos: [
    { keys: { slug: 1, idioma: 1 }, options: { name: 'uq_slug_idioma', unique: true } },
    { keys: { fecha: 1, idioma: 1 }, options: { name: 'idx_fecha_idioma' } },
    // language_override: 'idioma' → cada documento usa el stemmer de su idioma ('es' / 'en');
    // antes se forzaba 'spanish' también a los 20 documentos en inglés.
    { keys: { contenido_texto: 'text' }, options: { name: 'idx_texto', default_language: 'spanish', language_override: 'idioma' } },
    { keys: { 'metadatos.categoria': 1, idioma: 1 }, options: { name: 'idx_categoria_idioma' } }
  ],
  chunks: [
    { keys: { doc_id: 1, estrategia_chunking: 1 }, options: { name: 'idx_doc_estrategia' } },
    { keys: { estrategia_chunking: 1, doc_id: 1, chunk_index: 1 }, options: { name: 'uq_estrategia_doc_chunk', unique: true } },
    // Búsqueda léxica sobre el fragmento. language_override: 'idioma' hace que cada chunk use el
    // stemmer de su propio idioma ('es' / 'en'), en lugar de forzar español a todo.
    { keys: { chunk_texto: 'text' }, options: { name: 'idx_texto_chunk', default_language: 'none', language_override: 'idioma' } }
  ],
  imagenes: [{ keys: { doc_id: 1 }, options: { name: 'idx_doc_id' } }],
  usuarios: [{ keys: { correo: 1 }, options: { name: 'idx_correo', unique: true } }],
  consultas: [
    { keys: { fecha: -1 }, options: { name: 'idx_fecha' } },
    { keys: { usuario_id: 1, fecha: -1 }, options: { name: 'idx_usuario_fecha' } }
  ],
  experimentos: [{ keys: { nombre: 1, estrategia_chunking: 1 }, options: { name: 'idx_experimento' } }],
  evaluaciones: [{ keys: { fecha: -1 }, options: { name: 'idx_evaluacion_fecha' } }]
};

/**
 * Índices de Atlas Vector Search (se crean con scripts/create-vector-indexes.js o desde la UI de Atlas).
 * Nota para el informe: la rúbrica habla de `knnVector`, el tipo del mapeo antiguo de Atlas Search
 * (`$search` + `knnBeta`). El tipo actual es `vector`, que se consulta con `$vectorSearch`.
 * Los campos `filter` son los únicos por los que se puede prefiltrar dentro de $vectorSearch:
 * sin `estrategia_chunking` no se podría aislar cada estrategia en la comparación.
 */
export const vectorIndexes = {
  chunks: {
    name: 'vidx_chunks',
    definition: {
      fields: [
        { type: 'vector', path: 'embedding', numDimensions: 384, similarity: 'cosine' },
        { type: 'filter', path: 'estrategia_chunking' },
        { type: 'filter', path: 'idioma' },
        { type: 'filter', path: 'categoria' },
        { type: 'filter', path: 'fecha' }
      ]
    }
  },
  imagenes: {
    name: 'vidx_imagenes',
    definition: {
      fields: [
        { type: 'vector', path: 'embedding', numDimensions: 512, similarity: 'cosine' }
      ]
    }
  }
};
