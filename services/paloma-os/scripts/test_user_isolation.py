"""Test suite del aislamiento por user_id en memorias.

Smoke tests post-deploy para verificar que el fix 2026-05 funciona:
  1. Crear 2 usuarios ficticios (juan_test, maria_test)
  2. Guardar memorias diferentes para cada uno con MISMO agent_id
  3. Verificar que GET solo devuelve las del user pedido
  4. Verificar que get_memory_context(agent, user_juan) NO contiene contenido
     de María (y viceversa)
  5. Verificar que clear_memories(agent, juan) NO borra las de María
  6. Cleanup de los datos de test
"""
import asyncio
import sys
sys.path.insert(0, "/app")


JUAN = "_test_isolation_juan@dev.com"
MARIA = "_test_isolation_maria@dev.com"
AGENT = "urania"  # cualquier agente válido


async def main():
    from db import connect_db, get_db
    from core.memory import add_memory, get_memories, get_memory_context, clear_memories

    await connect_db()
    db = get_db()
    if db is None:
        print("✗ No DB")
        return False

    print("═══ TEST: Aislamiento user_id en memoria ═══\n")

    # Cleanup previo (si hay basura de runs anteriores)
    await clear_memories(AGENT, user_id=JUAN)
    await clear_memories(AGENT, user_id=MARIA)

    # ── Test 1: add_memory por user diferenciado ──
    print("Test 1: add_memory con user_id distinto")
    await add_memory(AGENT, "Juan tiene Sol en Aries 15°", "perfil_natal", user_id=JUAN)
    await add_memory(AGENT, "Juan prefiere análisis profundo", "preferencia", user_id=JUAN)
    await add_memory(AGENT, "Maria tiene Sol en Libra 22°", "perfil_natal", user_id=MARIA)
    await add_memory(AGENT, "Maria pidió análisis kármico", "consulta_previa", user_id=MARIA)
    print("  ✓ Insertadas 2 memorias para Juan, 2 para Maria\n")

    # ── Test 2: get_memories solo devuelve las del user ──
    print("Test 2: get_memories filtrado por user_id")
    juan_mems = await get_memories(AGENT, user_id=JUAN, limit=10)
    maria_mems = await get_memories(AGENT, user_id=MARIA, limit=10)
    assert len(juan_mems) == 2, f"Juan: esperado 2, obtuvo {len(juan_mems)}"
    assert len(maria_mems) == 2, f"Maria: esperado 2, obtuvo {len(maria_mems)}"
    juan_contents = " ".join(m["content"] for m in juan_mems)
    maria_contents = " ".join(m["content"] for m in maria_mems)
    assert "Maria" not in juan_contents, "FUGA: contenido de Maria visible en Juan"
    assert "Juan" not in maria_contents, "FUGA: contenido de Juan visible en Maria"
    print(f"  ✓ Juan ve {len(juan_mems)} memorias, todas suyas")
    print(f"  ✓ Maria ve {len(maria_mems)} memorias, todas suyas")
    print(f"  ✓ Sin contaminación cruzada\n")

    # ── Test 3: get_memory_context (lo que se inyecta al prompt) ──
    print("Test 3: get_memory_context para system_prompt")
    juan_ctx = await get_memory_context(AGENT, user_id=JUAN)
    maria_ctx = await get_memory_context(AGENT, user_id=MARIA)
    assert "Juan" in juan_ctx, "Contexto de Juan no contiene su memoria"
    assert "Aries 15" in juan_ctx, "Contexto de Juan no contiene su Sol"
    assert "Maria" not in juan_ctx, "FUGA: contexto de Juan contiene texto de Maria"
    assert "Libra" not in juan_ctx, "FUGA: contexto de Juan contiene Sol de Maria"
    assert "Maria" in maria_ctx, "Contexto de Maria no contiene su memoria"
    assert "Juan" not in maria_ctx, "FUGA: contexto de Maria contiene texto de Juan"
    print("  ✓ Prompt de Urania para Juan SOLO contiene info de Juan")
    print("  ✓ Prompt de Urania para Maria SOLO contiene info de Maria\n")

    # ── Test 4: clear_memories(juan) no borra las de Maria ──
    print("Test 4: clear_memories aislado")
    await clear_memories(AGENT, user_id=JUAN)
    juan_after = await get_memories(AGENT, user_id=JUAN, limit=10)
    maria_after = await get_memories(AGENT, user_id=MARIA, limit=10)
    assert len(juan_after) == 0, f"Juan no quedó vacío: {len(juan_after)}"
    assert len(maria_after) == 2, f"Maria fue afectada: ahora tiene {len(maria_after)}"
    print(f"  ✓ Tras clear de Juan: Juan={len(juan_after)}, Maria={len(maria_after)} (intactas)\n")

    # ── Test 5: search_memories_by_query particionado ──
    print("Test 5: search por keywords filtra por user")
    # Insertar de nuevo data de Juan para test de search
    await add_memory(AGENT, "Juan tiene Sol en Aries 15°", "perfil_natal", user_id=JUAN)
    from core.memory import search_memories_by_query
    res_juan = await search_memories_by_query("Sol Aries", limit=10, user_id=JUAN)
    res_maria = await search_memories_by_query("Sol Aries", limit=10, user_id=MARIA)
    # Maria también tiene "Sol" pero en Libra — no debe aparecer "Aries" en sus resultados
    juan_has_aries = any("Aries" in m["content"] for m in res_juan)
    maria_has_aries = any("Aries" in m["content"] for m in res_maria)
    assert juan_has_aries, "Search de Juan no encontró su Sol Aries"
    assert not maria_has_aries, "FUGA: search de Maria devolvió Sol Aries (de Juan)"
    print(f"  ✓ Juan encuentra Aries en su data, Maria NO ve Aries\n")

    # ── Cleanup ──
    await clear_memories(AGENT, user_id=JUAN)
    await clear_memories(AGENT, user_id=MARIA)
    print("Cleanup OK\n")

    # ── Verificación FINAL: contar memorias por partición ──
    print("Estado final colección 'memories':")
    pipeline = [
        {"$group": {"_id": "$user_id", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ]
    cursor = db["memories"].aggregate(pipeline)
    async for doc in cursor:
        uid = doc["_id"] or "(NULL)"
        n = doc["count"]
        print(f"  {uid}: {n}")

    print("\n═══ ✅ TODOS LOS TESTS PASS — AISLAMIENTO VERIFICADO ═══")
    return True


if __name__ == "__main__":
    ok = asyncio.run(main())
    sys.exit(0 if ok else 1)
