#!/usr/bin/env python3
"""
Fase 10 — Evaluación RAGAS del pipeline /rag de TravelMind.

Para cada pregunta de eval/dataset.json y cada estrategia de chunking:
  1. POST /rag  -> respuesta + fragmentos enviados al LLM (campo `fuentes[].fragmento`)
  2. RAGAS (faithfulness, answer_relevancy, context_recall) con Groq como LLM evaluador
  3. Un documento por (pregunta, estrategia) en la colección `evaluaciones` de MongoDB
  4. Promedio por estrategia en eval/resultados/<nombre>/resumen.md

Uso rápido:
  python eval/run_ragas.py --validar                 # revisa el dataset, sin red ni dependencias de ML
  python eval/run_ragas.py --nombre ragas-1 --limite 3 --estrategias sentence-aware   # prueba corta
  python eval/run_ragas.py --nombre ragas-1          # corrida completa (24 x 3 = 72 muestras)

Requisitos: ver eval/requirements.txt, la API arriba (npm start) y GROQ_API_KEY en .env.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EVAL_DIR = Path(__file__).resolve().parent
ESTRATEGIAS = ["fixed-size", "sentence-aware", "semantic"]
METRICAS = ["faithfulness", "answer_relevancy", "context_recall"]


# --------------------------------------------------------------------------------------
# Dataset
# --------------------------------------------------------------------------------------
def cargar_dataset(ruta: Path) -> list[dict]:
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def validar_dataset(pares: list[dict]) -> list[str]:
    """Devuelve la lista de problemas (vacía si todo está bien). No necesita red."""
    errores: list[str] = []
    if len(pares) < 20:
        errores.append(f"Se piden al menos 20 pares y hay {len(pares)}.")
    docs_json = ROOT / "data" / "dataset" / "documentos.json"
    slugs = {d["slug"]: d["idioma"] for d in json.load(open(docs_json, encoding="utf-8"))} if docs_json.exists() else {}
    ids: set[str] = set()
    for p in pares:
        pid = p.get("id", "?")
        if pid in ids:
            errores.append(f"{pid}: id repetido.")
        ids.add(pid)
        for campo in ("pregunta", "ground_truth", "idioma", "docs"):
            if not p.get(campo):
                errores.append(f"{pid}: falta '{campo}'.")
        if p.get("idioma") not in ("es", "en"):
            errores.append(f"{pid}: idioma debe ser es|en.")
        for s in p.get("docs", []):
            if slugs and s not in slugs:
                errores.append(f"{pid}: el documento '{s}' no existe en documentos.json.")
            elif slugs and slugs[s] != p.get("idioma"):
                errores.append(f"{pid}: '{s}' es '{slugs[s]}' pero la pregunta es '{p.get('idioma')}'.")
    return errores


# --------------------------------------------------------------------------------------
# Llamada a /rag
# --------------------------------------------------------------------------------------
def llamar_rag(api_url: str, par: dict, estrategia: str, k: int | None, timeout: int = 90) -> dict:
    import requests  # import tardío: --validar no lo necesita

    cuerpo = {"pregunta": par["pregunta"], "idioma": par["idioma"], "estrategia": estrategia}
    if k:
        cuerpo["k"] = k
    r = requests.post(f"{api_url.rstrip('/')}/rag", json=cuerpo, timeout=timeout)
    r.raise_for_status()
    return r.json()


def id_consulta(db, pregunta: str, estrategia: str):
    """ObjectId del registro que /rag acaba de escribir en `consultas` (el más reciente)."""
    doc = db["consultas"].find_one(
        {"endpoint": "/rag", "pregunta": pregunta, "filtros.estrategia": estrategia},
        sort=[("fecha", -1)],
        projection={"_id": 1},
    )
    return doc["_id"] if doc else None


# --------------------------------------------------------------------------------------
# Agregación y resumen (puro: se puede probar sin red)
# --------------------------------------------------------------------------------------
def _num(x):
    return float(x) if isinstance(x, (int, float)) and not math.isnan(x) else None


def resumir(registros: list[dict]) -> dict:
    """{estrategia: {n_total, n_evaluadas, n_omitidas, <metrica>: media|None}} + clave 'GLOBAL'."""
    grupos: dict[str, list[dict]] = defaultdict(list)
    for r in registros:
        grupos[r["estrategia_chunking"]].append(r)
        grupos["GLOBAL"].append(r)
    out = {}
    for est, rs in grupos.items():
        ev = [r for r in rs if r["metricas"]]
        fila = {"n_total": len(rs), "n_evaluadas": len(ev), "n_omitidas": len(rs) - len(ev)}
        for m in METRICAS:
            vals = [r["metricas"][m] for r in ev if r["metricas"].get(m) is not None]
            fila[m] = sum(vals) / len(vals) if vals else None
            fila[f"{m}_n"] = len(vals)
        out[est] = fila
    return out


def tabla_markdown(resumen: dict) -> str:
    f = lambda v: "—" if v is None else f"{v:.3f}"
    lineas = [
        "| Estrategia | Muestras evaluadas | Faithfulness | Answer relevancy | Context recall |",
        "|---|---|---|---|---|",
    ]
    for est in [*ESTRATEGIAS, "GLOBAL"]:
        if est not in resumen:
            continue
        r = resumen[est]
        nombre = "**Global**" if est == "GLOBAL" else est
        lineas.append(
            f"| {nombre} | {r['n_evaluadas']}/{r['n_total']} | {f(r['faithfulness'])} | "
            f"{f(r['answer_relevancy'])} | {f(r['context_recall'])} |"
        )
    return "\n".join(lineas)


# --------------------------------------------------------------------------------------
# RAGAS
# --------------------------------------------------------------------------------------
def version_ragas() -> str:
    import ragas

    return getattr(ragas, "__version__", "desconocida")


def construir_evaluador(args):
    """LLM evaluador (Groq vía API compatible con OpenAI) y embeddings locales."""
    from langchain_huggingface import HuggingFaceEmbeddings
    from langchain_openai import ChatOpenAI
    from ragas.embeddings import LangchainEmbeddingsWrapper
    from ragas.llms import LangchainLLMWrapper

    clave = os.getenv("GROQ_API_KEY", "")
    if not clave:
        sys.exit("Falta GROQ_API_KEY en .env (el LLM evaluador también usa Groq).")
    llm = LangchainLLMWrapper(
        ChatOpenAI(
            model=args.modelo_eval,
            base_url="https://api.groq.com/openai/v1",
            api_key=clave,
            temperature=0,
            timeout=120,
            max_retries=4,
        )
    )
    emb = LangchainEmbeddingsWrapper(HuggingFaceEmbeddings(model_name=args.embeddings_eval))
    return llm, emb


def evaluar_con_ragas(muestras: list[dict], args) -> list[dict]:
    """muestras: [{pregunta, respuesta, contextos, referencia}] -> [{faithfulness, answer_relevancy, context_recall}]"""
    from ragas import EvaluationDataset, SingleTurnSample, evaluate
    from ragas.metrics import AnswerRelevancy, ContextRecall, Faithfulness
    from ragas.run_config import RunConfig

    llm, emb = construir_evaluador(args)
    ds = EvaluationDataset(
        samples=[
            SingleTurnSample(
                user_input=m["pregunta"],
                response=m["respuesta"],
                retrieved_contexts=m["contextos"],
                reference=m["referencia"],
            )
            for m in muestras
        ]
    )
    # strictness=1: Groq no acepta n>1 en chat.completions y el valor por defecto (3) lo pide.
    metricas = [Faithfulness(), AnswerRelevancy(strictness=args.strictness), ContextRecall()]
    resultado = evaluate(
        dataset=ds,
        metrics=metricas,
        llm=llm,
        embeddings=emb,
        run_config=RunConfig(max_workers=args.workers, timeout=180, max_retries=6),
        raise_exceptions=False,
        show_progress=True,
    )
    df = resultado.to_pandas()
    filas = []
    for _, fila in df.iterrows():
        filas.append({m: _num(fila.get(m)) for m in METRICAS})
    return filas


# --------------------------------------------------------------------------------------
# Principal
# --------------------------------------------------------------------------------------
def cargar_env():
    try:
        from dotenv import load_dotenv

        load_dotenv(ROOT / ".env")
    except ImportError:
        pass


def main():
    ap = argparse.ArgumentParser(description="Evaluación RAGAS de TravelMind (/rag)")
    ap.add_argument("--validar", action="store_true", help="solo valida eval/dataset.json y termina")
    ap.add_argument("--nombre", default=datetime.now().strftime("ragas-%Y%m%d-%H%M"))
    ap.add_argument("--dataset", default=str(EVAL_DIR / "dataset.json"))
    ap.add_argument("--api-url", default=os.getenv("TRAVELMIND_API", "http://localhost:3000"))
    ap.add_argument("--estrategias", nargs="+", default=ESTRATEGIAS, choices=ESTRATEGIAS)
    ap.add_argument("--k", type=int, default=None, help="fragmentos por consulta (por defecto RAG_K del servidor)")
    ap.add_argument("--limite", type=int, default=None, help="usar solo las N primeras preguntas (prueba corta)")
    ap.add_argument("--pausa-ms", type=int, default=2500, help="espera entre llamadas a /rag (límite de Groq)")
    ap.add_argument("--modelo-eval", default=os.getenv("EVAL_LLM_MODEL", "llama-3.3-70b-versatile"),
                    help="modelo de Groq que actúa como juez; confirma el vigente en console.groq.com/docs/models")
    ap.add_argument("--embeddings-eval", default=os.getenv("EVAL_EMBEDDINGS", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"),
                    help="embeddings de answer_relevancy; multilingüe porque hay preguntas en español e inglés")
    ap.add_argument("--strictness", type=int, default=1)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--sin-mongo", action="store_true", help="no escribir en MongoDB (solo JSON y resumen)")
    ap.add_argument("--reset", action="store_true", help="borra evaluaciones previas con el mismo --nombre")
    args = ap.parse_args()

    cargar_env()
    pares = cargar_dataset(Path(args.dataset))
    errores = validar_dataset(pares)
    if errores:
        print("Dataset inválido:\n - " + "\n - ".join(errores))
        sys.exit(1)
    print(f"Dataset OK: {len(pares)} pares ({sum(p['idioma'] == 'en' for p in pares)} en inglés).")
    if args.validar:
        return
    if args.limite:
        pares = pares[: args.limite]

    ver = version_ragas()
    mayor, menor = (int(x) for x in ver.split(".")[:2])
    if (mayor, menor) < (0, 2):
        sys.exit(f"ragas {ver} usa otra API (dataset con columnas question/contexts). Este script requiere ragas>=0.2,<0.4.")
    modelo_eval = f"ragas-{ver} · {args.modelo_eval}"
    print(f"RAGAS {ver} · juez: {args.modelo_eval} · embeddings: {args.embeddings_eval}")

    db = None
    if not args.sin_mongo:
        from pymongo import MongoClient

        uri = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/travelmind")
        cliente = MongoClient(uri, serverSelectionTimeoutMS=8000)
        try:
            cliente.admin.command("ping")
        except Exception as e:  # noqa: BLE001
            sys.exit(f"No hay conexión a MongoDB ({e}). Si la API usa la base en memoria, Python no puede verla: "
                     "usa Atlas/mongod local o ejecuta con --sin-mongo.")
        db = cliente[os.getenv("MONGODB_DB", "travelmind")]
        previas = db["evaluaciones"].count_documents({"evaluacion": args.nombre})
        if previas and not args.reset:
            sys.exit(f"Ya hay {previas} evaluaciones llamadas '{args.nombre}'. Usa otro --nombre o --reset.")
        if previas:
            db["evaluaciones"].delete_many({"evaluacion": args.nombre})

    # 1) Recoger respuestas y contextos de /rag
    registros: list[dict] = []
    for est in args.estrategias:
        for i, par in enumerate(pares, 1):
            print(f"[{est}] {par['id']} ({i}/{len(pares)}) {par['pregunta'][:60]}…")
            reg = {
                "pregunta_id": par["id"], "tipo": par.get("tipo"), "pregunta": par["pregunta"],
                "referencia": par["ground_truth"], "estrategia_chunking": est,
                "respuesta": "", "contextos": [], "modo_rag": None, "mejor_score": None,
                "consulta_oid": None, "metricas": {}, "error": None,
            }
            try:
                r = llamar_rag(args.api_url, par, est, args.k)
                reg.update(
                    respuesta=r.get("respuesta", ""), modo_rag=r.get("modo"), mejor_score=r.get("mejor_score"),
                    contextos=[f["fragmento"] for f in r.get("fuentes", []) if f.get("fragmento")],
                )
                if db is not None:
                    reg["consulta_oid"] = id_consulta(db, par["pregunta"], est)
            except Exception as e:  # noqa: BLE001
                reg["error"] = f"/rag falló: {e}"
                print("   ", reg["error"])
            registros.append(reg)
            time.sleep(args.pausa_ms / 1000)

    # 2) RAGAS solo sobre las respuestas generadas por el LLM (modo 'rag'): una respuesta
    #    "sin información" o de solo recuperación no tiene contexto/generación que evaluar.
    evaluables = [r for r in registros if r["modo_rag"] == "rag" and r["contextos"] and r["respuesta"]]
    for r in registros:
        if r not in evaluables and not r["error"]:
            r["error"] = f"omitida: modo_rag={r['modo_rag']} (sin respuesta generada con contexto)"
    print(f"\nEvaluando con RAGAS {len(evaluables)} de {len(registros)} muestras…")
    if evaluables:
        puntajes = evaluar_con_ragas(evaluables, args)
        for r, s in zip(evaluables, puntajes):
            r["metricas"] = {m: s[m] for m in METRICAS}

    # 3) Guardar
    fecha = datetime.now(timezone.utc)
    salida = EVAL_DIR / "resultados" / args.nombre
    salida.mkdir(parents=True, exist_ok=True)
    with open(salida / "resultados.json", "w", encoding="utf-8") as f:
        json.dump([{**r, "consulta_oid": str(r["consulta_oid"]) if r["consulta_oid"] else None} for r in registros],
                  f, ensure_ascii=False, indent=2)

    if db is not None:
        docs = []
        for r in registros:
            if r["consulta_oid"] is None:
                continue  # el esquema exige id_consulta; sin él no se puede insertar
            docs.append({
                "id_consulta": r["consulta_oid"], "fecha": fecha, "metricas": r["metricas"],
                "modelo_eval": modelo_eval, "evaluacion": args.nombre,
                "estrategia_chunking": r["estrategia_chunking"], "pregunta_id": r["pregunta_id"],
                "pregunta": r["pregunta"], "modo_rag": r["modo_rag"], "n_contextos": len(r["contextos"]),
                **({"nota": r["error"]} if r["error"] else {}),
            })
        if docs:
            db["evaluaciones"].insert_many(docs)
        print(f"MongoDB: {len(docs)} documentos en `evaluaciones` (evaluacion='{args.nombre}').")

    resumen = resumir(registros)
    md = [
        f"# Evaluación RAGAS — {args.nombre}", "",
        f"- Fecha: {fecha:%Y-%m-%d %H:%M} UTC · {modelo_eval} · embeddings `{args.embeddings_eval}`",
        f"- Preguntas: {len(pares)} · estrategias: {', '.join(args.estrategias)} · answer_relevancy con strictness={args.strictness}",
        "", "## Promedio por estrategia", "", tabla_markdown(resumen), "",
        "Una celda `—` significa que ninguna muestra produjo ese puntaje (RAGAS lo deja en NaN si el juez falla).", "",
    ]
    omitidas = [r for r in registros if r["error"]]
    if omitidas:
        md += ["## Muestras sin puntaje", ""] + [f"- {r['estrategia_chunking']} · {r['pregunta_id']}: {r['error']}" for r in omitidas]
    (salida / "resumen.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n" + tabla_markdown(resumen))
    print(f"\nArchivos en {salida}")


if __name__ == "__main__":
    main()
