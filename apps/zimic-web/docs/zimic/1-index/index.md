---
title: Introduction
sidebar_label: Introduction
slug: /
---

# Introduction

Zimic lets you declare an HTTP or WebSocket API once, as a TypeScript schema, and use it to type your requests, messages, and the interceptors in your tests. Code that does not match the schema does not compile. Each package works on its own, so start with the one you need.

## Quick start

```bash
npm install @zimic/http @zimic/fetch
```

```ts
import { HttpSchema } from '@zimic/http';
import { createFetch } from '@zimic/fetch';

type Schema = HttpSchema<{
  '/users': {
    GET: {
      response: {
        200: { body: { username: string }[] };
      };
    };
  };
}>;

const fetch = createFetch<Schema>({ baseURL: 'http://localhost:3000' });

const response = await fetch('/users', { method: 'GET' });
const users = await response.json(); // { username: string }[]
```

Intercept the same endpoint in tests with [`@zimic/interceptor`](/docs/zimic-interceptor/2-getting-started.mdx), or type WebSocket clients and servers with [`@zimic/ws`](/docs/zimic-ws/2-getting-started.mdx).

## Which package do I need?

| You want to                                       | Install                                |
| ------------------------------------------------- | -------------------------------------- |
| Type an HTTP API, by hand or from OpenAPI         | `@zimic/http`                          |
| Make typed HTTP requests                          | `@zimic/http` and `@zimic/fetch`       |
| Intercept HTTP requests in tests or development   | `@zimic/http` and `@zimic/interceptor` |
| Type WebSocket clients and servers (experimental) | `@zimic/ws`                            |
| Intercept WebSocket messages (experimental)       | `@zimic/ws` and `@zimic/interceptor`   |

## Motivation

Integrating with real-world HTTP APIs is very common in web development, yet keeping clients and servers in sync is still a challenging task. Developers often have to rely on documentation, SDKs, or even source code review and experimentation to declare correct types for the interactions with the API. In the end, we might end up with code like this:

```ts
interface GitHubRepository {
  id: number;
  name: string;
  owner: { login: string };
}

// Let's fetch a repository from the GitHub API
const url = 'https://api.github.com/repos/zimicjs/zimic';
const response = await fetch(url);
const repository = (await response.json()) as GitHubRepository;

console.log(repository);
// { id: 721827056, name: 'zimic', owner: { ... }, ... }
```

One of the main issues with this approach is that the implementation is assuming many things about the structure of the API, with little validation to check if these assumptions are correct:

- **Manual types**: the `GitHubRepository` interface is defined manually and can differ from the actual response, either by mistakes or by changes in the API.
- **Insufficient validation**: paths and parameters are not validated, so typos or changes in the API will cause runtime issues without any type errors during development.
- **Response casting**: the response body is manually cast to `GitHubRepository`, which can be repetitive, error-prone, and difficult to maintain.

In fact, did you spot the bug in this example? Because of the casting with `as`, the code assumes that the response data will always be of type `GitHubRepository`, regardless of the status code. However, that is not the case. If the request fails, the data can contain an error with a totally different structure!

```ts
const url = 'https://api.github.com/repos/zimicjs/i-dont-exist';
const response = await fetch(url);
const repository = (await response.json()) as GitHubRepository;

console.log(response.status); // 404
console.log(repository);
// { "message": "Not Found", "status": "404" } -- Oops
```

These issues grow with the number of endpoints and with how often the API changes. Types, casts, and path strings spread across the codebase, and nothing tells you when they fall out of sync.

Zimic replaces these types, casts, and path strings with one [schema](/docs/zimic-http/guides/1-schemas.md) that describes your endpoints. You write it by hand or [generate it from OpenAPI](/docs/zimic-http/guides/2-typegen.mdx).

The compiler checks every request made with the schema, including paths and parameters, and types each response by status, without casts. When the API changes, update the schema and fix the code that stops compiling. The same schema types your [network mocks](/docs/zimic-interceptor/1-index.md), so your application and your tests stay in sync.

