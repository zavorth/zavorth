from __future__ import annotations

import inspect
import json
import traceback
from typing import Any, Callable, Optional


def _python_type_to_json_type(py_type: Any) -> str:
    if py_type in (int,):
        return "integer"
    if py_type in (float,):
        return "number"
    if py_type in (bool,):
        return "boolean"
    if py_type in (list,):
        return "array"
    if py_type in (dict,):
        return "object"
    return "string"


class LocalMcpServer:
    """Embedded Model Context Protocol (MCP) server.

    Allows Python scripts to expose native functions (e.g. Pandas, NumPy,
    local filesystem, machine learning models) directly to Zavorth Core
    over standard MCP JSON-RPC 2.0.
    """

    def __init__(
        self,
        name: str = "python-local-mcp",
        version: str = "1.0.0",
        description: str = "Embedded Python MCP Tools Server",
    ) -> None:
        self.name = name
        self.version = version
        self.description = description
        self._tools: dict[str, dict[str, Any]] = {}
        self._handlers: dict[str, Callable[..., Any]] = {}

    def tool(
        self,
        name: Optional[str] = None,
        description: Optional[str] = None,
        input_schema: Optional[dict[str, Any]] = None,
    ) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        """Decorator to register a Python function as an MCP tool."""

        def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
            tool_name = name or func.__name__
            tool_desc = description or inspect.getdoc(func) or f"Python tool: {tool_name}"
            schema = input_schema or self._generate_schema(func)

            self._tools[tool_name] = {
                "name": tool_name,
                "description": tool_desc,
                "inputSchema": schema,
            }
            self._handlers[tool_name] = func
            return func

        return decorator

    def register_tool(
        self,
        func: Callable[..., Any],
        name: Optional[str] = None,
        description: Optional[str] = None,
        input_schema: Optional[dict[str, Any]] = None,
    ) -> None:
        """Register a function programmatically without decorator syntax."""
        self.tool(name=name, description=description, input_schema=input_schema)(func)

    def list_tools(self) -> list[dict[str, Any]]:
        """Return the list of declared tools in MCP format."""
        return list(self._tools.values())

    def call_tool(self, name: str, arguments: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        """Execute a declared tool and format the response per MCP spec."""
        handler = self._handlers.get(name)
        if not handler:
            return {
                "content": [{"type": "text", "text": f"Error: Tool '{name}' not found."}],
                "isError": True,
            }

        args = arguments or {}
        try:
            result = handler(**args)
            if isinstance(result, (dict, list)):
                out_text = json.dumps(result, ensure_ascii=False)
            else:
                out_text = str(result)

            return {
                "content": [{"type": "text", "text": out_text}],
                "isError": False,
            }
        except Exception as err:
            tb = traceback.format_exc()
            return {
                "content": [{"type": "text", "text": f"Execution error in '{name}': {err}\n{tb}"}],
                "isError": True,
            }

    def handle_jsonrpc(self, raw_message: str) -> str:
        """Process an incoming JSON-RPC 2.0 message and return response JSON string."""
        try:
            req = json.loads(raw_message)
        except json.JSONDecodeError:
            return json.dumps({
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32700, "message": "Parse error"},
            })

        req_id = req.get("id")
        method = req.get("method")
        params = req.get("params") or {}

        if method == "initialize":
            res = {
                "protocolVersion": "2024-11-05",
                "serverInfo": {"name": self.name, "version": self.version},
                "capabilities": {"tools": {}, "resources": {}, "prompts": {}},
            }
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": res})

        if method == "tools/list":
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": {"tools": self.list_tools()}})

        if method == "tools/call":
            tool_name = str(params.get("name", ""))
            tool_args = params.get("arguments") or {}
            result = self.call_tool(tool_name, tool_args)
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": result})

        if method == "resources/list":
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": {"resources": []}})

        if method == "prompts/list":
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": {"prompts": []}})

        if method == "ping":
            return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": {}})

        return json.dumps({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Method '{method}' not found"},
        })

    def _generate_schema(self, func: Callable[..., Any]) -> dict[str, Any]:
        """Automatically generate JSON Schema from Python function signature."""
        sig = inspect.signature(func)
        properties: dict[str, Any] = {}
        required: list[str] = []

        for p_name, param in sig.parameters.items():
            if p_name in ("self", "cls"):
                continue
            py_type = param.annotation if param.annotation != inspect.Parameter.empty else str
            properties[p_name] = {
                "type": _python_type_to_json_type(py_type),
                "description": f"Argument: {p_name}",
            }
            if param.default == inspect.Parameter.empty:
                required.append(p_name)

        return {
            "type": "object",
            "properties": properties,
            "required": required,
        }
