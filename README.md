# TravelMind AI — Frontend Angular + API Entrega 1

Frontend académico para un asistente turístico de Colombia, conectado a una API Node.js/Express y MongoDB (esquema, validación, índices y recuperación de documentos de la Entrega 1).

El documento de análisis está en `docs/ENTREGA_1.md`.

## Requisitos

- Node.js 20.11 o superior (recomendado)
- npm
- MongoDB 7: Docker (`docker compose up -d`), un cluster Atlas, o el modo automático con `mongodb-memory-server` si no hay servidor instalado.

## Instalación y ejecución

1. Backend (puerto 3000):

   ```bash
   cd backend
   copy .env.example .env
   npm install
   npm start
   ```

   Comprueba `http://localhost:3000/health`.

2. Frontend (puerto 4200), en otra terminal desde la raíz:

   ```bash
   npm install
   npm start
   ```

3. Abre `http://localhost:4200`.

Para generar una compilación:

```bash
npm run build
```

## Funcionalidades incluidas

- Landing page responsive en español.
- Catálogo de seis destinos colombianos.
- Búsqueda por texto y filtros por categoría.
- Guardar/quitar destinos favoritos durante la sesión.
- Accesos rápidos que trasladan la consulta al asistente.
- Chat funcional con respuestas locales de demostración si el backend no está disponible.
- Preparación para consumir `POST /rag` y mostrar fuentes devueltas por la API.

Las imágenes se cargan desde URLs de Unsplash, por lo que la primera carga requiere conexión a internet.

## Conectar el backend RAG

Edita `src/environments/environment.ts`:

```ts
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000'
};
```

El frontend envía `POST http://localhost:3000/rag` con este cuerpo compatible de ejemplo:

```json
{
  "pregunta": "¿Qué puedo hacer en el Eje Cafetero en 3 días?",
  "query": "¿Qué puedo hacer en el Eje Cafetero en 3 días?",
  "idioma": "es"
}
```

El frontend reconoce una respuesta de texto en cualquiera de los campos `respuesta`, `answer`, `response` o `message`. Para mostrar fuentes, la respuesta puede incluir un arreglo `fuentes`, `sources` o `documentos`, por ejemplo:

```json
{
  "respuesta": "Puedes visitar Salento y el Valle del Cocora...",
  "fuentes": [
    "Guía de destinos del Quindío",
    "Recomendaciones de senderismo"
  ]
}
```

Adapta el cuerpo y los nombres de campos en `src/app/app.component.ts` si tu API utiliza otro contrato. El backend debe habilitar CORS para `http://localhost:4200`.

### Endpoint de búsqueda

El documento de la asignatura también pide `POST /search`. El frontend queda preparado para la siguiente ampliación: conectar la búsqueda del catálogo a ese endpoint y aplicar filtros híbridos desde MongoDB. La búsqueda y filtros actuales funcionan localmente para que la demo sea utilizable sin esperar al backend.

## Arquitectura sugerida para entregar

- **Angular:** interfaz y experiencia de usuario.
- **Node.js + Express o FastAPI:** endpoints REST `/search` y `/rag`.
- **MongoDB Atlas:** documentos, metadatos y chunks.
- **Pipeline RAG:** recuperación de contexto desde MongoDB + LLM.
- **Chunking:** comparar al menos dos estrategias y guardar `estrategia_chunking` en cada chunk.

Importante: el modo de demostración del chat no es un modelo de IA ni una implementación RAG. Las respuestas de demostración se sustituyen automáticamente por la respuesta de la API cuando `/rag` responde correctamente. En una presentación, puedes mostrar primero el frontend y después explicar cómo se integra con el pipeline real.

## Personalización rápida

- Destinos, imágenes y respuestas de fallback: `src/app/app.component.ts`.
- Estructura de la página: `src/app/app.component.html`.
- Estilos responsive: `src/app/app.component.css` y `src/styles.css`.
- URL de backend: `src/environments/environment.ts`.
