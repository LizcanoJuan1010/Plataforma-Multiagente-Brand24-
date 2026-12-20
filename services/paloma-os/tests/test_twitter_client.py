"""Pruebas sin red ni credenciales reales para las lecturas de X."""
import os
import runpy
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx


class TwitterClientTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        root = Path(__file__).resolve().parents[1]
        config = SimpleNamespace(TWITTER_API_IO_KEY="legacy")
        with patch.dict(sys.modules, config=config), patch.object(sys, "path", [str(root), *sys.path]):
            self.client_class = runpy.run_path(str(root / "clients/twitter_client.py"))["TwitterAPIClient"]
        self.requests = []
        self.response = httpx.Response(200, json={"tweets": []})

        def respond(request):
            self.requests.append(request)
            return self.response

        client = httpx.AsyncClient
        self.enterContext(patch.object(
            httpx, "AsyncClient",
            side_effect=lambda **kwargs: client(transport=httpx.MockTransport(respond), **kwargs),
        ))

    def client(self, origin="https://read.example/", key="separate"):
        with patch.dict(os.environ, X_READ_ORIGIN=origin, X_READ_KEY=key):
            obj = self.client_class()
        self.addAsyncCleanup(obj.close)
        return obj

    async def test_search_ignores_stale_cursor(self):
        self.response = httpx.Response(200, json={
            "tweets": [{"id": "1"}, {"id": "2"}], "has_next_page": False, "next_cursor": "stale",
        })
        result = await self.client().search_tweets("café lang:es", max_results=1)
        self.assertEqual(result, {"tweets": [{"id": "1"}], "has_next": False})
        request, = self.requests
        self.assertEqual(request.url.host, "read.example")
        self.assertEqual(request.url.path, "/twitter/tweet/advanced_search")
        self.assertTrue(request.url.params["query"].startswith("café lang:es since:"))
        self.assertEqual(request.headers["X-API-Key"], "separate")

    async def test_nested_timeline(self):
        self.response = httpx.Response(200, json={"data": {"tweets": [{"id": "7"}, {"id": "8"}]}})
        result = await self.client().get_user_tweets("alice", max_results=1)
        self.assertEqual(result["tweets"], [{"id": "7"}])
        request, = self.requests
        self.assertEqual(str(request.url), "https://read.example/twitter/user/last_tweets?userName=alice")
        self.assertEqual(request.headers["X-API-Key"], "separate")

    async def test_incomplete_or_unsafe_pair(self):
        for origin, key in [("", "new"), ("https://read.example", ""), ("http://read.example", "new"),
                            ("https://user@read.example", "new"), ("https://read.example/path", "new")]:
            with self.subTest(origin=origin):
                client = self.client(origin, key)
                self.assertFalse(client.is_configured)
                with self.assertRaises(ValueError):
                    await client.search_tweets("café")
        self.assertEqual(self.requests, [])

    async def test_legacy_timeline(self):
        payload = {"tweets": [{"id": "7"}], "user": {"id": "2"}}
        self.response = httpx.Response(200, json=payload)
        self.assertEqual(await self.client("", "").get_user_tweets("alice"), payload)
        request, = self.requests
        self.assertEqual(request.url.host, "api.twitterapi.io")
        self.assertEqual(request.headers["X-API-Key"], "legacy")

    async def test_no_redirect_or_retry(self):
        self.response = httpx.Response(302, headers={"location": "https://other.example"})
        with self.assertRaises(httpx.HTTPStatusError):
            await self.client().search_tweets("café")
        self.assertEqual(len(self.requests), 1)

    async def test_unmapped_method_never_sends_new_key(self):
        with self.assertRaises(ValueError):
            await self.client().get_trending()
        self.assertEqual(self.requests, [])


if __name__ == "__main__":
    unittest.main()
