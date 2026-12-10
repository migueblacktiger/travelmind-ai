# Fase 10 — Evaluación RAGAS

Mide `faithfulness`, `answer_relevancy` y `context_recall` de `/rag` con las 3 estrategias de chunking.

## Pasos
```bash
python -m venv .venv-eval && source .venv-eval/bin/activate
pip install -r eval/requirements.txt
pip show ragas                       # el script exige 0.2.x o 0.3.x
npm run eval:validar                 # comprueba dataset.json (sin red)
npm start                            # API arriba, con GROQ_API_KEY en .env y chunks de las 3 estrategias
python eval/run_ragas.py --nombre prueba --limite 3 --estrategias sentence-aware   # prueba corta
python eval/run_ragas.py --nombre ragas-1                                         # 24 x 3 = 72 muestras
```
Salida: `eval/resultados/<nombre>/resumen.md` (tabla para el informe) y `resultados.json`;
un documento por (pregunta, estrategia) en `evaluaciones`.

## Decisiones a declarar en el informe
- **Juez**: `EVAL_LLM_MODEL` (por defecto `llama-3.3-70b-versatile` en Groq; confirma que siga vigente). Es distinto del modelo que genera en `/rag`, para no evaluarse a sí mismo.
- **Embeddings de answer_relevancy**: multilingüe (`paraphrase-multilingual-MiniLM-L12-v2`), porque hay preguntas en es y en.
- **`strictness=1`** en answer_relevancy: Groq rechaza `n>1`, que RAGAS pide por defecto (3). Esto vuelve la métrica más ruidosa.
- **Solo se puntúan respuestas con `modo = "rag"`**. Si el umbral `RAG_MIN_SCORE` frena una pregunta (`sin_informacion`), queda registrada con `metricas: {}` y una `nota`, y se cuenta en la columna "Muestras evaluadas".
- `id_consulta` es el `_id` del registro que `/rag` escribió en `consultas`. Python debe poder conectar a esa misma base (Atlas o mongod local); con la base en memoria de Node usa `--sin-mongo`.
- Limitaciones: 24 preguntas, un solo juez, `ground_truth` escritos por un autor, juez y generador son LLM.
