---
title: Unhandled connections | @zimic/interceptor
sidebar_label: Unhandled connections
slug: /interceptor/guides/ws/unhandled-connections
---

# Unhandled connections

:::warning EXPERIMENTAL

WebSocket interceptors are available from `@zimic/interceptor/experimental/ws`. Their API may change before becoming stable.

:::

When a connection reaches a WebSocket interceptor and no [connection handler](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx) decides it, the connection is considered **unhandled**. By default, unhandled connections are accepted and not logged, so tests that only mock messages do not need connection handlers.

This default also applies after you declare connection handlers. To verify connections, we recommend declaring handlers with the expected [restrictions and number of connections](/docs/zimic-interceptor/guides/ws/5-declarative-assertions.mdx) in the tests that need them, and keeping the default behavior in the others.

In both [local](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md) and [remote](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md) interceptors, unhandled connections can be either **accepted** or **rejected**. Accepted connections open, whereas rejected connections are refused before they open.

You can override this behavior per interceptor with `onUnhandledConnection` in [`createWebSocketInterceptor()`](/docs/zimic-interceptor/api/ws/1-create-websocket-interceptor.mdx), or by setting [`interceptor.onUnhandledConnection`](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptoronunhandledconnection). `onUnhandledConnection` also accepts a function to dynamically determine which strategy to use for each unhandled connection.

`onUnhandledConnection` applies only to connections that reach an interceptor. For the others, see [connections without an interceptor](#connections-without-an-interceptor). To configure messages that match no handler, see [unhandled messages](/docs/zimic-interceptor/guides/ws/8-unhandled-messages.md).

## Rejecting unhandled connections

Use `action: 'reject'` to refuse unhandled connections. This is useful if you want every connection to be explicitly declared, because an unexpected connection, such as one with a wrong token, fails instead of opening. However, every test that opens a connection will need a connection handler, including the ones that only mock messages.

```ts
import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',
  // highlight-next-line
  onUnhandledConnection: { action: 'reject' },
});
```

The client receives the same events as when a [connection handler rejects it](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx#handlerrespond), which do not include the reason. The interceptor logs an error with the connection that it received. In [Socket.IO](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx), the log also shows the `auth` and namespace of the socket. Use `log: false` to reject unhandled connections without logging them.

```
[@zimic/interceptor] Error: Connection was not handled and was rejected.

  ws://localhost:3000/?token=invalid
    Search params: { token: 'invalid' }
    Protocols: []

Learn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections
```

## Logging accepted unhandled connections

Use `log: true` to accept unhandled connections and log a warning for each one. This is useful to find the connections that your handlers do not match.

```ts
import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',
  // highlight-next-line
  onUnhandledConnection: { action: 'accept', log: true },
});
```

## Dynamically accepting or rejecting unhandled connections

You can also provide a function to `onUnhandledConnection` that receives the unhandled connection and returns the strategy to use. This allows you to dynamically determine whether to accept or reject the connection based on its `url`, `searchParams`, and `protocols`. In interceptors with the [Socket.IO protocol](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx#connections-and-clients), the `auth` of the socket is also available. These properties are not narrowed by the interceptor schema.

```ts
import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  '/': {
    connection: { searchParams: { token?: string } };
    message: { type: 'message'; data: { text: string } };
  };
}>;

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',

  // highlight-start
  async onUnhandledConnection(request) {
    // Accept only unhandled connections without a token
    if (!request.searchParams.has('token')) {
      return { action: 'accept' };
    }

    // Reject all other unhandled connections
    return { action: 'reject' };
  },
  // highlight-end
});
```

If the function throws an error, the error is logged and the default strategy is used.

## When a connection is unhandled

A connection is tried against the handlers of every running interceptor [sharing it](/docs/zimic-interceptor/guides/ws/4-connections.mdx#sharing-connections), from the last handler created to the first. If a restriction, delay, or response of a handler throws an error, the error is logged, the connection is unhandled, and older handlers are not tried. The same happens if the handler is cleared during its delay or while computing its response.

An unhandled connection uses the strategy of the last started interceptor sharing it, or the default strategy if that interceptor defines none. If that interceptor is cleared or stopped before deciding, it lets the connection go, and the decision passes to the last started interceptor still sharing the connection. A connection whose interceptors were all cleared or stopped closes with code `1000`. In Socket.IO, the socket is [disconnected from its namespace](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx#connections-and-clients) instead.

[Remote interceptors](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md) follow the same rules, considering only the interceptors of one process and authentication token, as described in [When a message is unhandled](/docs/zimic-interceptor/guides/ws/8-unhandled-messages.md#when-a-message-is-unhandled).

## Connections without an interceptor

A connection is also unhandled when it does not reach a running interceptor, usually because no interceptor [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) matches its URL. In [local interceptors](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md), these connections reach the real network and are not logged. In [remote interceptors](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md), the [interceptor server](/docs/zimic-interceptor/cli/1-server.md) rejects them and logs an error to the console by default.

The server also logs connections that an interceptor did not finish accepting. If the interceptor stops or is cleared, the connection closes with code `1000` and the log says that it was closed. If the interceptor disconnects or does not respond in time, the server rejects the connection and the log says that it was rejected.

You can configure these logs in the interceptor server with [`--log-unhandled-connections`](/docs/zimic-interceptor/cli/1-server.md#zimic-interceptor-server-start) in the CLI, or with `logUnhandledConnections` in [`createInterceptorServer()`](/docs/zimic-interceptor/api/server/1-create-interceptor-server.md). These options apply to the whole server. They change only its logs, not how it rejects or closes the connections, and they do not affect the logs of `onUnhandledConnection`.

```bash
zimic-interceptor server start --log-unhandled-connections false
```

In Socket.IO, a connection can also be unhandled if no interceptor handles its [namespace](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx#namespaces). The socket fails with a `connect_error` of message `'Invalid namespace'`, and the interceptor logs an error. This log appears in local and remote interceptors, and neither the server options nor `onUnhandledConnection` disable it.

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
2. The [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) of the interceptor is a prefix of the connection URL;
3. The [path](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#declaring-connection-handlers) of the handler, if present, matches the connection URL;
4. The [restrictions](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx#handlerwith) of the handler, if present, correctly match the connection;
5. The handler has not already matched the maximum number of connections declared with [`handler.times()`](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx#handlertimes);
6. No errors occurred while running the handler;
7. The interceptor was not [cleared](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorclear) while the connection was being handled;
8. If you use Socket.IO, the path of the base URL is passed to the `path` option of `io()`, not in its URL (see [connecting clients](/docs/zimic-interceptor/guides/ws/10-socket-io.mdx#connecting-clients)).

:::
