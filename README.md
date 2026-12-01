<p align="center">
  <img src="./docs/zimic.png" align="center" width="100px" height="100px">
</p>

<h1 align="center">
  Zimic
</h1>

<p align="center">
  Type-safe HTTP and WebSocket tools for TypeScript
</p>

<p align="center">
  <a href="https://zimic.dev">Docs</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="#examples">Examples</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/zimicjs/zimic/issues">Issues</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/orgs/zimicjs/projects/1/views/4">Roadmap</a>
</p>

<div align="center">

[![CI](https://github.com/zimicjs/zimic/actions/workflows/ci.yaml/badge.svg?branch=canary)](https://github.com/zimicjs/zimic/actions/workflows/ci.yaml)&nbsp; [![Coverage](https://img.shields.io/badge/Coverage-100%25-31C654?labelColor=353C43)](https://github.com/zimicjs/zimic/actions)&nbsp; [![License](https://img.shields.io/github/license/zimicjs/zimic?color=0E69BE&label=License&labelColor=353C43)](https://github.com/zimicjs/zimic/blob/canary/LICENSE.md)&nbsp; [![Stars](https://img.shields.io/github/stars/zimicjs/zimic)](https://github.com/zimicjs/zimic)

[![NPM Downloads - @zimic/http](https://img.shields.io/npm/dm/@zimic/http?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Fhttp&labelColor=353C43)](https://www.npmjs.com/package/@zimic/http)&nbsp; [![Bundle size - @zimic/http](https://badgen.net/bundlephobia/minzip/@zimic/http?color=0E69BE&labelColor=353C43&label=@zimic/http%20min%20gzip)](https://bundlephobia.com/package/@zimic/http)<br /> [![NPM Downloads - @zimic/fetch](https://img.shields.io/npm/dm/@zimic/fetch?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Ffetch&labelColor=353C43)](https://www.npmjs.com/package/@zimic/fetch)&nbsp; [![Bundle size - @zimic/fetch](https://badgen.net/bundlephobia/minzip/@zimic/fetch?color=0E69BE&labelColor=353C43&label=@zimic/fetch%20min%20gzip)](https://bundlephobia.com/package/@zimic/fetch)<br /> [![NPM Downloads - @zimic/interceptor](https://img.shields.io/npm/dm/@zimic/interceptor?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Finterceptor&labelColor=353C43)](https://www.npmjs.com/package/@zimic/interceptor)&nbsp; [![Bundle size - @zimic/interceptor](https://badgen.net/bundlephobia/minzip/@zimic/interceptor?color=0E69BE&labelColor=353C43&label=@zimic/interceptor%20min%20gzip)](https://bundlephobia.com/package/@zimic/interceptor)&nbsp;

</div>

---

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

Intercept the same endpoint in tests with [`@zimic/interceptor`](https://zimic.dev/docs/interceptor/getting-started), or type WebSocket clients and servers with [`@zimic/ws`](https://zimic.dev/docs/ws/getting-started).

## Which package do I need?

| You want to                                       | Install                                |
| ------------------------------------------------- | -------------------------------------- |
| Type an HTTP API, by hand or from OpenAPI         | `@zimic/http`                          |
| Make typed HTTP requests                          | `@zimic/http` and `@zimic/fetch`       |
| Intercept HTTP requests in tests or development   | `@zimic/http` and `@zimic/interceptor` |
| Type WebSocket clients and servers (experimental) | `@zimic/ws`                            |
| Intercept WebSocket messages (experimental)       | `@zimic/ws` and `@zimic/interceptor`   |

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

  Write the paths, methods, parameters, bodies, and responses by status code of an API by hand, in one [TypeScript type](https://zimic.dev/docs/http/guides/schemas). Your code, [`@zimic/fetch`](https://zimic.dev/docs/fetch), and [`@zimic/interceptor`](https://zimic.dev/docs/interceptor) use it to type requests and responses.

- :bulb: **Generated from OpenAPI**

  Already have an [OpenAPI](https://www.openapis.org) document? Generate the schema from a local file or a URL with [`zimic-http typegen`](https://zimic.dev/docs/http/guides/typegen).

- :pushpin: **Typed headers, search params, and form data**

  [`HttpHeaders`](https://zimic.dev/docs/http/api/http-headers), [`HttpSearchParams`](https://zimic.dev/docs/http/api/http-search-params), and [`HttpFormData`](https://zimic.dev/docs/http/api/http-form-data) type their entries with the schema and work wherever the native classes do.

**Learn more**:

- [`@zimic/http` - Introduction](https://zimic.dev/docs/http)
- [`@zimic/http` - Getting started](https://zimic.dev/docs/http/getting-started)
- [`@zimic/http` - Guides](https://zimic.dev/docs/http/guides)
- [`@zimic/http` - API](https://zimic.dev/docs/http/api)
- [`@zimic/http` - CLI](https://zimic.dev/docs/http/cli)

### `@zimic/fetch`

A minimal and type-safe `fetch`-like API client.

- :zap: **Typed requests and responses**

  Paths autocomplete, and path params, search params, headers, and bodies are checked against your [`@zimic/http` schema](https://zimic.dev/docs/http/guides/schemas). Each response is typed by its status code, so checking `response.status` narrows the body.

- :muscle: **Defaults, listeners, and errors ready to log**

  Set a base URL and headers once, and refresh tokens or retry requests in [`fetch.onRequest`](https://zimic.dev/docs/fetch/api/fetch#fetchonrequest) and [`fetch.onResponse`](https://zimic.dev/docs/fetch/api/fetch#fetchonresponse). When a request fails, throw [`response.error`](https://zimic.dev/docs/fetch/api/fetch-response#responseerror). It carries the request and the response, and [`toObject()`](https://zimic.dev/docs/fetch/api/fetch-response-error#errortoobject) gives your logs the URL, method, status, headers, and bodies, with no custom error class to write.

- :sparkles: **The fetch you know**

  [`createFetch`](https://zimic.dev/docs/fetch/api/create-fetch) returns a `fetch` that follows the native [Fetch API](https://developer.mozilla.org/docs/Web/API/Fetch_API), with the same options and native requests and responses, so there is no new API to learn.

**Learn more**:

- [`@zimic/fetch` - Introduction](https://zimic.dev/docs/fetch)
- [`@zimic/fetch` - Getting started](https://zimic.dev/docs/fetch/getting-started)
- [`@zimic/fetch` - Guides](https://zimic.dev/docs/fetch/guides)
- [`@zimic/fetch` - API](https://zimic.dev/docs/fetch/api)

### `@zimic/ws`

A minimal and type-safe WebSocket client and server.

- :star: **Typed messages and connections**

  A [WebSocket schema](https://zimic.dev/docs/ws/guides/schemas) types every message sent and received, and the paths, search params, and subprotocols of each connection. [`WebSocketClient`](https://zimic.dev/docs/ws/api/websocket-client) and [`WebSocketServer`](https://zimic.dev/docs/ws/api/websocket-server), which attaches to a Node.js HTTP or HTTPS server, share it so both sides agree on every message.

- :zap: **A client you already know**

  [`WebSocketClient`](https://zimic.dev/docs/ws/api/websocket-client) follows the native [`WebSocket`](https://developer.mozilla.org/docs/Web/API/WebSocket), in browsers and Node.js.

- :hourglass: **Awaitable connections**

  No more wrapping `open` and `close` events in promises. Await [`client.open()`](https://zimic.dev/docs/ws/api/websocket-client#clientopen) and [`client.close()`](https://zimic.dev/docs/ws/api/websocket-client#clientclose), with optional timeouts, and reconnect the same client with its listeners.

**Learn more**:

- [`@zimic/ws` - Introduction](https://zimic.dev/docs/ws)
- [`@zimic/ws` - Getting started](https://zimic.dev/docs/ws/getting-started)
- [`@zimic/ws` - Guides](https://zimic.dev/docs/ws/guides)
- [`@zimic/ws` - API](https://zimic.dev/docs/ws/api)

### `@zimic/interceptor`

A type-safe interceptor library for handling and mocking HTTP requests and WebSocket messages in development and testing.

- :globe_with_meridians: **Typed interceptors**

  Use your [`@zimic/http`](https://zimic.dev/docs/http/guides/schemas) and [`@zimic/ws`](https://zimic.dev/docs/ws/guides/schemas) schemas to declare [HTTP](https://zimic.dev/docs/interceptor/guides/http/local-interceptors) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/local-interceptors) interceptors that run locally or through an [interceptor server](https://zimic.dev/docs/interceptor/cli/server). Mock external services and simulate success, loading, and error states with type safety. WebSocket support is experimental.

- :link: **Network-level interception**

  `@zimic/interceptor` combines [MSW](https://github.com/mswjs/msw) and [interceptor servers](https://zimic.dev/docs/interceptor/cli/server) to handle real HTTP requests and WebSocket connections. From your application's point of view, the mocked responses and messages are indistinguishable from the real ones.

- :bulb: **Readability**

  `@zimic/interceptor` was designed to encourage clarity and readability. Verify that your application makes the expected requests and sends the expected messages with declarative assertions for [HTTP](https://zimic.dev/docs/interceptor/guides/http/declarative-assertions) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/declarative-assertions).

**Learn more**:

- [`@zimic/interceptor` - Introduction](https://zimic.dev/docs/interceptor)
- [`@zimic/interceptor` - Getting started](https://zimic.dev/docs/interceptor/getting-started)
- [`@zimic/interceptor` - Guides](https://zimic.dev/docs/interceptor/guides)
- [`@zimic/interceptor` - API](https://zimic.dev/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](https://zimic.dev/docs/interceptor/cli)

> [!TIP]
>
> The packages share schemas, so a `@zimic/fetch` client and an HTTP interceptor use the types of the same `@zimic/http` schema, and a `@zimic/ws` client and a WebSocket interceptor use the same `@zimic/ws` schema. Each package also works alone. `@zimic/interceptor` intercepts at the network level, so it mocks any HTTP client and, with remote interceptors, any WebSocket client. `@zimic/fetch` and `@zimic/ws` work with any mocking library. See our [`@zimic/fetch` testing guide](https://zimic.dev/docs/fetch/guides/testing#zimicinterceptor) and [WebSocket interceptor testing guide](https://zimic.dev/docs/interceptor/guides/ws/testing) for more information.

## Examples

Runnable projects show Zimic with Next.js (App and Pages Router), Vitest (Node.js, browser mode, JSDOM), Jest (Node.js, JSDOM), Playwright, and OpenAPI typegen. See the [examples](https://zimic.dev/docs/examples).

## Sponsors

If you like Zimic and want to support the project, consider [becoming a sponsor](https://github.com/sponsors/zimicjs)!

[![Zimic Sponsors](./apps/zimic-web/public/images/sponsors.svg)](https://zimic.dev#sponsors)

## Changelog

The changelog is available on our [GitHub Releases](https://github.com/zimicjs/zimic/releases) page.

## Contributing

Interested in contributing to Zimic? Check out our [contributing guide](./CONTRIBUTING.md) to get started!
