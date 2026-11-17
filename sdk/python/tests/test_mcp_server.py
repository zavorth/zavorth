from __future__ import annotations

import json

from zavorth.mcp_server import LocalMcpServer


class TestLocalMcpServer:
    def test_tool_registration_and_list(self):
        server = LocalMcpServer(name="test-server", version="1.0.0")

        @server.tool(name="add_numbers", description="Add two integers")
        def add(a: int, b: int) -> int:
            return a + b

        tools = server.list_tools()
        assert len(tools) == 1
        assert tools[0]["name"] == "add_numbers"
        assert tools[0]["description"] == "Add two integers"
        assert "a" in tools[0]["inputSchema"]["properties"]
        assert "b" in tools[0]["inputSchema"]["properties"]

    def test_call_tool_success(self):
        server = LocalMcpServer()

        @server.tool(name="multiply")
        def multiply(x: float, y: float) -> float:
            return x * y

        res = server.call_tool("multiply", {"x": 3.5, "y": 2.0})
        assert res["isError"] is False
        assert len(res["content"]) == 1
        assert res["content"][0]["type"] == "text"
        assert float(res["content"][0]["text"]) == 7.0

    def test_call_tool_error_handling(self):
        server = LocalMcpServer()

        @server.tool(name="divide")
        def divide(a: int, b: int) -> float:
            return a / b

        res = server.call_tool("divide", {"a": 10, "b": 0})
        assert res["isError"] is True
        assert "ZeroDivisionError" in res["content"][0]["text"]

    def test_call_nonexistent_tool(self):
        server = LocalMcpServer()
        res = server.call_tool("unknown_tool")
        assert res["isError"] is True
        assert "not found" in res["content"][0]["text"]

    def test_handle_jsonrpc_initialize(self):
        server = LocalMcpServer(name="math-tools", version="2.0.0")
        msg = json.dumps({"jsonrpc": "2.0", "id": 42, "method": "initialize", "params": {}})
        raw_resp = server.handle_jsonrpc(msg)
        resp = json.loads(raw_resp)

        assert resp["jsonrpc"] == "2.0"
        assert resp["id"] == 42
        assert resp["result"]["serverInfo"]["name"] == "math-tools"
        assert "tools" in resp["result"]["capabilities"]

    def test_handle_jsonrpc_tools_call(self):
        server = LocalMcpServer()

        @server.tool(name="greet")
        def greet(name: str) -> str:
            return f"Hello, {name}!"

        msg = json.dumps({
            "jsonrpc": "2.0",
            "id": 101,
            "method": "tools/call",
            "params": {"name": "greet", "arguments": {"name": "Zavorth"}},
        })
        raw_resp = server.handle_jsonrpc(msg)
        resp = json.loads(raw_resp)

        assert resp["id"] == 101
        assert resp["result"]["isError"] is False
        assert resp["result"]["content"][0]["text"] == "Hello, Zavorth!"

    def test_handle_jsonrpc_unknown_method(self):
        server = LocalMcpServer()
        msg = json.dumps({"jsonrpc": "2.0", "id": 999, "method": "nonexistent/method"})
        raw_resp = server.handle_jsonrpc(msg)
        resp = json.loads(raw_resp)

        assert resp["error"]["code"] == -32601
        assert "not found" in resp["error"]["message"]
