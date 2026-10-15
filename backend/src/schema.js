export const validators = {
  documentos: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['titulo', 'idioma', 'fecha', 'contenido_texto', 'metadatos'],
      properties: {
        titulo: { bsonType: 'string', minLength: 3 },
        idioma: { enum: ['es', 'en'] },
        fecha: { bsonType: 'date' },
        fuente: { bsonType: 'string' },
        contenido_texto: { bsonType: 'string', minLength: 40 },
        imagenes: {
          bsonType: 'array',
          items: { bsonType: 'objectId' }
        },
        metadatos: {
          bsonType: 'object',
          required: ['categoria'],
          properties: {
            autor: { bsonType: 'string' },
            categoria: { enum: ['Naturaleza', 'Cultura', 'Aventura', 'Playa'] },
            etiquetas: { bsonType: 'array', items: { bsonType: 'string' } },
            region: { bsonType: 'string' },
            duracion: { bsonType: 'string' },
            etiqueta: { bsonType: 'string' },
            emoji: { bsonType: 'string' },
            resumen: { bsonType: 'string' },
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
      required: ['doc_id', 'chunk_index', 'estrategia_chunking', 'chunk_texto', 'embedding', 'modelo'],
      properties: {
        doc_id: { bsonType: 'objectId' },
        chunk_index: { bsonType: 'int', minimum: 0 },
        estrategia_chunking: { enum: ['fixed-size', 'sentence-aware', 'semantic'] },
        chunk_texto: { bsonType: 'string', minLength: 1 },
        embedding: { bsonType: 'array', minItems: 384, maxItems: 384, items: { bsonType: 'double' } },
        modelo: { bsonType: 'string' },
        idioma: { enum: ['es', 'en'] },
        fecha: { bsonType: 'date' },
        fecha_ingesta: { bsonType: 'date' }
      }
    }
  },
  imagenes: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['doc_id', 'ruta_archivo', 'descripcion', 'embedding', 'modelo'],
      properties: {
        doc_id: { bsonType: 'objectId' },
        ruta_archivo: { bsonType: 'string', minLength: 1 },
        descripcion: { bsonType: 'string' },
        etiquetas: { bsonType: 'array', items: { bsonType: 'string' } },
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
        correo: { bsonType: 'string', pattern: '.+@.+' },
        idioma: { enum: ['es', 'en'] },
        historial_consultas: {
          bsonType: 'array',
          maxItems: 20,
          items: {
            bsonType: 'object',
            required: ['pregunta', 'fecha', 'endpoint'],
            properties: {
              pregunta: { bsonType: 'string' },
              fecha: { bsonType: 'date' },
              endpoint: { enum: ['/search', '/rag'] },
              filtros: { bsonType: 'object' }
            }
          }
        }
      }
    }
  },
  consultas: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['pregunta', 'endpoint', 'fecha'],
      properties: {
        usuario_id: { bsonType: 'objectId' },
        pregunta: { bsonType: 'string' },
        endpoint: { enum: ['/search', '/rag'] },
        idioma: { enum: ['es', 'en'] },
        fecha: { bsonType: 'date' },
        resultados: { bsonType: 'int' },
        filtros: { bsonType: 'object' }
      }
    }
  }
};

export const indexes = {
  documentos: [
    { keys: { fecha: 1, idioma: 1 }, options: { name: 'idx_fecha_idioma' } },
    { keys: { contenido_texto: 'text' }, options: { name: 'idx_texto', default_language: 'spanish' } },
    { keys: { 'metadatos.categoria': 1, idioma: 1 }, options: { name: 'idx_categoria_idioma' } }
  ],
  chunks: [
    { keys: { doc_id: 1, estrategia_chunking: 1 }, options: { name: 'idx_doc_estrategia' } }
  ],
  imagenes: [
    { keys: { doc_id: 1 }, options: { name: 'idx_doc_id' } }
  ],
  usuarios: [
    { keys: { correo: 1 }, options: { name: 'idx_correo', unique: true } }
  ],
  consultas: [
    { keys: { fecha: -1 }, options: { name: 'idx_fecha' } },
    { keys: { usuario_id: 1, fecha: -1 }, options: { name: 'idx_usuario_fecha' } }
  ]
};
