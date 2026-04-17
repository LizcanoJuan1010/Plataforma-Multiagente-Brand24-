"""Test E2E de las tools del agente — verifica que usan Mongo, no JSON muerto."""
import asyncio, threading

def run_test():
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    async def main():
        from db import connect_db
        from core.tools import call_tool
        from core.rag_tools import rag_search_social, rag_get_dashboard_summary

        await connect_db()

        print("=" * 70)
        print("TEST 1: social_get_stats (días=14, candidate=paloma_valencia)")
        print("=" * 70)
        r = await call_tool("social_get_stats", {"days": 14, "candidate": "paloma_valencia"})
        print(r[:500])
        print()

        print("=" * 70)
        print("TEST 2: social_get_candidates_comparison (días=14)")
        print("=" * 70)
        r = await call_tool("social_get_candidates_comparison", {"days": 14})
        print(r)
        print()

        print("=" * 70)
        print("TEST 3: alerts_get_stats (días=30)")
        print("=" * 70)
        r = await call_tool("alerts_get_stats", {"days": 30})
        print(r[:800])
        print()

        print("=" * 70)
        print("TEST 4: rag_search_social (query='paloma', días=7, limit=5)")
        print("=" * 70)
        r = await rag_search_social(query="paloma", days=7, limit=5)
        print(r[:800])
        print()

        print("=" * 70)
        print("TEST 5: rag_get_dashboard_summary")
        print("=" * 70)
        r = await rag_get_dashboard_summary()
        print(r)

    loop.run_until_complete(main())
    loop.close()


t = threading.Thread(target=run_test)
t.start()
t.join()
