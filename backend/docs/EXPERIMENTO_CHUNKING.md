# Fase 9 — Experimento de chunking

Compara `fixed-size`, `sentence-aware` y `semantic` con las **mismas 10 consultas**, `k = 4`, RAG real con Groq.
Todo queda en MongoDB (colección `experimentos`, un documento por estrategia) y en `docs/resultados/<nombre>/`.

## Qué hay

| Archivo | Para qué |
|---|---|
| `data/experimento/consultas.json` | Las 10 consultas fijas, con documentos y palabras clave esperadas (ancladas al dataset) |
| `scripts/experimento.js` | Ejecuta consulta × estrategia, guarda chunks (ids, scores, textos), respuesta, tiempos y métricas |
| `scripts/experimento-informe.js` | Hoja de calificación **ciega**, importación de notas e informe final |
| `scripts/lib/experimento.js` | Lógica (métricas, estadísticas de chunks, tablas, conclusión basada en datos) |
| `scripts/test-experimento.js` | Pruebas sin red ni Mongo (`npm run test:experimento`) |

## Las 10 consultas

| Id | Tipo | Qué mide |
|---|---|---|
| Q01 | Dato puntual | Un dato concreto en un solo documento (año y pueblo de la madre Laura) |
| Q02 | Semántica general | Pregunta abierta (aves y humedales); cualquier documento esperado vale |
| Q03 | Varios documentos | Reunir al menos dos documentos (café, patrimonio, miradores) |
| Q04 | Comparación | Termales del Ruiz vs Coconuco: necesita chunks de ambos |
| Q05 | Recomendaciones prácticas | Qué llevar a Utría: la respuesta está al final del documento |
| Q06 | Restricciones | Presión arterial alta en termales de altura |
| Q07 | Temporal | Meses de avistamiento de ballenas (rangos distintos entre documentos) |
| Q08 | Presupuesto | Plan económico con metro, sin precios en la base |
| Q09 | Inglés | Escalada cerca de Bogotá (`idioma = en`) |
| Q10 | Trampa | Precio y horario de Jaime Duque: **no están en la base** |

## Cómo ejecutarlo

Requisitos: chunks de las 3 estrategias en MongoDB y `GROQ_API_KEY` en `.env`.

```bash
npm run build:chunks -- --estrategia all          # si aún no existen
npm run vector-indexes                            # solo Atlas
npm run experimento -- --nombre exp-1 --sin-umbral
```

- `--sin-umbral` desactiva `RAG_MIN_SCORE` para que el LLM vea siempre el contexto. Así se mide si **inventa**, no si el umbral lo frena. Si quieres medir el sistema tal como está en producción, córrelo también sin esa opción con otro `--nombre`.
- `--pausa-ms 2500` (por defecto) evita el límite de peticiones de Groq. `--sin-llm` compara solo los chunks recuperados.
- Se guarda tras cada estrategia: si se corta la cuota, no se pierde lo hecho. Para repetir un nombre usa `--reset`.

## Calificación de calidad percibida (9.4)

Cada integrante, **por separado** (mínimo dos):

```bash
npm run experimento:informe -- plantilla --nombre exp-1 --evaluador Ana
# rellenar docs/resultados/exp-1/calificar-Ana.csv
npm run experimento:informe -- importar --nombre exp-1 --evaluador Ana --archivo docs/resultados/exp-1/calificar-Ana.csv
```

La hoja es **ciega**: las 30 respuestas salen mezcladas con un código (R01…R30) y sin el nombre de la estrategia, para reducir el sesgo. Escala de 1 a 5:

| Criterio | 1 | 5 |
|---|---|---|
| `relevancia` | No responde lo preguntado | Responde justo lo preguntado |
| `completitud` | Falta casi todo | Cubre todo lo que el contexto permitía |
| `sin_alucinacion` | Inventa datos | No añade nada que no esté en las fuentes |
| `coherencia` | Mezcla fragmentos sin relación | Las fuentes citadas sostienen cada afirmación |

Reimportar a un evaluador reemplaza sus notas. El informe promedia a todos y reporta el acuerdo entre evaluadores.

## Métricas objetivas (9.3)

Salen de `$group` (igual que `GET /stats/chunks`) y se guardan en `metricas.chunks`: nº de chunks, chunks por documento, longitud media/desviación/máximo en caracteres y tokens, y dos medidas del problema de «corta ideas a la mitad»: `% que no termina en fin de oración` y `% que empieza en minúscula`.
En `metricas.recuperacion`: score medio del primer resultado, **acierto de documento** (¿hay un documento esperado entre los 4 chunks?), cobertura de palabras clave en el contexto y en la respuesta, tiempos, y en Q10 si el sistema **se abstuvo o dio cifras**.
Estas métricas automáticas son un apoyo objetivo; no sustituyen la calificación humana.

## Estimación previa (sin embeddings, tokens aproximados)

Sobre los 100 documentos actuales, con un contador de tokens aproximado (el real lo da `build:chunks`):

| | fixed-size | sentence-aware |
|---|---|---|
| Chunks | 314 | 397 |
| Chunks por documento | 3,14 | 3,97 |
| Longitud media (caracteres) | 730 | 639 |
| Desviación (caracteres) | 150 | 132 |
| % que no termina en fin de oración | 66,9 % | 0 % |
| % que empieza en minúscula | 63,1 % | 0 % |

Para `semantic` no hay estimación: necesita los embeddings por oración. Rehaz esta tabla con las cifras reales del experimento.

## Cómo argumentar la conclusión (9.5)

`tabla.md` trae un borrador con cifras reales; tu trabajo es **explicar el porqué** con evidencia concreta:

1. Busca en la sección 6 de `tabla.md` una consulta donde las estrategias difieran y compara los chunks recuperados (`chunks_ids` en el CSV te lleva al chunk exacto en Compass).
2. Relaciona la diferencia con una cifra de la tabla 1: p. ej., si Q05 falla en fixed-size, mira si el chunk recuperado empieza o termina a mitad de frase.
3. Pesa el costo: `semantic` exige un embedding por oración en la ingesta y su resultado depende del umbral (prueba `--probar-umbrales` y justifica el elegido); compara también los tiempos.
4. Cierra con una recomendación para el dominio turístico apoyada en tres números de las tablas, no en preferencias.
5. Declara las limitaciones: 10 consultas, 2 evaluadores, un solo LLM, y que Q10 es una sola trampa.

## Criterio de terminado

- [ ] 30 respuestas (10 × 3) guardadas en `experimentos`
- [ ] Al menos 2 evaluadores importados
- [ ] `docs/resultados/<nombre>/tabla.md` con tablas 1–5 completas
- [ ] Conclusión del borrador reescrita con el porqué de cada diferencia
