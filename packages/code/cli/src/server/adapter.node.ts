import { createAdaptorServer, type ServerType, upgradeWebSocket } from "@hono/node-server"
import type { Hono } from "hono"
import { WebSocketServer } from "ws"
import type { Adapter } from "./adapter"

export const adapter: Adapter = {
  create(app: Hono) {
    const webSocketServer = new WebSocketServer({ noServer: true })
    return {
      upgradeWebSocket,
      async listen(opts) {
        const start = (port: number) =>
          new Promise<ServerType>((resolve, reject) => {
            const server = createAdaptorServer({
              fetch: app.fetch,
              websocket: { server: webSocketServer },
            })
            const fail = (err: Error) => {
              cleanup()
              reject(err)
            }
            const ready = () => {
              cleanup()
              resolve(server)
            }
            const cleanup = () => {
              server.off("error", fail)
              server.off("listening", ready)
            }
            server.once("error", fail)
            server.once("listening", ready)
            server.listen(port, opts.hostname)
          })

        const server = opts.port === 0 ? await start(4096).catch(() => start(0)) : await start(opts.port)
        const addr = server.address()
        if (!addr || typeof addr === "string") {
          throw new Error(`Failed to resolve server address for port ${opts.port}`)
        }

        let closing: Promise<void> | undefined
        return {
          port: addr.port,
          stop(close?: boolean) {
            closing ??= (async () => {
              if (close) {
                for (const client of webSocketServer.clients) client.terminate()
              }

              const serverClosed = new Promise<void>((resolve, reject) => {
                server.close((err) => {
                  if (err) {
                    reject(err)
                    return
                  }
                  resolve()
                })
              })
              const webSocketServerClosed = new Promise<void>((resolve, reject) => {
                webSocketServer.close((err) => {
                  if (err) {
                    reject(err)
                    return
                  }
                  resolve()
                })
              })

              if (close) {
                if ("closeAllConnections" in server && typeof server.closeAllConnections === "function") {
                  server.closeAllConnections()
                }
                if ("closeIdleConnections" in server && typeof server.closeIdleConnections === "function") {
                  server.closeIdleConnections()
                }
              }

              await Promise.all([serverClosed, webSocketServerClosed])
            })()
            return closing
          },
        }
      },
    }
  },
}
