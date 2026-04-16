"""Migra items.json/digests.json/alerts.json a MongoDB.
Idempotente: items upsert por content_hash, digests/alerts por contenido unico.
"""
import asyncio, json, hashlib
from pathlib import Path
from db import connect_db, get_db, close_db
from pymongo import UpdateOne


def _h(title: str, url: str = "") -> str:
    normalized = f"{title.strip().lower()[:80]}|{url.lower()}"
    return hashlib.md5(normalized.encode()).hexdigest()[:16]


async def main():
    await connect_db()
    db = get_db()
    if db is None:
        print("ERROR: get_db() retorno None")
        return

    base = Path("/app/proactive_data/monitor")
    if not base.exists():
        print(f"Directorio {base} no existe — nada que migrar")
        return

    # ---- items ----
    items_path = base / "items.json"
    if items_path.exists():
        items = json.loads(items_path.read_text())
        ops = []
        for it in items:
            h = it.get("content_hash") or _h(it.get("title", ""), it.get("url", ""))
            it["content_hash"] = h
            ops.append(UpdateOne({"content_hash": h}, {"$setOnInsert": it}, upsert=True))
        if ops:
            res = await db["monitor_items"].bulk_write(ops, ordered=False)
            print(f"items: upsertados {res.upserted_count}/{len(ops)}, modificados {res.modified_count}")

    # ---- digests ----
    digests_path = base / "digests.json"
    if digests_path.exists():
        digests = json.loads(digests_path.read_text())
        existing_ids = set()
        async for d in db["monitor_digests"].find({}, {"id": 1}):
            if d.get("id"):
                existing_ids.add(d["id"])
        new_digests = [d for d in digests if d.get("id") and d["id"] not in existing_ids]
        if new_digests:
            await db["monitor_digests"].insert_many(new_digests)
        print(f"digests: {len(new_digests)} nuevos (total JSON: {len(digests)})")

    # ---- alerts ----
    alerts_path = base / "alerts.json"
    if alerts_path.exists():
        alerts = json.loads(alerts_path.read_text())
        existing_ids = set()
        async for a in db["monitor_alerts"].find({}, {"id": 1}):
            if a.get("id"):
                existing_ids.add(a["id"])
        new_alerts = [a for a in alerts if a.get("id") and a["id"] not in existing_ids]
        if new_alerts:
            await db["monitor_alerts"].insert_many(new_alerts)
        print(f"alerts: {len(new_alerts)} nuevos (total JSON: {len(alerts)})")

    # Totales
    print("\n=== Totales en MongoDB ===")
    for col in ("monitor_items", "monitor_digests", "monitor_alerts"):
        n = await db[col].count_documents({})
        print(f"  {col}: {n}")

    await close_db()


if __name__ == "__main__":
    asyncio.run(main())
