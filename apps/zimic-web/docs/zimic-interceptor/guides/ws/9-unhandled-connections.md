---
title: Unhandled connections | @zimic/interceptor
sidebar_label: Unhandled connections
slug: /interceptor/guides/ws/unhandled-connections
---

# Unhandled connections

:::warning EXPERIMENTAL

WebSocket interceptors are available from `@zimic/interceptor/experimental/ws`. Their API may change before becoming stable.

:::

When a connection does not reach a running interceptor, usually because no interceptor [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) matches its URL, the connection is considered **unhandled**. Connections that an interceptor accepts are handled even if they match no [connection handler](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx), because interceptors accept connections by default. Connections rejected by a connection handler are also handled. Learn more about [handling connections](/docs/zimic-interceptor/guides/ws/4-connections.mdx#handling-connections).

In [local interceptors](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md), connections that match no interceptor reach the real network and are not logged. In [remote interceptors](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md), the [interceptor server](/docs/zimic-interceptor/cli/1-server.md) rejects them and logs an error to the console by default.

You can configure these logs in the interceptor server with [`--log-unhandled-connections`](/docs/zimic-interceptor/cli/1-server.md#zimic-interceptor-server-start) in the CLI, or with `logUnhandledConnections` in [`createInterceptorServer()`](/docs/zimic-interceptor/api/server/1-create-interceptor-server.md). These options apply to the whole server, not to each interceptor. To configure the logs of messages that match no handler, see [unhandled messages](/docs/zimic-interceptor/guides/ws/8-unhandled-messages.md).

## Ignoring unhandled connections

Use `--log-unhandled-connections false` to stop logging unhandled connections. This changes only the logs, not how the server rejects or closes the connections.

```bash
zimic-interceptor server start --log-unhandled-connections false
```

## When a connection is unhandled

When the interceptor server rejects a connection, the client receives the same events as when a [connection handler rejects it](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx#handlerrespond), which do not include the reason. The log shows the connection that the server received.

```
[@zimic/interceptor] Error: Connection was not handled and was rejected.

  ws://localhost:4000/socket.io/?EIO=4&transport=websocket
    Search params: { EIO: '4', transport: 'websocket' }
    Protocols: []

Learn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections
```

The server also logs connections that an interceptor did not finish accepting. If the interceptor stops or is cleared, the connection closes with code `1000` and the log says that it was closed. If the interceptor disconnects or does not respond in time, the server rejects the connection and the log says that it was rejected.

In Socket.IO, a connection can reach an interceptor and still be unhandled, if no interceptor handles its [namespace](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx#namespaces). The socket fails with a `connect_error` of message `'Invalid namespace'`, and the interceptor logs an error. This log appears in local and remote interceptors, and the server options do not disable it.

```
[@zimic/interceptor] Error: Socket.IO namespace connection was not handled and was rejected.

  ws://localhost:4000/socket.io/?EIO=4&transport=websocket
    Search params: { EIO: '4', transport: 'websocket' }
    Namespace: '/typo'

Learn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections
```

:::tip FAQ: <span>Why was my connection unhandled?</span>

If you expected a connection to be handled, but it was not, make sure that:

1. The interceptor is running before the connection is opened (see [`interceptor.start()`](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorstart));
2. The [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) of the interceptor is a prefix of the connection URL shown in the log;
3. If you use Socket.IO, the path of the base URL is passed to the `path` option of `io()`, not in its URL (see [connecting clients](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx#connecting-clients)).

:::
