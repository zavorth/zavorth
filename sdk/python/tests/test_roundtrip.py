from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

from zavorth.agent import ZavorthAgent


def _mock_http_response(body_dict: dict) -> MagicMock:
    resp = MagicMock()
    resp.read.return_value = json.dumps(body_dict).encode("utf-8")
    resp.__enter__ = MagicMock(return_value=resp)
    resp.__exit__ = MagicMock(return_value=False)
    return resp


class TestPythonSdkRoundtrip:
    def test_thin_agent_roundtrip_with_local_python_tool(self):
        agent = ZavorthAgent(
            "http://127.0.0.1:33333/api/v1/acp",
            agent_name="data-analyst",
        )

        @agent.tool(name="compute_metrics", description="Compute sum and mean of numerical list")
        def compute_metrics(values: list[float]) -> dict[str, float]:
            return {
                "sum": sum(values),
                "mean": sum(values) / len(values) if values else 0.0,
            }

        # Step 1: Verify declared tools are listed in MCP format
        declared = agent.mcp_server.list_tools()
        assert len(declared) == 1
        assert declared[0]["name"] == "compute_metrics"

        # Step 2: Execute mock roundtrip (initialize -> create session -> prompt)
        call_count = 0

        def mock_urlopen_handler(req, timeout=30.0):  # noqa: ANN001
            nonlocal call_count
            call_count += 1
            body = json.loads(req.data.decode("utf-8"))
            method = body.get("method")

            if method == "initialize":
                return _mock_http_response({
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {"protocolVersion": 1, "serverInfo": {"name": "zavorth-core"}},
                })

            if method == "session/create":
                assert body["params"]["agent"]["name"] == "data-analyst"
                assert len(body["params"]["declaredTools"]) == 1
                return _mock_http_response({
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {"sessionId": "acp-session-xyz-987"},
                })

            if method == "session/prompt":
                # Zavorth Core invokes the local tool over MCP in its agent loop
                tool_res = agent.mcp_server.call_tool("compute_metrics", {"values": [10.0, 20.0, 30.0]})
                assert tool_res["isError"] is False
                parsed_tool_data = json.loads(tool_res["content"][0]["text"])
                assert parsed_tool_data["sum"] == 60.0
                assert parsed_tool_data["mean"] == 20.0

                return _mock_http_response({
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {
                        "sessionId": body["params"]["sessionId"],
                        "summary": "Sum is 60.0 and mean is 20.0.",
                        "metrics": parsed_tool_data,
                    },
                })

            raise ValueError(f"Unexpected method: {method}")

        with patch("zavorth.acp.urlopen", side_effect=mock_urlopen_handler):
            result = agent.run("Analyze the dataset: [10, 20, 30]")

            assert result["summary"] == "Sum is 60.0 and mean is 20.0."
            assert result["metrics"]["sum"] == 60.0
            assert result["metrics"]["mean"] == 20.0

        agent.close()
