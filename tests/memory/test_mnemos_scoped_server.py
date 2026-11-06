"""
Unit and integration tests for Mnemos scoped collections and hierarchical ladder recall (Fase 1.6).
Verifies:
- Partitioning of ChromaDB collections by canonical scope hash.
- Strict project isolation and zero vector leakage.
- Hierarchical ladder search (project -> personal profile).
- Tool definitions and parameter schemas.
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


class TestMnemosScopedServer(unittest.IsolatedAsyncioTestCase):

    def test_scope_hash_and_collection_naming(self):
        scope_proj = "project:developer/zavorth@anchor"
        scope_prof = "profile:developer@profile"

        hash_proj = server._scope_hash(scope_proj)
        hash_prof = server._scope_hash(scope_prof)

        self.assertEqual(len(hash_proj), 16)
        self.assertEqual(len(hash_prof), 16)
        self.assertNotEqual(hash_proj, hash_prof)

        name_proj = server._scope_collection_name(scope_proj)
        name_prof = server._scope_collection_name(scope_prof)

        self.assertTrue(name_proj.startswith("mnemos_"))
        self.assertTrue(name_prof.startswith("mnemos_"))
        self.assertEqual(len(name_proj), 23)
        self.assertNotEqual(name_proj, name_prof)

        # Default scope fallback
        name_default = server._scope_collection_name(None)
        self.assertTrue(name_default.startswith("mnemos_"))

    def test_canonical_scope_id(self):
        self.assertEqual(server._canonical_scope_id(None), "profile:default@profile")
        self.assertEqual(server._canonical_scope_id(""), "profile:default@profile")
        self.assertEqual(server._canonical_scope_id("  project:dev/app@anchor  "), "project:dev/app@anchor")

    async def test_tool_definitions_include_scope_parameters(self):
        tools = await server.list_tools()
        tools_by_name = {t.name: t for t in tools}

        self.assertIn("search_memory", tools_by_name)
        search_props = tools_by_name["search_memory"].inputSchema["properties"]
        self.assertIn("scope_id", search_props)
        self.assertIn("ladder_scopes", search_props)

        self.assertIn("index_file", tools_by_name)
        index_props = tools_by_name["index_file"].inputSchema["properties"]
        self.assertIn("scope_id", index_props)

        self.assertIn("vault_status", tools_by_name)
        status_props = tools_by_name["vault_status"].inputSchema["properties"]
        self.assertIn("scope_id", status_props)

        self.assertIn("delete_memory", tools_by_name)
        delete_props = tools_by_name["delete_memory"].inputSchema["properties"]
        self.assertIn("scope_id", delete_props)

    async def test_hierarchical_ladder_recall_logic(self):
        project_scope = "project:developer/app@anchor"
        profile_scope = "profile:developer@profile"

        mock_project_coll = MagicMock()
        mock_project_coll.count.return_value = 1
        mock_project_coll.query.return_value = {
            "documents": [["Architecture diagram of project app"]],
            "metadatas": [[{"source": "arch.md", "source_path": "/app/arch.md", "chunk_index": 0, "scope_id": project_scope}]],
            "distances": [[0.1]],  # relevance = 0.9
        }

        mock_profile_coll = MagicMock()
        mock_profile_coll.count.return_value = 1
        mock_profile_coll.query.return_value = {
            "documents": [["User prefers python and typescript"]],
            "metadatas": [[{"source": "profile.md", "source_path": "/home/profile.md", "chunk_index": 0, "scope_id": profile_scope}]],
            "distances": [[0.2]],  # relevance = 0.8
        }

        def fake_get_collection(scope_id=None):
            if scope_id == project_scope:
                return mock_project_coll
            if scope_id == profile_scope:
                return mock_profile_coll
            return MagicMock(count=MagicMock(return_value=0))

        with patch.object(server, "_get_collection", side_effect=fake_get_collection):
            results = await server._handle_search_memory({
                "query": "architecture preferences",
                "limit": 5,
                "ladder_scopes": [project_scope, profile_scope],
            })

            self.assertEqual(len(results), 1)
            payload = json.loads(results[0].text)

            self.assertIn("hits", payload)
            hits = payload["hits"]
            self.assertEqual(len(hits), 2)

            # Hit 0: primary project scope
            self.assertEqual(hits[0]["scope_id"], project_scope)
            self.assertEqual(hits[0]["scope_level"], "anchor")
            self.assertEqual(hits[0]["source"], "arch.md")

            # Hit 1: fallback personal scope
            self.assertEqual(hits[1]["scope_id"], profile_scope)
            self.assertEqual(hits[1]["scope_level"], "profile")
            self.assertEqual(hits[1]["source"], "profile.md")

            self.assertEqual(payload["ladder_scopes_consulted"], [project_scope, profile_scope])

    async def test_cross_project_isolation_in_server(self):
        project_a = "project:developer/projectA@anchor"
        project_b = "project:developer/projectB@anchor"

        # Mock collection for project A
        mock_coll_a = MagicMock()
        mock_coll_a.count.return_value = 1
        mock_coll_a.query.return_value = {
            "documents": [["Secret formula for Project A"]],
            "metadatas": [[{"source": "secret.txt", "scope_id": project_a}]],
            "distances": [[0.05]],
        }

        # Mock collection for project B (empty)
        mock_coll_b = MagicMock()
        mock_coll_b.count.return_value = 0

        def fake_get_coll(scope_id=None):
            if scope_id == project_a:
                return mock_coll_a
            if scope_id == project_b:
                return mock_coll_b
            return MagicMock(count=MagicMock(return_value=0))

        with patch.object(server, "_get_collection", side_effect=fake_get_coll):
            # Query within Project B
            results = await server._handle_search_memory({
                "query": "secret formula",
                "scope_id": project_b,
            })
            payload = json.loads(results[0].text)

            # Invariant: Project B query must NOT see Project A's document
            self.assertEqual(len(payload["hits"]), 0)
            self.assertEqual(payload["ladder_scopes_consulted"], [project_b])


if __name__ == "__main__":
    unittest.main()
