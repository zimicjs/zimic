<p align="center">
  <img src="../../docs/zimic.png" align="center" width="100px" height="100px">
</p>

<h1 align="center">
  @zimic/ws
</h1>

<p align="center">
  WebSocket client and server with typed messages
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zimic/ws">npm</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://zimic.dev">Docs</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://zimic.dev/docs/examples">Examples</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/zimicjs/zimic/issues">Issues</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/orgs/zimicjs/projects/1/views/4">Roadmap</a>
</p>

<div align="center">

[![CI](https://github.com/zimicjs/zimic/actions/workflows/ci.yaml/badge.svg?branch=canary)](https://github.com/zimicjs/zimic/actions/workflows/ci.yaml)&nbsp; [![Coverage](https://img.shields.io/badge/Coverage-100%25-31C654?labelColor=353C43)](https://github.com/zimicjs/zimic/actions)&nbsp; [![License](https://img.shields.io/github/license/zimicjs/zimic?color=0E69BE&label=License&labelColor=353C43)](https://github.com/zimicjs/zimic/blob/canary/LICENSE.md)&nbsp; [![Stars](https://img.shields.io/github/stars/zimicjs/zimic)](https://github.com/zimicjs/zimic)

[![NPM Downloads - @zimic/ws](https://img.shields.io/npm/dm/@zimic/ws?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Fws&labelColor=353C43)](https://www.npmjs.com/package/@zimic/ws)&nbsp; [![Bundle size - @zimic/ws](https://badgen.net/bundlephobia/minzip/@zimic/ws?color=0E69BE&labelColor=353C43&label=@zimic/ws%20min%20gzip)](https://bundlephobia.com/package/@zimic/ws)<br />

</div>

---

`@zimic/ws` is a WebSocket client and server with messages typed by one schema.

> [!WARNING]
>
> `@zimic/ws` is experimental. Its API may change before becoming stable.

Declare your messages in a [WebSocket schema](https://zimic.dev/docs/ws/guides/schemas), then use it with [`WebSocketClient`](https://zimic.dev/docs/ws/api/websocket-client), [`WebSocketServer`](https://zimic.dev/docs/ws/api/websocket-server), and [`@zimic/interceptor`](https://zimic.dev/docs/interceptor) to intercept them in tests.

## Highlights

- **Typed messages and connections**

  A [WebSocket schema](https://zimic.dev/docs/ws/guides/schemas) types every message sent and received, and the paths, search params, and subprotocols of each connection. [`WebSocketClient`](https://zimic.dev/docs/ws/api/websocket-client) and [`WebSocketServer`](https://zimic.dev/docs/ws/api/websocket-server), which attaches to a Node.js HTTP or HTTPS server, share it so both sides agree on every message.

- **A client you already know**

  [`WebSocketClient`](https://zimic.dev/docs/ws/api/websocket-client) follows the native [`WebSocket`](https://developer.mozilla.org/docs/Web/API/WebSocket) API, in browsers and Node.js.

- **Awaitable connections**

  No more wrapping `open` and `close` events in promises. Await [`client.open()`](https://zimic.dev/docs/ws/api/websocket-client#clientopen) and [`client.close()`](https://zimic.dev/docs/ws/api/websocket-client#clientclose), with optional timeouts, and reconnect the same client with its listeners.

## When to use

- Your application exchanges WebSocket messages and you want TypeScript to check them on both ends.
- You want a typed client that works in browsers and Node.js through the native WebSocket API.
- You want to [test your WebSocket code](https://zimic.dev/docs/interceptor/guides/ws/testing) with [`@zimic/interceptor`](https://zimic.dev/docs/interceptor), typed by the same schema.

**Learn more**:

- [`@zimic/ws` - Getting started](https://zimic.dev/docs/ws/getting-started)
- [`@zimic/ws` - Guides](https://zimic.dev/docs/ws/guides)
- [`@zimic/ws` - API](https://zimic.dev/docs/ws/api)
