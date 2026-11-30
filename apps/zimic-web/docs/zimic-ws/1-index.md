---
title: Introduction | @zimic/ws
sidebar_label: Introduction
slug: /ws
---

# Introduction

`@zimic/ws` is a minimal and type-safe WebSocket client and server.

:::warning EXPERIMENTAL

`@zimic/ws` is experimental. Its API may change before becoming stable.

:::

A [WebSocket schema](/docs/ws/guides/schemas) declares the messages a connection can exchange. The client and the server use it to type every message sent and received, while following APIs you already know: [`WebSocketClient`](/docs/ws/api/websocket-client) mirrors the native [`WebSocket`](https://developer.mozilla.org/docs/Web/API/WebSocket), and [`WebSocketServer`](/docs/ws/api/websocket-server) mirrors the server of the [`ws`](https://github.com/websockets/ws) package.

## When to use

- Your application exchanges WebSocket messages and you want TypeScript to check them on both ends.
- You want a typed client that works in browsers and Node.js through the native WebSocket API.
- You want to mock WebSocket messages in development and tests with [`@zimic/interceptor`](/docs/interceptor/guides/ws/local-interceptors).

## Highlights

- :star: **WebSocket schemas**

  Declare the messages of your WebSocket connections in a [WebSocket schema](/docs/zimic-ws/guides/1-schemas.md) and use it to type your clients, servers, and messages. Share the schema between client and server to keep them in sync.

- :zap: **Typed clients**

  Open typed connections with [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx), a [`WebSocket`-like](https://developer.mozilla.org/docs/Web/API/WebSocket) client.

- :satellite: **Typed servers**

  Attach a typed [`WebSocketServer`](/docs/zimic-ws/api/3-websocket-server.mdx) to a Node.js HTTP server.

**Learn more**:

- [`@zimic/ws` - Getting started](/docs/zimic-ws/2-getting-started.mdx)
- [`@zimic/ws` - Guides](/docs/ws/guides)
- [`@zimic/ws` - API](/docs/ws/api)
