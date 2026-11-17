from __future__ import annotations

import json
from typing import Any, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


class ZavorthAcpError(RuntimeError):
    """Raised when an ACP protocol error occurs."""

    def __init__(self, message: str, *, code: Optional[int] = None, details: Any = None) -> None:
        super().__init__(message)
        self.code = code
        self.details = details


class ZavorthAcpClient:
    """Thin Agent Client Protocol (ACP) client.

    Delegates autonomous multi-step reasoning, memory, and governance
    to the central Zavorth Core runtime via standard ACP JSON-RPC.
    """

    def __init__(
        self,
        endpoint_url: str,
        *,
        token: Optional[str] = None,
        timeout: float = 30.0,
        client_name: str = "zavorth-python-sdk",
        client_version: str = "1.0.0",
    ) -> None:
        self.endpoint_url = endpoint_url.rstrip("/")
        self.token = token.strip() if token else None
        self.timeout = float(timeout)
        self.client_name = client_name
        self.client_version = client_version
        self._request_id = 0
        self._active_session_id: Optional[str] = None

    def initialize(self) -> dict[str, Any]:
        """Perform the ACP handshake with Zavorth Core."""
        payload = {
            "protocolVersion": 1,
            "clientInfo": {
                "name": self.client_name,
                "version": self.client_version,
            },
            "capabilities": {
                "tools": True,
                "fs": True,
                "streaming": False,
            },
        }
        response = self._rpc_call("initialize", payload)
        return response

    def create_session(
        self,
        *,
        agent_name: str = "python-thin-agent",
        declared_tools: Optional[list[dict[str, Any]]] = None,
    ) -> str:
        """Create a new governed execution session in Zavorth Core."""
        payload = {
            "agent": {
                "name": agent_name,
                "version": self.client_version,
            },
            "declaredTools": declared_tools or [],
        }
        result = self._rpc_call("session/create", payload)
        session_id = result.get("sessionId") or result.get("id")
        if not session_id:
            raise ZavorthAcpError("Zavorth Core did not return a valid sessionId in session/create")
        self._active_session_id = str(session_id)
        return self._active_session_id

    def prompt(
        self,
        prompt_text: str,
        *,
        session_id: Optional[str] = None,
        context: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Send a prompt to the active ACP session in Zavorth Core.

        Zavorth Core plans the multi-step execution, evaluates trust policies,
        and invokes tools (including local MCP tools).
        """
        target_session = session_id or self._active_session_id
        if not target_session:
            target_session = self.create_session()

        payload = {
            "sessionId": target_session,
            "prompt": prompt_text,
            "context": context or {},
        }
        return self._rpc_call("session/prompt", payload)

    def close_session(self, session_id: Optional[str] = None) -> bool:
        """Close an active ACP session in Zavorth Core."""
        target_session = session_id or self._active_session_id
        if not target_session:
            return True

        try:
            self._rpc_call("session/close", {"sessionId": target_session})
        except Exception:
            pass

        if self._active_session_id == target_session:
            self._active_session_id = None
        return True

    def _rpc_call(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        """Execute a standard JSON-RPC 2.0 call over HTTP POST."""
        self._request_id += 1
        req_body = {
            "jsonrpc": "2.0",
            "id": self._request_id,
            "method": method,
            "params": params,
        }

        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-Zavorth-Protocol": "acp/1.0",
        }
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"

        raw_data = json.dumps(req_body).encode("utf-8")
        req = Request(self.endpoint_url, data=raw_data, headers=headers, method="POST")

        try:
            with urlopen(req, timeout=self.timeout) as resp:
                resp_bytes = resp.read()
                resp_json = json.loads(resp_bytes.decode("utf-8"))
        except HTTPError as err:
            err_body = err.read().decode("utf-8") if err.fp else ""
            raise ZavorthAcpError(
                f"HTTP {err.code} from Zavorth Core: {err_body or err.reason}",
                code=err.code,
                details=err_body,
            ) from err
        except URLError as err:
            raise ZavorthAcpError(f"Connection to Zavorth Core failed: {err.reason}") from err

        if "error" in resp_json:
            error_data = resp_json["error"]
            msg = error_data.get("message", "Unknown ACP RPC error")
            code = error_data.get("code")
            raise ZavorthAcpError(msg, code=code, details=error_data)

        result = resp_json.get("result", {})
        if not isinstance(result, dict):
            return {"data": result}
        return result
