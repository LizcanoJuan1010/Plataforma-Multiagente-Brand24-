"""
F0.5 backfill — re-tagear el campo `entities[]` en colecciones históricas
usando `extract_candidates`. Idempotente: solo actualiza docs cuyas entities
estén vacías o falten (no sobreescribe taggeos manuales).

Cubre:
  - alerts            → title + message + description
  - monitor_items     → title + summary + content + text
  - legal_alerts      → titulo + descripcion
  - fiscal_alerts     → title + description (cero esperado, confirma G1)

Uso:
    docker exec palomapresidentialadministrativecomplete-paloma-os-1 \
        python /app/scripts/backfill_entities_tagging.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pymongo import MongoClient, UpdateOne

from features.entity_extractor import extract_candidates


COLLECTIONS = [
    ("alerts",         ["title", "message", "description"]),
    ("monitor_items",  ["title", "summary", "content", "text"]),
    ("legal_alerts",   ["titulo", "descripcion"]),
    ("fiscal_alerts",  ["title", "description"]),
]


def main() -> int:
    mongo_uri = os.getenv("MONGO_URI") or "mongodb://mongodb:27017"
    db_name = os.getenv("MONGO_DB", "paloma_os")
    db = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)[db_name]

    print(f"\nBackfill entities tagging — DB={db_name}\n")

    for coll_name, text_fields in COLLECTIONS:
        if coll_name not in db.list_collection_names():
            print(f"[skip] {coll_name} (collection no existe)")
            continue

        coll = db[coll_name]
        # docs sin entities o con entities vacío
        query = {"$or": [{"entities": {"$exists": False}}, {"entities": []}]}
        total = coll.count_documents(query)
        if total == 0:
            print(f"[ok]  {coll_name:<18} 0 docs sin tag (nada que hacer)")
            continue

        print(f"[run] {coll_name:<18} {total} docs por procesar...")
        ops: list[UpdateOne] = []
        tagged = 0
        BATCH = 500

        for doc in coll.find(query, projection={f: 1 for f in text_fields}):
            text = " ".join(str(doc.get(f) or "") for f in text_fields)
            ents = extract_candidates(text)
            if ents:
                ops.append(UpdateOne(
                    {"_id": doc["_id"]},
                    {"$set": {"entities": ents}},
                ))
                tagged += 1
            if len(ops) >= BATCH:
                coll.bulk_write(ops, ordered=False)
                ops.clear()

        if ops:
            coll.bulk_write(ops, ordered=False)

        print(f"      → {tagged}/{total} docs taggeados ({tagged * 100 // max(total, 1)}%)")

    print("\nBackfill completo.\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
