"""
Tests of the Mnemos scoped server: one collection per scope, a read that
touches only the scopes of the ladder, and no document of another project.

The server is the vector face of the memory plane. The rules it proves are
the rules of the plane: a scope is always present, a collection belongs to
exactly one scope, and a read reaches the scopes it was given and nothing
else.

Run: python -m unittest tests/memory/test_mnemos_scoped_server.py
"""

import sys
import os
import json
import unittest
from unittest.mock import MagicMock, patch

# Mock mcp modules if not present in host environment
try:
    import mcp
except ImportError:
    mcp_mock = MagicMock()
    mcp_server_mock = MagicMock()
    mcp_stdio_mock = MagicMock()
    mcp_types_mock = MagicMock()

    class MockTool:
        def __init__(self, name, description, inputSchema):
            self.name = name
            self.description = description
            self.inputSchema = inputSchema

    class MockTextContent:
        def __init__(self, type, text):
            self.type = type
            self.text = text

    class MockServer:
        def __init__(self, name):
            self.name = name
            self._tools_handler = None
            self._call_tool_handler = None

        def list_tools(self):
            def decorator(fn):
                self._tools_handler = fn
                return fn
            return decorator

        def call_tool(self):
            def decorator(fn):
                self._call_tool_handler = fn
                return fn
            return decorator

    mcp_mock.server = mcp_server_mock
    mcp_server_mock.Server = MockServer
    mcp_stdio_mock.stdio_server = MagicMock()
    mcp_types_mock.Tool = MockTool
    mcp_types_mock.TextContent = MockTextContent

    sys.modules["mcp"] = mcp_mock
    sys.modules["mcp.server"] = mcp_server_mock
    sys.modules["mcp.server.stdio"] = mcp_stdio_mock
    sys.modules["mcp.types"] = mcp_types_mock

# Add apps/mnemos to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../apps/mnemos")))
import server


PROJECT_SCOPE = "project:developer/app@anchor"
PROFILE_SCOPE = "profile:developer@profile"
OTHER_PROJECT_SCOPE = "project:developer/other@anchor"


class TestMnemosScopedServer(unittest.IsolatedAsyncioTestCase):
    """The vector face of the memory plane keeps the rules of the plane."""

    def test_every_scope_owns_its_own_collection(self):
        project_name = server._scope_collection_name(PROJECT_SCOPE)
        profile_name = server._scope_collection_name(PROFILE_SCOPE)

        self.assertTrue(project_name.startswith(server.SCOPE_COLLECTION_PREFIX))
        self.assertTrue(profile_name.startswith(server.SCOPE_COLLECTION_PREFIX))
        self.assertNotEqual(project_name, profile_name)

        # The name of a collection is a function of the scope: the same scope
        # always lands in the same collection, and the scope itself is never
        # part of the name (the alphabet of Chroma is restricted).
        self.assertEqual(project_name, server._scope_collection_name(PROJECT_SCOPE))
        self.assertNotIn(PROJECT_SCOPE, project_name)

    def test_a_scope_is_never_optional(self):
        self.assertIsNone(server._require_scope_id(None))
        self.assertIsNone(server._require_scope_id(""))
        self.assertIsNone(server._require_scope_id("   "))
        self.assertEqual(server._require_scope_id(f"  {PROJECT_SCOPE}  "), PROJECT_SCOPE)

        self.assertEqual(server._require_scope_ids(None), [])
        self.assertEqual(server._require_scope_ids([]), [])
        self.assertEqual(server._require_scope_ids([PROJECT_SCOPE]), [PROJECT_SCOPE])

        # The ladder keeps its order and does not repeat a scope.
        self.assertEqual(
            server._require_scope_ids([PROJECT_SCOPE, PROFILE_SCOPE, PROJECT_SCOPE]),
            [PROJECT_SCOPE, PROFILE_SCOPE],
        )

    async def test_tool_definitions_carry_the_scope(self):
        tools = await server.list_tools()
        tools_by_name = {tool.name: tool for tool in tools}

        self.assertIn("search_memory", tools_by_name)
        self.assertIn("scope_ids", tools_by_name["search_memory"].inputSchema["properties"])

        self.assertIn("index_file", tools_by_name)
        self.assertIn("scope_id", tools_by_name["index_file"].inputSchema["properties"])

        self.assertIn("vault_status", tools_by_name)
        self.assertIn("scope_ids", tools_by_name["vault_status"].inputSchema["properties"])

        self.assertIn("delete_memory", tools_by_name)
        self.assertIn("scope_id", tools_by_name["delete_memory"].inputSchema["properties"])

    async def test_a_read_without_a_scope_reads_nothing(self):
        results = await server._handle_search_memory({"query": "architecture"})
        payload = json.loads(results[0].text)

        self.assertIn("error", payload)
        self.assertNotIn("hits", payload)

    async def test_the_read_walks_the_ladder_and_nothing_else(self):
        project_collection = MagicMock()
        project_collection.count.return_value = 1
        project_collection.query.return_value = {
            "documents": [["Architecture diagram of project app"]],
            "metadatas": [[{"source": "arch.md", "chunk_index": 0, "scope_id": PROJECT_SCOPE}]],
            "distances": [[0.1]],
        }

        profile_collection = MagicMock()
        profile_collection.count.return_value = 1
        profile_collection.query.return_value = {
            "documents": [["User prefers python and typescript"]],
            "metadatas": [[{"source": "profile.md", "chunk_index": 0, "scope_id": PROFILE_SCOPE}]],
            "distances": [[0.2]],
        }

        def fake_find_collection(scope_id):
            if scope_id == PROJECT_SCOPE:
                return project_collection
            if scope_id == PROFILE_SCOPE:
                return profile_collection
            return None

        with patch.object(server, "_find_collection", side_effect=fake_find_collection):
            results = await server._handle_search_memory({
                "query": "architecture preferences",
                "limit": 5,
                "scope_ids": [PROJECT_SCOPE, PROFILE_SCOPE],
            })

        payload = json.loads(results[0].text)
        hits = payload["hits"]

        self.assertEqual(len(hits), 2)
        self.assertEqual(hits[0]["scope_id"], PROJECT_SCOPE)
        self.assertEqual(hits[0]["source"], "arch.md")
        self.assertEqual(hits[1]["scope_id"], PROFILE_SCOPE)
        self.assertEqual(hits[1]["source"], "profile.md")
        self.assertEqual(payload["scopes"], [PROJECT_SCOPE, PROFILE_SCOPE])

    async def test_the_read_of_a_project_never_sees_another_project(self):
        other_collection = MagicMock()
        other_collection.count.return_value = 1
        other_collection.query.return_value = {
            "documents": [["The secret of the other project"]],
            "metadatas": [[{"source": "secret.txt", "scope_id": OTHER_PROJECT_SCOPE}]],
            "distances": [[0.05]],
        }

        def fake_find_collection(scope_id):
            if scope_id == OTHER_PROJECT_SCOPE:
                return other_collection
            return None

        with patch.object(server, "_find_collection", side_effect=fake_find_collection):
            results = await server._handle_search_memory({
                "query": "secret",
                "scope_ids": [PROJECT_SCOPE],
            })

        payload = json.loads(results[0].text)

        # The document of the other project is not in the answer, and the
        # other project was not even consulted.
        self.assertEqual(payload["hits"], [])
        self.assertEqual(payload["scopes"], [PROJECT_SCOPE])
        self.assertEqual(payload["total_documents"], 0)


if __name__ == "__main__":
    unittest.main()
