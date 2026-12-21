---
title: Unhandled messages | @zimic/interceptor
sidebar_label: Unhandled messages
slug: /interceptor/guides/ws/unhandled-messages
---

# Unhandled messages

:::warning EXPERIMENTAL

WebSocket interceptors are available from `@zimic/interceptor/experimental/ws`. Their API may change before becoming stable.

:::

When a client message reaches a WebSocket interceptor and no [message handler](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx) matches it, the message is considered **unhandled**. By default, unhandled messages are logged to the console. The message is dropped and the connection stays open.

Unlike [unhandled HTTP requests](/docs/zimic-interceptor/guides/http/10-unhandled-requests.md), unhandled messages cannot be bypassed or rejected, in both [local](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md) and [remote](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md) interceptors. WebSocket is not a request-response protocol, so a client message does not need a reply.

You can override the logging behavior per interceptor with `onUnhandledMessage` in [`createWebSocketInterceptor()`](/docs/zimic-interceptor/api/ws/1-create-websocket-interceptor.mdx), or by setting [`interceptor.onUnhandledMessage`](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptoronunhandledmessage). `onUnhandledMessage` also accepts a function to dynamically determine which strategy to use for each unhandled message.

`onUnhandledMessage` applies only to messages. If a connection does not reach any interceptor, see [unhandled connections](#unhandled-connections).

## Ignoring unhandled messages

Use `log: false` to stop logging unhandled messages. This is useful for messages that you don't need to handle in your tests, such as heartbeats.

```ts
import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',
  // highlight-next-line
  onUnhandledMessage: { log: false },
});
```

## Dynamically ignoring unhandled messages

You can also provide a function to `onUnhandledMessage` that receives the unhandled message and returns the strategy to use. This allows you to dynamically determine whether to log the message based on its contents. The message is parsed as in [message handlers](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx). Its type is not narrowed by the interceptor schema, so check its shape before reading its fields.

```ts
import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  '/': {
    message: { type: 'ping' } | { type: 'message'; data: { text: string } };
  };
}>;

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',

  // highlight-start
  async onUnhandledMessage(message) {
    const hasType = typeof message === 'object' && 'type' in message;
    const isPing = hasType && message.type === 'ping';

    // Ignore only unhandled heartbeats and log all other unhandled messages
    return { log: !isPing };
  },
  // highlight-end
});
```

If the function throws an error, the error is logged and the default strategy is used.

## When a message is unhandled

A client message is tried against the handlers of every running interceptor [sharing its connection](/docs/zimic-interceptor/guides/ws/4-connections.mdx#sharing-connections), from the last handler created to the first. If a restriction, delay, effect, or response of a handler throws an error, the error is logged, the message is unhandled, and older handlers are not tried. An unhandled message uses the strategy of the last started interceptor sharing the connection, or the default strategy if that interceptor defines none.

[Remote interceptors](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md) follow the same rules. Interceptors in separate processes or with different authentication tokens can share an interceptor server, which gives each connection to the interceptors of only one process and token. Among the groups with a running interceptor whose [base URL matches](/docs/zimic-interceptor/api/ws/1-create-websocket-interceptor.mdx) the connection URL, the server picks the group that connected most recently. Starting an interceptor in an older process or with an older token does not move new connections to it. Handlers of other processes and tokens are not tried.

:::tip FAQ: <span>Why was my message unhandled?</span>

If you expected a message to be handled, but it was not, make sure that:

1. The interceptor is running before the connection is opened (see [`interceptor.start()`](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorstart));
2. The [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) of the interceptor matches the connection URL;
3. The [path](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#declaring-message-handlers) of the handler matches the connection URL;
4. The [restrictions](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx#handlerwith) of the handler, if present, correctly match the message;
5. The [sender](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx#handlerfrom) of the handler, if present, is the client that sent the message;
6. The handler has not already matched the maximum number of messages declared with [`handler.times()`](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx#handlertimes);
7. No errors occurred while running the handler.

:::

## Unhandled connections

When a connection does not reach a running interceptor, usually because no interceptor [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) matches its URL, the connection is considered **unhandled**. Connections that an interceptor accepts are handled even if they match no [connection handler](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx), because interceptors accept connections by default. Connections rejected by a connection handler are also handled. Learn more about [handling connections](/docs/zimic-interceptor/guides/ws/4-connections.mdx#handling-connections).

In [local interceptors](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md), connections that match no interceptor reach the real network and are not logged. In [remote interceptors](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md), the [interceptor server](/docs/zimic-interceptor/cli/1-server.md) rejects them and logs an error to the console by default.

You can configure these logs in the interceptor server with [`--log-unhandled-connections`](/docs/zimic-interceptor/cli/1-server.md#zimic-interceptor-server-start) in the CLI, or with `logUnhandledConnections` in [`createInterceptorServer()`](/docs/zimic-interceptor/api/server/1-create-interceptor-server.md). Unlike `onUnhandledMessage`, these options apply to the whole server, not to each interceptor.

### Ignoring unhandled connections

Use `--log-unhandled-connections false` to stop logging unhandled connections. This changes only the logs, not how the server rejects or closes the connections.

```bash
zimic-interceptor server start --log-unhandled-connections false
```

### When a connection is unhandled

When the interceptor server rejects a connection, the client receives the same events as when a [connection handler rejects it](/docs/zimic-interceptor/api/ws/4-websocket-connection-handler.mdx#handlerrespond), which do not include the reason. The log shows the connection that the server received.

```
[@zimic/interceptor] Error: Connection was not handled and was rejected.

  ws://localhost:4000/socket.io/?EIO=4&transport=websocket
    Search params: { EIO: '4', transport: 'websocket' }
    Protocols: []

Learn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages#unhandled-connections
```

The server also logs connections that an interceptor did not finish accepting. If the interceptor stops or is cleared, the connection closes with code `1000` and the log says that it was closed. If the interceptor disconnects or does not respond in time, the server rejects the connection and the log says that it was rejected.

In Socket.IO, a connection can reach an interceptor and still be unhandled, if no interceptor handles its [namespace](/docs/zimic-interceptor/guides/ws/9-socket-io.mdx#namespaces). The socket fails with a `connect_error` of message `'Invalid namespace'`, and the interceptor logs an error. This log appears in local and remote interceptors, and the server options do not disable it.

```
[@zimic/interceptor] Error: Socket.IO namespace connection was not handled and was rejected.

  ws://localhost:4000/socket.io/?EIO=4&transport=websocket
    Search params: { EIO: '4', transport: 'websocket' }
    Namespace: '/typo'

Learn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages#unhandled-connections
```

:::tip FAQ: <span>Why was my connection unhandled?</span>

If you expected a connection to be handled, but it was not, make sure that:

1. The interceptor is running before the connection is opened (see [`interceptor.start()`](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorstart));
2. The [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) of the interceptor is a prefix of the connection URL shown in the log;
3. If you use Socket.IO, the path of the base URL is passed to the `path` option of `io()`, not in its URL (see [connecting clients](/docs/zimic-interceptor/guides/ws/9-socket-io.mdx#connecting-clients)).

:::
