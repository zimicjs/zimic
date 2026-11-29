# @zimic/ws

- `WebSocketClient` follows the native `WebSocket`, and `WebSocketServer` follows the `WebSocketServer` of the `ws` package. Approved `WebSocketClient` divergences:
  - A client created from a URL does not connect until `open()`, so it can be configured and reopened.
  - `open()` and `close()` are async and accept timeouts, so callers can await each connection change.
  - Listeners receive the `WebSocketClient` as `this`, so they use its schema types.
  - `close()` rejects close codes that are not integers, because runtimes convert them differently, so the client never accepts a code its socket would reject.
- `ws` is an internal implementation detail, so it can be replaced without affecting users. Keep its types, options, and behavior out of public entry points, JSDoc, and docs.
- The `.` entry point (`src/index.ts`) exports the client, schema types, and errors and must stay browser-safe. The `./server` entry point (`src/server`) is Node-only.
