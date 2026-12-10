import { config } from '../config.js';

const URL_GROQ = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_REINTENTOS_429 = 2;
const ESPERA_MAX_MS = 8000;

/** Error del LLM con un `tipo` estable para que /rag pueda explicarlo sin simular una respuesta. */
export class LlmError extends Error {
  constructor(tipo, mensaje, extra = {}) { super(mensaje); this.name = 'LlmError'; this.tipo = tipo; Object.assign(this, extra); }
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Espera ante 429: cabecera Retry-After (segundos) si existe; si no, retroceso exponencial (1 s, 2 s...). */
function esperaReintento(res, intento) {
  const ra = Number(res.headers.get('retry-after'));
  const ms = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 1000 * 2 ** intento;
  return Math.min(ms, ESPERA_MAX_MS);
}

/**
 * generarRespuesta(messages, { temperature = 0.2, maxTokens = 1024 }) -> { texto, modelo, uso, intentos }
 * POST a Groq (API compatible con OpenAI). Timeout por intento y reintento solo ante 429.
 */
export async function generarRespuesta(messages, { temperature = 0.2, maxTokens = 1024 } = {}) {
  if (!config.groqApiKey) throw new LlmError('sin_clave', 'GROQ_API_KEY no está configurada en backend/.env.');
  const cuerpo = {
    model: config.groqModel,
    messages,
    temperature,
    max_completion_tokens: maxTokens,
    // Los modelos gpt-oss razonan antes de responder: con esfuerzo bajo gastan menos tokens y tiempo.
    ...(config.groqModel.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {})
  };

  for (let intento = 0; ; intento += 1) {
    let res;
    try {
      res = await fetch(URL_GROQ, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.groqApiKey}` },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(config.groqTimeoutMs)
      });
    } catch (err) {
      if (err.name === 'TimeoutError' || err.name === 'AbortError') {
        throw new LlmError('timeout', `Groq no respondió en ${config.groqTimeoutMs / 1000} s.`);
      }
      throw new LlmError('red', `No se pudo conectar con Groq: ${err.message}`);
    }

    if (res.status === 429 && intento < MAX_REINTENTOS_429) {
      await dormir(esperaReintento(res, intento));
      continue;
    }
    if (!res.ok) {
      const detalle = await res.json().then((j) => j?.error?.message).catch(() => null);
      const tipo = res.status === 429 ? 'rate_limit' : (res.status === 401 || res.status === 403) ? 'auth' : res.status === 404 ? 'modelo' : 'http';
      throw new LlmError(tipo, `Groq respondió ${res.status}${detalle ? `: ${detalle}` : ''}`, { status: res.status });
    }

    const json = await res.json();
    const texto = json?.choices?.[0]?.message?.content?.trim();
    if (!texto) throw new LlmError('vacia', 'Groq devolvió una respuesta vacía.');
    return { texto, modelo: json.model || config.groqModel, uso: json.usage || null, intentos: intento + 1 };
  }
}