[`@zimic/ws`](/docs/zimic-ws/1-index.md) applies the same idea to WebSocket services, with a [schema](/docs/zimic-ws/guides/1-schemas.md) that types the messages of your clients, servers, and interceptors.

## Highlights

- ⚡ **TypeScript-first**

  The compiler checks paths, parameters, bodies, status codes, and messages. Your editor autocompletes them.

- ⚙️ **Lightweight**

  Schemas are types that ship no code, and `@zimic/fetch` depends only on `@zimic/http`. Add only the packages you use.

- 📦 **Native APIs**

  Requests, responses, headers, and WebSocket clients follow the native APIs. You already know how to use them.

- 🌐 **One schema, everywhere**

  Clients, servers, and interceptors read the same schema. Change the API in one place, and the compiler points to every request, message, and test that needs an update.

## Ecosystem

### `@zimic/http`

Type-safe utilities to describe and handle HTTP requests and responses, including headers, search params, and form data.

- :star: **HTTP schemas**

  Write the paths, methods, parameters, bodies, and responses by status code of an API by hand, in one [TypeScript type](/docs/zimic-http/guides/1-schemas.md). Your code, [`@zimic/fetch`](/docs/zimic-fetch/1-index.md), and [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md) use it to type requests and responses.

- :bulb: **Generated from OpenAPI**

  Already have an [OpenAPI](https://www.openapis.org) document? Generate the schema from a local file or a URL with [`zimic-http typegen`](/docs/zimic-http/guides/2-typegen.mdx).

- :pushpin: **Typed headers, search params, and form data**

  [`HttpHeaders`](/docs/zimic-http/api/2-http-headers.md), [`HttpSearchParams`](/docs/zimic-http/api/3-http-search-params.md), and [`HttpFormData`](/docs/zimic-http/api/4-http-form-data.md) type their entries with the schema and work wherever the native classes do.

**Learn more**:

- [`@zimic/http` - Introduction](/docs/zimic-http/1-index.md)
- [`@zimic/http` - Getting started](/docs/zimic-http/2-getting-started.mdx)
- [`@zimic/http` - Guides](/docs/http/guides)
- [`@zimic/http` - API](/docs/http/api)
- [`@zimic/http` - CLI](/docs/http/cli)

### `@zimic/fetch`

A minimal and type-safe `fetch`-like API client.

- :zap: **Typed requests and responses**

  Paths autocomplete, and path params, search params, headers, and bodies are checked against your [`@zimic/http` schema](/docs/zimic-http/guides/1-schemas.md). Each response is typed by its status code, so checking `response.status` narrows the body.

- :muscle: **Defaults, listeners, and errors ready to log**

  Set a base URL and headers once, and refresh tokens or retry requests in [`fetch.onRequest`](/docs/zimic-fetch/api/2-fetch.md#fetchonrequest) and [`fetch.onResponse`](/docs/zimic-fetch/api/2-fetch.md#fetchonresponse). When a request fails, throw [`response.error`](/docs/zimic-fetch/api/4-fetch-response.md#responseerror). It carries the request and the response, and [`toObject()`](/docs/zimic-fetch/api/5-fetch-response-error.md#errortoobject) gives your logs the URL, method, status, headers, and bodies, with no custom error class to write.

- :sparkles: **The fetch you know**

  [`createFetch`](/docs/zimic-fetch/api/1-create-fetch.md) returns a `fetch` that follows the native [Fetch API](https://developer.mozilla.org/docs/Web/API/Fetch_API), with the same options and native requests and responses, so there is no new API to learn.

**Learn more**:

- [`@zimic/fetch` - Introduction](/docs/zimic-fetch/1-index.md)
- [`@zimic/fetch` - Getting started](/docs/zimic-fetch/2-getting-started.mdx)
- [`@zimic/fetch` - Guides](/docs/fetch/guides)
- [`@zimic/fetch` - API](/docs/fetch/api)

### `@zimic/ws`

A minimal and type-safe WebSocket client and server.

- :star: **Typed messages and connections**

  A [WebSocket schema](/docs/zimic-ws/guides/1-schemas.md) types every message sent and received, and the paths, search params, and subprotocols of each connection. [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx) and [`WebSocketServer`](/docs/zimic-ws/api/3-websocket-server.mdx), which attaches to a Node.js HTTP or HTTPS server, share it so both sides agree on every message.

- :zap: **A client you already know**

  [`WebSocketClient`](/docs/zimic-ws/api/2-websocket-client.mdx) follows the native [`WebSocket`](https://developer.mozilla.org/docs/Web/API/WebSocket), in browsers and Node.js.

- :hourglass: **Awaitable connections**

  No more wrapping `open` and `close` events in promises. Await [`client.open()`](/docs/zimic-ws/api/2-websocket-client.mdx#clientopen) and [`client.close()`](/docs/zimic-ws/api/2-websocket-client.mdx#clientclose), with optional timeouts, and reconnect the same client with its listeners.

**Learn more**:

- [`@zimic/ws` - Introduction](/docs/zimic-ws/1-index.md)
- [`@zimic/ws` - Getting started](/docs/zimic-ws/2-getting-started.mdx)
- [`@zimic/ws` - Guides](/docs/ws/guides)
- [`@zimic/ws` - API](/docs/ws/api)

### `@zimic/interceptor`

A type-safe interceptor library for handling and mocking HTTP requests and WebSocket messages in development and testing.

- :globe_with_meridians: **Typed interceptors**

  Use your [`@zimic/http`](/docs/zimic-http/guides/1-schemas.md) and [`@zimic/ws`](/docs/zimic-ws/guides/1-schemas.md) schemas to declare [HTTP](/docs/zimic-interceptor/guides/http/1-local-http-interceptors.md) and [WebSocket](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md) interceptors that run locally or through an [interceptor server](/docs/zimic-interceptor/cli/1-server.md). Mock external services and simulate success, loading, and error states with type safety. WebSocket support is experimental.

- :link: **Network-level interception**

  `@zimic/interceptor` combines [MSW](https://github.com/mswjs/msw) and [interceptor servers](/docs/zimic-interceptor/cli/1-server.md) to handle real HTTP requests and WebSocket connections. From your application's point of view, the mocked responses and messages are indistinguishable from the real ones.

- :bulb: **Readability**

  `@zimic/interceptor` was designed to encourage clarity and readability. Verify that your application makes the expected requests and sends the expected messages with declarative assertions for [HTTP](/docs/zimic-interceptor/guides/http/7-declarative-assertions.mdx) and [WebSocket](/docs/zimic-interceptor/guides/ws/5-declarative-assertions.mdx).

**Learn more**:

- [`@zimic/interceptor` - Introduction](/docs/zimic-interceptor/1-index.md)
- [`@zimic/interceptor` - Getting started](/docs/zimic-interceptor/2-getting-started.mdx)
- [`@zimic/interceptor` - Guides](/docs/interceptor/guides)
- [`@zimic/interceptor` - API](/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](/docs/interceptor/cli)

:::tip TIP: <span>Clients and interceptors share schemas</span>

A `@zimic/fetch` client and an HTTP interceptor use the types of the same `@zimic/http` schema, and a `@zimic/ws` client and a WebSocket interceptor use the same `@zimic/ws` schema. Each package also works alone. `@zimic/interceptor` intercepts at the network level, so it mocks any HTTP client and, with remote interceptors, any WebSocket client. `@zimic/fetch` and `@zimic/ws` work with any mocking library. See our [`@zimic/fetch` testing guide](/docs/zimic-fetch/guides/7-testing.md#zimicinterceptor) and [WebSocket interceptor testing guide](/docs/zimic-interceptor/guides/ws/6-testing.mdx) for more information.

:::

## Contributing

Found a problem? [Open an issue](https://github.com/zimicjs/zimic/issues/new/choose). Have a question? [Open a discussion](https://github.com/zimicjs/zimic/discussions/new/choose). To contribute code, read the [contributing guide](https://github.com/zimicjs/zimic/blob/canary/CONTRIBUTING.md) and open an issue or discussion first, so we can agree on the approach.
