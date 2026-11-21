import assert from "node:assert/strict"
import { test } from "node:test"
import { upgradeWebSocket } from "@hono/node-server"
import { Hono } from "hono"
import { adapter } from "../../src/server/adapter.node.ts"

async function withTimeout<T>(promise: Promise<T>, timeoutMs = 3_000): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("Adapter operation timed out")), timeoutMs)
      }),
    ])
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

async function openSocket(port: number): Promise<WebSocket> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  try {
    await withTimeout(new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve()
      socket.onerror = () => reject(new Error("WebSocket connection failed"))
    }))
    return socket
  } catch (error) {
    socket.close()
    throw error
  }
}

async function echo(socket: WebSocket): Promise<string> {
  const reply = withTimeout(new Promise<string>((resolve) => {
    socket.onmessage = (event) => resolve(String(event.data))
  }))
  socket.send("ping")
  return reply
}

function createApp(): Hono {
  const app = new Hono()
  app.get("/ws", upgradeWebSocket(() => ({
    onMessage(event, socket) {
      if (event.data === "ping") socket.send("pong")
    },
  })))
  return app
}

test("Node adapter echoes, closes active WebSockets, and restarts", async () => {
  const first = await withTimeout(adapter.create(createApp()).listen({ port: 0, hostname: "127.0.0.1" }))
  let socket: WebSocket | undefined
  try {
    const activeSocket = await openSocket(first.port)
    socket = activeSocket
    assert.equal(await echo(activeSocket), "pong")
    const clientClosed = withTimeout(new Promise<void>((resolve) => {
      activeSocket.onclose = () => resolve()
    }))
    await withTimeout(first.stop(true))
    await clientClosed
    assert.equal(activeSocket.readyState, WebSocket.CLOSED)
  } finally {
    socket?.close()
    await withTimeout(first.stop(true))
  }

  const second = await withTimeout(adapter.create(createApp()).listen({ port: 0, hostname: "127.0.0.1" }))
  let restartedSocket: WebSocket | undefined
  try {
    restartedSocket = await openSocket(second.port)
    assert.equal(await echo(restartedSocket), "pong")
  } finally {
    restartedSocket?.close()
    await withTimeout(second.stop(true))
  }
})
