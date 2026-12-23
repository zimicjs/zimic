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

`onUnhandledMessage` applies only to messages. If a connection does not reach any interceptor, see [unhandled connections](/docs/zimic-interceptor/guides/ws/9-unhandled-connections.md).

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

A client message is tried against the handlers of every running interceptor [sharing its connection](/docs/zimic-interceptor/guides/ws/4-connections.mdx#sharing-connections), from the last handler created to the first. If a restriction, delay, effect, or response of a handler throws an error, the error is logged, the message is unhandled, and older handlers are not tried. An unhandled message uses the strategy of the last started interceptor that shared the connection when the message arrived and is still running, even if it was cleared in the meantime. If that interceptor defines no strategy, the default strategy is used.

[Remote interceptors](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md) follow the same rules. Interceptors in separate processes or with different authentication tokens can share an interceptor server, which gives each connection to the interceptors of only one process and token. Among the groups with a running interceptor whose [base URL matches](/docs/zimic-interceptor/api/ws/1-create-websocket-interceptor.mdx) the connection URL, the server picks the group that connected most recently. Starting an interceptor in an older process or with an older token does not move new connections to it. Handlers of other processes and tokens are not tried.

:::tip FAQ: <span>Why was my message unhandled?</span>

If you expected a message to be handled, but it was not, make sure that:

1. The interceptor is running before the connection is opened (see [`interceptor.start()`](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorstart));
2. The [base URL](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorbaseurl) of the interceptor matches the connection URL;
3. The [path](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#declaring-message-handlers) of the handler matches the connection URL;
4. The [restrictions](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx#handlerwith) of the handler, if present, correctly match the message;
5. The [sender](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx#handlerfrom) of the handler, if present, is the client that sent the message;
6. The handler has not already matched the maximum number of messages declared with [`handler.times()`](/docs/zimic-interceptor/api/ws/3-websocket-message-handler.mdx#handlertimes);
7. No errors occurred while running the handler;
8. The interceptor was not [cleared](/docs/zimic-interceptor/api/ws/2-websocket-interceptor.mdx#interceptorclear) while the message was being handled.

:::
