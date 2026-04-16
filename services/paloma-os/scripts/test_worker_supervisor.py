"""Test: verifica que BackgroundWorkerManager reinicia workers que crashean."""
import asyncio
import time
import threading
from workers.background import BackgroundWorkerManager


crash_count = {"n": 0}


async def flaky_worker():
    """Worker que crashea 2 veces y luego corre estable."""
    crash_count["n"] += 1
    if crash_count["n"] <= 2:
        raise RuntimeError(f"simulated crash #{crash_count['n']}")
    # Después de 2 crashes corre "normal"
    await asyncio.sleep(3600)  # simula trabajo largo


if __name__ == "__main__":
    # Override backoff for faster test
    import workers.background as bg_mod
    bg_mod._BACKOFF_MIN = 2
    bg_mod._BACKOFF_MAX = 3

    mgr = BackgroundWorkerManager()
    mgr.start_worker("flaky_test", flaky_worker)

    # Esperar ~10s para 2 crashes + 2 backoffs + running state
    time.sleep(10)
    status = mgr.get_status()
    print(f"status: {status}")

    w = status.get("flaky_test", {})
    # Esperamos: crashes=2, restarts=2, dead=False, alive=True (en su 3er intento, sleep largo)
    assert w["crashes"] == 2, f"crashes={w['crashes']} != 2"
    assert w["restarts"] >= 2, f"restarts={w['restarts']} < 2"
    assert not w["dead"], f"dead=True (no debería)"
    assert w["alive"], f"alive=False (no debería)"
    assert crash_count["n"] >= 3, f"solo crasheó {crash_count['n']} veces"

    print("✅ PASS: supervisor reinició el worker 2 veces y lo mantuvo vivo en el 3er intento")

    # Shutdown
    import asyncio as _a
    _a.run(mgr.shutdown())
