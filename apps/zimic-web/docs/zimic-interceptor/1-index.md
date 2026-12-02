---
title: Introduction | @zimic/interceptor
sidebar_label: Introduction
slug: /interceptor
---

# Introduction

`@zimic/interceptor` intercepts the HTTP requests and WebSocket messages of your application and answers them with typed mocks, in tests and development.

Interceptors take the schema of your API, an [HTTP schema](/docs/zimic-http/guides/1-schemas.md) from [`@zimic/http`](/docs/zimic-http/1-index.md) or a [WebSocket schema](/docs/zimic-ws/guides/1-schemas.md) from [`@zimic/ws`](/docs/zimic-ws/1-index.md), and answer the requests and messages that match their handlers. HTTP interceptors work with any HTTP client, such as the native `fetch`, [`@zimic/fetch`](/docs/zimic-fetch/1-index.md), and [axios](https://axios.rest).

## Highlights

- **Typed mocks**

  Declare [HTTP](/docs/zimic-interceptor/guides/http/1-local-http-interceptors.md) and [WebSocket](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md) interceptors with your [`@zimic/http`](/docs/zimic-http/guides/1-schemas.md) and [`@zimic/ws`](/docs/zimic-ws/guides/1-schemas.md) schemas. TypeScript flags a mock with the wrong path, parameters, body, or message. WebSocket support is experimental.

- **Network-level interception**

  Interceptors handle the real requests and messages your application sends, so its code stays unchanged. Local interceptors run in the same process as your application, and remote interceptors use an [interceptor server](/docs/zimic-interceptor/cli/1-server.md) to serve other processes, such as in end-to-end tests.

- **Declarative assertions**

  Restrict what each handler matches with `handler.with()`, set how many times with `handler.times()`, and let `interceptor.checkTimes()` fail the test when your application sent something else. See the guides for [HTTP](/docs/zimic-interceptor/guides/http/7-declarative-assertions.mdx) and [WebSocket](/docs/zimic-interceptor/guides/ws/5-declarative-assertions.mdx).

## When to use

- You test code that calls an HTTP or WebSocket API and want TypeScript to keep your mocks in sync with it.
- You develop against a backend that is unavailable or not ready yet.
- You want your tests to verify which requests and messages your application sends.
- You run end-to-end tests where the application and the tests are separate processes.

**Learn more**:

- [`@zimic/interceptor` - Getting started](/docs/zimic-interceptor/2-getting-started.mdx)
- [`@zimic/interceptor` - Guides](/docs/interceptor/guides)
- [`@zimic/interceptor` - API](/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](/docs/interceptor/cli)
