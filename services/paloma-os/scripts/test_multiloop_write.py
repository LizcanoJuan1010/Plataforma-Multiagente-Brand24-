"""Test: escritura Mongo desde un thread con su propio event loop.
Simula exactamente lo que hace BackgroundWorkerManager._thread_target.
Si falla con 'different loop', el fix de Fase 1 no funcionó.
"""
import asyncio
import threading
import time

from db import connect_db, close_db, get_db
from storage._mongo_helpers import mongo_fire_and_forget, get_stats


TEST_COLL = "_test_multiloop"


async def main_loop_write():
    """Write from main loop."""
    await connect_db()
    db = get_db()
    assert db is not None, "main loop db is None"
    res = await db[TEST_COLL].insert_one({"from": "main", "ts": time.time()})
    print(f"[MAIN] insert OK, id={res.inserted_id}")


def thread_worker(name: str, use_fire_and_forget: bool):
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    result = {"ok": False, "err": None, "id": None}

    async def _run():
        try:
            await connect_db()
            db = get_db()
            if db is None:
                raise RuntimeError("get_db() returned None in thread")
            if use_fire_and_forget:
                mongo_fire_and_forget(
                    db[TEST_COLL].insert_one({"from": name, "via": "f_and_f", "ts": time.time()})
                )
                # dar un tic para que el task complete
                await asyncio.sleep(0.5)
                result["ok"] = True
                result["id"] = "(fire_and_forget)"
            else:
                res = await db[TEST_COLL].insert_one({"from": name, "via": "await", "ts": time.time()})
                result["ok"] = True
                result["id"] = str(res.inserted_id)
        except Exception as e:
            result["err"] = f"{type(e).__name__}: {e}"
        finally:
            try:
                await close_db()
            except Exception:
                pass

    try:
        loop.run_until_complete(_run())
    finally:
        loop.close()

    if result["ok"]:
        print(f"[{name}] insert OK id={result['id']}")
    else:
        print(f"[{name}] FAILED: {result['err']}")
    return result["ok"]


async def verify_count():
    db = get_db()
    n = await db[TEST_COLL].count_documents({})
    print(f"[VERIFY] Total docs en {TEST_COLL}: {n}")
    # Listar los documentos
    async for doc in db[TEST_COLL].find({}).limit(20):
        print(f"  - {doc}")


async def cleanup():
    db = get_db()
    await db[TEST_COLL].drop()
    print(f"[CLEANUP] {TEST_COLL} dropped")


if __name__ == "__main__":
    # 1. Main-loop write
    asyncio.run(main_loop_write())

    # 2. Thread-loop writes (2 threads en paralelo)
    threads = []
    results = []
    for i, use_ff in enumerate([(False), (True), (False)]):
        t_name = f"thread_{i}_{'ff' if use_ff else 'await'}"
        t = threading.Thread(target=lambda n=t_name, f=use_ff: results.append(thread_worker(n, f)))
        threads.append(t)
        t.start()
    for t in threads:
        t.join()

    # 3. Verify + cleanup (main loop)
    async def finish():
        await connect_db()
        await verify_count()
        stats = get_stats()
        print(f"[STATS] mongo_fire_and_forget: {stats}")
        await cleanup()
        await close_db()

    asyncio.run(finish())

    total_ok = 1 + sum(1 for r in results if r)  # 1 main + threads
    total_expected = 1 + len(results)
    print(f"\n=== RESULT: {total_ok}/{total_expected} escrituras OK ===")
    if total_ok == total_expected:
        print("✅ FIX CROSS-LOOP FUNCIONA")
    else:
        print("❌ FIX CROSS-LOOP ROTO")
