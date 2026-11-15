from __future__ import annotations

from typing import Any, Callable, Optional

from zavorth.acp import ZavorthAcpClient
from zavorth.mcp_server import LocalMcpServer


class ZavorthAgent:
    """Thin autonomous agent interface in Python.

    Orchestrates local Python functions (via LocalMcpServer) with Zavorth Core's
    central governance, memory, and LLM reasoning plane (via ZavorthAcpClient).
    """

    def __init__(
        self,
        endpoint_url: str,
        *,
        token: Optional[str] = None,
        agent_name: str = "python-data-agent",
        timeout: float = 30.0,
    ) -> None:
        self.agent_name = agent_name
        self.acp_client = ZavorthAcpClient(endpoint_url, token=token, timeout=timeout, client_name=agent_name)
        self.mcp_server = LocalMcpServer(name=f"{agent_name}-mcp")
        self._session_id: Optional[str] = None

    def tool(
        self,
        name: Optional[str] = None,
        description: Optional[str] = None,
        input_schema: Optional[dict[str, Any]] = None,
    ) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        """Decorator to register a local Python function as a tool."""
        return self.mcp_server.tool(name=name, description=description, input_schema=input_schema)

    def run(self, prompt: str, *, context: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        """Execute a prompt through Zavorth Core.

        Initializes handshake if not already done, registers declared local tools,
        and delegates execution to Zavorth Core.
        """
        if not self._session_id:
            self.acp_client.initialize()
            declared_tools = self.mcp_server.list_tools()
            self._session_id = self.acp_client.create_session(
                agent_name=self.agent_name,
                declared_tools=declared_tools,
            )

        return self.acp_client.prompt(prompt, session_id=self._session_id, context=context)

    def close(self) -> None:
        """Close active session and release resources."""
        if self._session_id:
            self.acp_client.close_session(self._session_id)
            self._session_id = None
