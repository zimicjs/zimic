---
title: Introduction | @zimic/interceptor
sidebar_label: Introduction
slug: /interceptor
---

# Introduction

`@zimic/interceptor` is a type-safe interceptor library for handling and mocking HTTP requests and WebSocket messages in development and testing.

Interceptors use the schema of your API to type your mocks: an [HTTP schema](/docs/zimic-http/guides/1-schemas.md) from [`@zimic/http`](/docs/zimic-http/1-index.md) for HTTP interceptors, and a [WebSocket schema](/docs/ws/guides/schemas) from [`@zimic/ws`](/docs/ws) for WebSocket interceptors. You only need the schema package of the protocol you mock. Interception happens at the network level, so HTTP interceptors work with any HTTP client, including the native `fetch`, [`@zimic/fetch`](/docs/zimic-fetch/1-index.md), and [axios](https://axios.rest). Local WebSocket interceptors handle connections opened with `globalThis.WebSocket`, and [remote ones](/docs/zimic-interceptor/guides/ws/2-remote-websocket-interceptors.md) handle any WebSocket client.

## When to use

- You test code that calls an external API and want mocks that match the real API.
- You develop against a backend that is unavailable or not ready yet.
- You want your tests to verify which requests and messages your application sends.
- You run end-to-end tests where the application and the tests are separate processes.

## Highlights

- :globe_with_meridians: **Typed mocks**

  Declare [HTTP](/docs/zimic-interceptor/guides/http/1-local-http-interceptors.md) and [WebSocket](/docs/zimic-interceptor/guides/ws/1-local-websocket-interceptors.md) interceptors with your [`@zimic/http`](/docs/zimic-http/guides/1-schemas.md) and [`@zimic/ws`](/docs/zimic-ws/guides/1-schemas.md) schemas. A mock with the wrong path, parameters, body, or message does not compile. WebSocket support is experimental.

- :link: **Network-level interception**

  Interceptors handle the real requests and messages your application sends, so its code stays unchanged. Local interceptors run in your test process, and remote interceptors use an [interceptor server](/docs/zimic-interceptor/cli/1-server.md) for end-to-end tests.

- :bulb: **Declarative assertions**

  Restrict what each handler matches with `handler.with()`, set how many times with `handler.times()`, and let `interceptor.checkTimes()` fail the test when your application sent something else. See the guides for [HTTP](/docs/zimic-interceptor/guides/http/7-declarative-assertions.mdx) and [WebSocket](/docs/zimic-interceptor/guides/ws/5-declarative-assertions.mdx).

**Learn more**:

- [`@zimic/interceptor` - Getting started](/docs/zimic-interceptor/2-getting-started.mdx)
- [`@zimic/interceptor` - Guides](/docs/interceptor/guides)
- [`@zimic/interceptor` - API](/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](/docs/interceptor/cli)
