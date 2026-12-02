---
title: Introduction | @zimic/ws
sidebar_label: Introduction
slug: /ws
---

# Introduction

`@zimic/ws` is a WebSocket client and server with messages typed by one schema.

:::warning EXPERIMENTAL

`@zimic/ws` is experimental. Its API may change before becoming stable.

:::

Declare your messages in a [WebSocket schema](/docs/zimic-ws/guides/1-schemas.md), then use it with [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx), [`WebSocketServer`](/docs/zimic-ws/api/3-websocket-server.mdx), and [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md) to intercept them in tests.

## When to use

- Your application exchanges WebSocket messages and you want TypeScript to check them on both ends.
- You want a typed client that works in browsers and Node.js through the native WebSocket API.
- You want to [test your WebSocket code](/docs/zimic-interceptor/guides/ws/6-testing.mdx) with [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md), typed by the same schema.

## Highlights

- :star: **Typed messages and connections**

  A [WebSocket schema](/docs/zimic-ws/guides/1-schemas.md) types every message sent and received, and the paths, search params, and subprotocols of each connection. [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx) and [`WebSocketServer`](/docs/zimic-ws/api/3-websocket-server.mdx), which attaches to a Node.js HTTP or HTTPS server, share it so both sides agree on every message.

- :zap: **A client you already know**

  [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx) follows the native [`WebSocket`](https://developer.mozilla.org/docs/Web/API/WebSocket) API, in browsers and Node.js.

- :hourglass: **Awaitable connections**

  No more wrapping `open` and `close` events in promises. Await [`client.open()`](/docs/zimic-ws/api/2-websocket-client.mdx#clientopen) and [`client.close()`](/docs/zimic-ws/api/2-websocket-client.mdx#clientclose), with optional timeouts, and reconnect the same client with its listeners.

**Learn more**:

- [`@zimic/ws` - Getting started](/docs/zimic-ws/2-getting-started.mdx)
- [`@zimic/ws` - Guides](/docs/ws/guides)
- [`@zimic/ws` - API](/docs/ws/api)
