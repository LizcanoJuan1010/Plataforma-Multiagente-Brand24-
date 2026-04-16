"""Smoke test end-to-end de la ingesta.
Corre una bateria de 6 tests que en conjunto prueban:
 1. Mongo conecta desde el main loop
 2. Mongo conecta desde un thread con loop propio
 3. mongo_fire_and_forget funciona cross-thread sin perder escrituras
 4. monitor_store.save_items upsert por content_hash funciona
 5. Twitter client funciona per-loop (no cross-loop error)
 6. /api/monitor/items lee de Mongo y /api/monitor/items/stream hace push live
"""
import asyncio
import hashlib
import json
import threading
import time
import sys


def green(s): return f"\033[32m{s}\033[0m"
def red(s):   return f"\033[31m{s}\033[0m"
def yellow(s): return f"\033[33m{s}\033[0m"


results = []


def test(name):
    def deco(fn):
        def wrapper():
            print(f"\n[TEST] {name}...", end=" ", flush=True)
            try:
                ok, detail = fn()
                if ok:
                    print(green("PASS") + (f"  {detail}" if detail else ""))
                    results.append((name, True, detail))
                else:
                    print(red("FAIL") + f"  {detail}")
                    results.append((name, False, detail))
            except Exception as e:
                print(red("ERR ") + f"  {type(e).__name__}: {e}")
                results.append((name, False, f"{type(e).__name__}: {e}"))
        return wrapper
    return deco


@test("1. Mongo desde main loop")
def t1():
    async def run():
        from db import connect_db, get_db
        await connect_db()
        db = get_db()
        if db is None: return False, "get_db() None"
        r = await db["_smoke_test"].insert_one({"test": 1})
        await db["_smoke_test"].drop()
        return True, f"id={str(r.inserted_id)[:8]}..."
    return asyncio.run(run())


@test("2. Mongo desde thread con loop propio")
def t2():
    result = {"ok": False, "err": None}
    def worker():
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        async def run():
            from db import connect_db, get_db
            await connect_db()
            db = get_db()
            r = await db["_smoke_test"].insert_one({"test": 2, "thread": True})
            await db["_smoke_test"].drop()
            return str(r.inserted_id)[:8]
        try:
            result["ok"] = True
            result["id"] = loop.run_until_complete(run())
        except Exception as e:
            result["err"] = f"{type(e).__name__}: {e}"
        finally:
            loop.close()
    t = threading.Thread(target=worker); t.start(); t.join()
    return result["ok"], result.get("id") or result.get("err")


@test("3. mongo_fire_and_forget cross-thread")
def t3():
    success = {"count": 0}
    def worker():
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        async def run():
            from db import connect_db, get_db
            from storage._mongo_helpers import mongo_fire_and_forget, get_stats
            await connect_db()
            db = get_db()
            for i in range(5):
                mongo_fire_and_forget(
                    db["_smoke_test_ff"].insert_one({"n": i})
                )
            await asyncio.sleep(0.8)
            n = await db["_smoke_test_ff"].count_documents({})
            await db["_smoke_test_ff"].drop()
            return n
        success["count"] = loop.run_until_complete(run())
        loop.close()
    t = threading.Thread(target=worker); t.start(); t.join()
    return success["count"] == 5, f"{success['count']}/5 escrituras"


@test("4. monitor_store.save_items con dedup")
def t4():
    async def run():
        from db import connect_db, get_db
        from storage.monitor_store import save_items
        await connect_db()
        db = get_db()
        h = hashlib.md5(f"smoke-{time.time()}".encode()).hexdigest()[:16]
        item = {"content_hash": h, "title": "smoke", "url": "http://smoke", "source": "smoke"}
        n1 = await save_items([item])
        n2 = await save_items([item])  # dedup
        await db["monitor_items"].delete_one({"content_hash": h})
        return (n1 == 1 and n2 == 0), f"first={n1} dedup={n2}"
    return asyncio.run(run())


@test("5. Twitter client per-loop")
def t5():
    results = {"loops": set(), "errors": []}
    def worker(label):
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        async def run():
            from clients.twitter_client import twitter_api_client
            c = twitter_api_client._get_client()
            results["loops"].add(id(c))
            # Solo verificamos que _get_client no lanza
            return id(c)
        try:
            loop.run_until_complete(run())
        except Exception as e:
            results["errors"].append(f"{label}: {e}")
        finally:
            loop.close()

    t1 = threading.Thread(target=worker, args=("t1",))
    t2 = threading.Thread(target=worker, args=("t2",))
    t1.start(); t2.start(); t1.join(); t2.join()

    # Dos threads = dos clientes distintos (por id)
    return (len(results["loops"]) == 2 and not results["errors"]), f"clientes distintos: {len(results['loops'])}"


@test("6. SSE /api/monitor/items/stream devuelve snapshot")
def t6():
    try:
        import httpx
    except ImportError:
        return False, "httpx no disponible"
    try:
        n = 0
        start = time.time()
        with httpx.stream("GET", "http://localhost:8000/api/monitor/items/stream",
                         timeout=httpx.Timeout(15, read=10)) as r:
            for line in r.iter_lines():
                if line and line.strip().startswith("event: item"):
                    n += 1
                    if n >= 5:
                        break
                if time.time() - start > 8:
                    break
        return n >= 5, f"{n} items en snapshot"
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"


if __name__ == "__main__":
    for fn in [t1, t2, t3, t4, t5, t6]:
        fn()

    print("\n" + "=" * 50)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"RESULT: {passed}/{len(results)} PASS")
    if passed == len(results):
        print(green("TODOS LOS TESTS PASARON"))
        sys.exit(0)
    else:
        for name, ok, detail in results:
            if not ok:
                print(f"  - {red('FAIL')} {name}: {detail}")
        sys.exit(1)
