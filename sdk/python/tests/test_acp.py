from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from zavorth.acp import ZavorthAcpClient, ZavorthAcpError


def _mock_http_response(body_dict: dict) -> MagicMock:
    resp = MagicMock()
    resp.read.return_value = json.dumps(body_dict).encode("utf-8")
    resp.__enter__ = MagicMock(return_value=resp)
    resp.__exit__ = MagicMock(return_value=False)
    return resp


class TestZavorthAcpClient:
    def test_initialize_handshake(self):
        client = ZavorthAcpClient("http://127.0.0.1:33333/api/v1/acp")

        mock_resp = _mock_http_response({
            "jsonrpc": "2.0",
            "id": 1,
            "result": {
                "protocolVersion": 1,
                "serverInfo": {"name": "zavorth-core", "version": "2.0.0"},
                "capabilities": {"sessions": True},
            },
        })

        with patch("zavorth.acp.urlopen", return_value=mock_resp) as mock_url:
            res = client.initialize()
            assert res["protocolVersion"] == 1
            assert res["serverInfo"]["name"] == "zavorth-core"

            called_req = mock_url.call_args[0][0]
            assert called_req.get_header("Content-type") == "application/json"
            assert called_req.get_header("X-zavorth-protocol") == "acp/1.0"

    def test_create_session(self):
        client = ZavorthAcpClient("http://127.0.0.1:33333/api/v1/acp")

        mock_resp = _mock_http_response({
            "jsonrpc": "2.0",
            "id": 1,
            "result": {"sessionId": "sess-uuid-1234"},
        })

        with patch("zavorth.acp.urlopen", return_value=mock_resp):
            session_id = client.create_session(agent_name="my-data-agent")
            assert session_id == "sess-uuid-1234"

    def test_prompt_delegation(self):
        client = ZavorthAcpClient("http://127.0.0.1:33333/api/v1/acp")
        client._active_session_id = "sess-uuid-1234"

        mock_resp = _mock_http_response({
            "jsonrpc": "2.0",
            "id": 1,
            "result": {
                "response": "Data processed successfully.",
                "toolsInvoked": ["calculate_stats"],
            },
        })

        with patch("zavorth.acp.urlopen", return_value=mock_resp):
            res = client.prompt("Process the monthly records")
            assert res["response"] == "Data processed successfully."
            assert "calculate_stats" in res["toolsInvoked"]

    def test_acp_rpc_error_handling(self):
        client = ZavorthAcpClient("http://127.0.0.1:33333/api/v1/acp")

        mock_resp = _mock_http_response({
            "jsonrpc": "2.0",
            "id": 1,
            "error": {"code": -32602, "message": "Invalid session parameters"},
        })

        with patch("zavorth.acp.urlopen", return_value=mock_resp):
            with pytest.raises(ZavorthAcpError) as exc_info:
                client.initialize()
            assert "Invalid session parameters" in str(exc_info.value)
            assert exc_info.value.code == -32602
