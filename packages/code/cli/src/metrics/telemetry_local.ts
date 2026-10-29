import { Effect, Schema, Context, Layer } from "effect"
import { Bus } from "@/bus"
import { Flag } from "@/flag/flag"
import { Client } from "@/storage/db"
import { ModelCall, ToolCall, AgentRequest } from "./event"
import { eq } from "drizzle-orm"
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export const metricsTable = sqliteTable("metrics", {
  id: text("id").primaryKey(),
  event_type: text("event_type"), // 'model_call' | 'tool_call' | 'agent_request'
  session_id: text("session_id"),
  timestamp: integer("timestamp"),
  payload: text("payload"), // JSON string
})

export const persistLocalMetrics = Effect.gen(function* () {
  if (!Flag.zavorth_ENABLE_ANALYSIS) return

  const bus = yield* Bus.Service

  yield* Effect.sync(() => {
    Client().run(`CREATE TABLE IF NOT EXISTS metrics (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      session_id TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      payload TEXT NOT NULL
    )`)
  })

  yield* Effect.all([
    bus.subscribeCallback(ModelCall, (e) => {
      const d = Math.floor(Date.now() / 1000)
      try {
        Client().insert(metricsTable).values({
          id: crypto.randomUUID(),
          event_type: "model_call",
          session_id: e.properties.sessionID,
          timestamp: d,
          payload: JSON.stringify({
            finish_reason: e.properties.finish_reason,
            ttft_ms: e.properties.ttft_ms,
            latency_ms: e.properties.latency_ms,
            cached_read_tokens: e.properties.cached_read_tokens,
            model_id: e.properties.model_id,
            provider: e.properties.provider,
            total_tokens_in: e.properties.total_tokens_in,
            total_tokens_out: e.properties.total_tokens_out,
          }),
        }).run()
      } catch (err) {
        console.warn("Telemetry: ModelCall insert failed", err)
      }
    }),
    bus.subscribeCallback(ToolCall, (e) => {
      const d = Math.floor(Date.now() / 1000)
      try {
        Client().insert(metricsTable).values({
          id: crypto.randomUUID(),
          event_type: "tool_call",
          session_id: e.properties.sessionID,
          timestamp: d,
          payload: JSON.stringify({
            tool_name: e.properties.tool_name,
            input_bytes: e.properties.input_bytes,
            output_bytes: e.properties.output_bytes,
            tool_call_id: e.properties.tool_call_id,
            tool_call_status: e.properties.tool_call_status,
          }),
        }).run()
      } catch (err) {
        console.warn("Telemetry: ToolCall insert failed", err)
      }
    }),
    bus.subscribeCallback(AgentRequest, (e) => {
      const d = Math.floor(Date.now() / 1000)
      try {
        Client().insert(metricsTable).values({
          id: crypto.randomUUID(),
          event_type: "agent_request",
          session_id: e.properties.sessionID,
          timestamp: d,
          payload: JSON.stringify({
            phase: e.properties.phase,
            task_type: e.properties.task_type,
            surface: e.properties.surface,
            total_tokens_in: e.properties.total_tokens_in,
            total_tokens_out: e.properties.total_tokens_out,
            files_changed: e.properties.files_changed,
            validation_status: e.properties.validation_status,
          }),
        }).run()
      } catch (err) {
        console.warn("Telemetry: AgentRequest insert failed", err)
      }
    }),
  ])
})
