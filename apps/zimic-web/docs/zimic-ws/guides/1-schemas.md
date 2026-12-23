---
title: Declaring schemas | @zimic/ws
sidebar_label: Schemas
slug: /ws/guides/schemas
---

# Declaring schemas

A central part of `@zimic/ws` is a WebSocket schema, which is a TypeScript type describing the structure of a WebSocket service. The schema serves as a centralized source of truth about the messages and connections of the service, and can be used to type your clients and servers, as well as [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md).

A `@zimic/ws` schema is defined with the [`WebSocketSchema`](/docs/zimic-ws/api/1-websocket-schema.md) type.

```ts title='schema.ts'
import { WebSocketSchema } from '@zimic/ws';

// Declaring the base types
type ChatMessage =
  | { type: 'message'; data: { text: string } }
  | { type: 'typing'; data: { username: string } }
  | { type: 'presence'; data: { online: boolean } };

// Declaring the schema
// highlight-next-line
export type ChatSchema = WebSocketSchema<{
  '/': {
    message: ChatMessage;
  };
}>;
```

## Declaring messages

The `message` property defines the messages that both clients and the server send. Declare multiple messages as a union.

```ts
import { WebSocketSchema } from '@zimic/ws';

type TextMessage = { type: 'message'; data: { text: string } };
type TypingMessage = { type: 'typing'; data: { username: string } };

type Schema = WebSocketSchema<{
  '/': {
    // highlight-next-line
    message: TextMessage | TypingMessage;
  };
}>;
```

### Declaring message directions

Messages that only one side sends are declared in the `serverMessage` and `clientMessage` properties. The server sends `message` and `serverMessage`, and clients send `message` and `clientMessage`. All three properties are optional, and a path without any of them has no messages.

```ts
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  '/': {
    // Sent by the server and the clients
    message: { type: 'typing'; data: { username: string } };
    // Sent only by the server
    // highlight-next-line
    serverMessage: { type: 'presence'; data: { username: string; online: boolean } };
    // Sent only by the clients
    // highlight-next-line
    clientMessage: { type: 'message'; data: { text: string } };
  };
}>;
```

### Supported message data

`message`, `serverMessage`, and `clientMessage` accept values compatible with native WebSocket message data:

- JSON-compatible values
- `string`
- [`Blob`](https://developer.mozilla.org/docs/Web/API/Blob)
- [`BufferSource`](https://developer.mozilla.org/docs/Web/API/BufferSource)

Messages that are not strings or binary data are sent as JSON text. Top-level `null` is not a valid message.

JSON-compatible messages are the most common choice when using Zimic with [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md), because they let handlers type parsed message objects. To mix JSON and binary messages, declare them as a union.

```ts
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  '/': {
    // highlight-next-line
    message: { type: 'upload'; data: { name: string } } | Blob;
  };
}>;
```

## Using schemas with clients

Pass the schema as a type argument when creating a [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx). The schema types the messages the client sends and receives. The client sends `message` and `clientMessage`, and receives `message` and `serverMessage`.

```ts
import { WebSocketClient } from '@zimic/ws';

import { ChatSchema } from './schema';

const client = new WebSocketClient<ChatSchema>('ws://localhost:3000');

await client.open();

client.send(JSON.stringify({ type: 'typing', data: { username: 'diego' } }));
```

:::info INFO: <span>URLs are not checked</span>

URLs are plain strings, so they are not checked against the schema.

:::

## Using schemas with servers

Pass the same schema to [`WebSocketServer`](/docs/zimic-ws/api/3-websocket-server.mdx) to type clients accepted by the server. Each client of the server sends `message` and `serverMessage`, and receives `message` and `clientMessage`.

```ts
import { createServer } from 'node:http';
import { WebSocketServer } from '@zimic/ws/server';

import { ChatSchema } from './schema';

const httpServer = createServer();
const server = new WebSocketServer<ChatSchema>({ httpServer });

server.addEventListener('connection', (client) => {
  client.send(JSON.stringify({ type: 'presence', data: { online: true } }));
});

httpServer.listen(3000, '127.0.0.1');
await server.open();
```

## Declaring paths

The keys at the root of the schema are paths, relative to the base URL of the service. If your service accepts connections on more than one path, declare each one as a key.

Path parameters start with a colon (`:`) followed by an identifier, such as `:roomId`. You can make a path parameter optional by suffixing it with a question mark (`?`), as in `:roomId?`.

By default, path parameters match a single segment, not including slashes (`/`). By using a plus sign (`+`) as suffix, such as `:channel+`, you can create repeating path parameters, which accept one or more segments. If the parameter is repeating and optional, matching zero or more segments, suffix it with an asterisk (`*`) instead of `+`, like `:channel*`.

All path parameters are typed as strings, even if they match multiple segments. Optional parameters can also be `undefined`.

```ts
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  // highlight-next-line
  '/notifications': {
    message: { type: 'notification' };
  };
  // highlight-next-line
  '/rooms/:roomId': {
    message: { type: 'message' };
  };
  // highlight-next-line
  '/channels/:channel+': {
    message: { type: 'event' };
  };
}>;
```

If you need to escape a colon in the path, use two backslashes before the `:` (`\\:`).

```ts
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  // Only `:roomId` is a path parameter
  // highlight-next-line
  '/rooms/:roomId\\:/live': {
    message: { type: 'message' };
  };
}>;
```

:::tip TIP: <span>Escaped colons in URLs</span>

In actual URLs, do not include the backslashes. They are only used to escape the colon in the type definition.

:::

### Using paths with clients and servers

When a schema has multiple paths, pass the path a client connects to as the second type argument of `WebSocketClient`. The path types the messages the client sends and receives. Omitting it is a type error.

```ts
import { WebSocketClient, WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  '/notifications': {
    message: { type: 'notification' };
  };
  '/rooms/:roomId': {
    message: { type: 'message' };
  };
}>;

// highlight-next-line
const client = new WebSocketClient<Schema, '/rooms/:roomId'>('ws://localhost:3000/rooms/1');
```

A server accepts connections to any path of its schema, so its clients are typed with the messages of all paths.

## Declaring connections

The optional `connection` property defines the handshake of the connections. Declare it when clients send data while connecting, such as an authentication token or filters in the search params, or subprotocols that select a message format or carry credentials. Browsers cannot set custom headers on WebSocket connections, so these are the common places for such data.

### Declaring connections with search params

Search parameters (query) of the connection URL are declared in the `searchParams` property.

```ts
import { WebSocketSchema } from '@zimic/ws';

interface SearchParams {
  token: string;
  limit?: `${number}`;
}

type Schema = WebSocketSchema<{
  '/': {
    connection: {
      // highlight-next-line
      searchParams: SearchParams;
    };
    message: { type: 'message'; data: { text: string } };
  };
}>;
```

### Declaring connections with subprotocols

The subprotocols that clients can request are declared in the `protocols` property, as a union of strings.

```ts
import { WebSocketSchema } from '@zimic/ws';

type Schema = WebSocketSchema<{
  '/': {
    connection: {
      // highlight-next-line
      protocols: 'chat' | 'json';
    };
    message: { type: 'message'; data: { text: string } };
  };
}>;
```
