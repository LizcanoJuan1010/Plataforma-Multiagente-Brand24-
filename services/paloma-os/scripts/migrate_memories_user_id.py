"""Migración: las memorias antiguas (sin user_id) se marcan como
LEGACY_USER_ID para que NO se mezclen con las memorias de usuarios reales.

Importante: las memorias huérfanas que contienen datos personales
(category=perfil_natal, ALERTAs con nombres reales, etc.) son riesgo de
privacidad. Este script las mueve a una partición "limbo" desde donde:

  - NO se sirven a ningún usuario real (filtrado estricto por user_id).
  - El admin puede revisarlas con un script de auditoría posterior.
  - Si tienen datos sensibles, el admin puede borrarlas manualmente.

Ejecutar UNA VEZ después del deploy del fix:
    docker exec palomapresidentialadministrativecomplete-paloma-os-1 \
        python3 /app/scripts/migrate_memories_user_id.py
"""
import asyncio
import sys
sys.path.insert(0, "/app")


async def main():
    from db import connect_db, get_db
    from core.memory import LEGACY_USER_ID

    await connect_db()
    db = get_db()
    if db is None:
        print("✗ No DB connection")
        return

    col = db["memories"]

    # 1. Cuántas hay sin user_id
    without = await col.count_documents({"user_id": {"$exists": False}})
    with_uid = await col.count_documents({"user_id": {"$exists": True}})
    total = without + with_uid
    print(f"Total memorias: {total}")
    print(f"  Con user_id: {with_uid}")
    print(f"  Sin user_id (a migrar): {without}")

    if without == 0:
        print("Nada que migrar.")
        return

    # 2. Crear índice compuesto (idempotente)
    print("\nCreando índices…")
    try:
        await col.create_index([("agent_id", 1), ("user_id", 1)])
        await col.create_index([("agent_id", 1), ("user_id", 1), ("hash", 1)])
        print("  Índices OK")
    except Exception as e:
        print(f"  ⚠ Falló creación índice (puede ya existir): {e}")

    # 3. Migrar: bulk update — marcar todas las orphan con LEGACY_USER_ID
    print(f"\nMigrando {without} memorias huérfanas → user_id='{LEGACY_USER_ID}'…")
    result = await col.update_many(
        {"user_id": {"$exists": False}},
        {"$set": {"user_id": LEGACY_USER_ID}},
    )
    print(f"  ✓ Modificados: {result.modified_count}")

    # 4. Reporte final por agente
    print("\nDistribución final por agent_id (top 10):")
    pipeline = [
        {"$group": {
            "_id": {"agent_id": "$agent_id", "user_id": "$user_id"},
            "count": {"$sum": 1},
        }},
        {"$sort": {"count": -1}},
        {"$limit": 15},
    ]
    cursor = col.aggregate(pipeline)
    async for doc in cursor:
        uid = doc["_id"].get("user_id", "??")
        agent = doc["_id"].get("agent_id", "??")
        n = doc["count"]
        legacy_mark = " [LEGACY]" if uid == LEGACY_USER_ID else ""
        print(f"  {agent:30} user={uid[:30]:30} = {n}{legacy_mark}")

    print("\n✓ Memorias migradas.")
    print(f"\nIMPORTANTE: las {without} memorias legacy están ahora en")
    print(f"user_id='{LEGACY_USER_ID}' — NO se servirán a usuarios reales.")
    print("Si tienen datos personales y querés borrarlas:")
    print(f"  db.memories.deleteMany({{user_id: '{LEGACY_USER_ID}'}})")

    # 5. Conversations huérfanas — mismo tratamiento
    print()
    conv_col = db["conversations"]
    conv_orphan = await conv_col.count_documents({"user_id": {"$exists": False}})
    print(f"Conversations sin user_id (a migrar): {conv_orphan}")
    if conv_orphan > 0:
        result = await conv_col.update_many(
            {"user_id": {"$exists": False}},
            {"$set": {"user_id": LEGACY_USER_ID}},
        )
        print(f"  ✓ Conversations marcadas: {result.modified_count}")
    print("\n✓ Migración completa.")


if __name__ == "__main__":
    asyncio.run(main())
