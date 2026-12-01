<p align="center">
  <img src="../../docs/zimic.png" align="center" width="100px" height="100px">
</p>

<h1 align="center">
  @zimic/interceptor
</h1>

<p align="center">
  Type-safe HTTP and WebSocket mocking for TypeScript
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zimic/interceptor">npm</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://zimic.dev">Docs</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://zimic.dev/docs/examples">Examples</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/zimicjs/zimic/issues">Issues</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/orgs/zimicjs/projects/1/views/4">Roadmap</a>
</p>

<div align="center">

[![CI](https://github.com/zimicjs/zimic/actions/workflows/ci.yaml/badge.svg?branch=canary)](https://github.com/zimicjs/zimic/actions/workflows/ci.yaml)&nbsp; [![Coverage](https://img.shields.io/badge/Coverage-100%25-31C654?labelColor=353C43)](https://github.com/zimicjs/zimic/actions)&nbsp; [![License](https://img.shields.io/github/license/zimicjs/zimic?color=0E69BE&label=License&labelColor=353C43)](https://github.com/zimicjs/zimic/blob/canary/LICENSE.md)&nbsp; [![Stars](https://img.shields.io/github/stars/zimicjs/zimic)](https://github.com/zimicjs/zimic)

[![NPM Downloads - @zimic/interceptor](https://img.shields.io/npm/dm/@zimic/interceptor?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Finterceptor&labelColor=353C43)](https://www.npmjs.com/package/@zimic/interceptor)&nbsp; [![Bundle size - @zimic/interceptor](https://badgen.net/bundlephobia/minzip/@zimic/interceptor?color=0E69BE&labelColor=353C43&label=@zimic/interceptor%20min%20gzip)](https://bundlephobia.com/package/@zimic/interceptor)&nbsp;

</div>

---

`@zimic/interceptor` is a type-safe interceptor library for handling and mocking HTTP requests and WebSocket messages in development and testing.

Interceptors use the schema of your API to type your mocks: an [HTTP schema](https://zimic.dev/docs/http/guides/schemas) from [`@zimic/http`](https://zimic.dev/docs/http) for HTTP interceptors, and a [WebSocket schema](https://zimic.dev/docs/ws/guides/schemas) from [`@zimic/ws`](https://zimic.dev/docs/ws) for WebSocket interceptors. You only need the schema package of the protocol you mock. Interception happens at the network level, so HTTP interceptors work with any HTTP client, including the native `fetch`, [`@zimic/fetch`](https://zimic.dev/docs/fetch), and [axios](https://axios.rest). Local WebSocket interceptors handle connections opened with `globalThis.WebSocket`, and [remote ones](https://zimic.dev/docs/interceptor/guides/ws/remote-interceptors) handle any WebSocket client.

## When to use

- You test code that calls an external API and want mocks that match the real API.
- You develop against a backend that is unavailable or not ready yet.
- You want your tests to verify which requests and messages your application sends.
- You run end-to-end tests where the application and the tests are separate processes.

## Highlights

- :globe_with_meridians: **Typed interceptors**

  Use your [`@zimic/http`](https://zimic.dev/docs/http/guides/schemas) and [`@zimic/ws`](https://zimic.dev/docs/ws/guides/schemas) schemas to declare [HTTP](https://zimic.dev/docs/interceptor/guides/http/local-interceptors) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/local-interceptors) interceptors that run locally or through an [interceptor server](https://zimic.dev/docs/interceptor/cli/server). Mock external services and simulate success, loading, and error states with type safety. WebSocket support is experimental.

- :link: **Network-level interception**

  `@zimic/interceptor` combines [MSW](https://github.com/mswjs/msw) and [interceptor servers](https://zimic.dev/docs/interceptor/cli/server) to handle real HTTP requests and WebSocket connections. From your application's point of view, the mocked responses and messages are indistinguishable from the real ones.

- :bulb: **Readability**

  `@zimic/interceptor` was designed to encourage clarity and readability. Verify that your application makes the expected requests and sends the expected messages with declarative assertions for [HTTP](https://zimic.dev/docs/interceptor/guides/http/declarative-assertions) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/declarative-assertions).

**Learn more**:

- [`@zimic/interceptor` - Getting started](https://zimic.dev/docs/interceptor/getting-started)
- [`@zimic/interceptor` - Guides](https://zimic.dev/docs/interceptor/guides)
- [`@zimic/interceptor` - API](https://zimic.dev/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](https://zimic.dev/docs/interceptor/cli)
