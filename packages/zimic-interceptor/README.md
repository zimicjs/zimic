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

- :globe_with_meridians: **Typed mocks**

  Declare [HTTP](https://zimic.dev/docs/interceptor/guides/http/local-interceptors) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/local-interceptors) interceptors with your [`@zimic/http`](https://zimic.dev/docs/http/guides/schemas) and [`@zimic/ws`](https://zimic.dev/docs/ws/guides/schemas) schemas. A mock with the wrong path, parameters, body, or message does not compile. WebSocket support is experimental.

- :link: **Network-level interception**

  Interceptors handle the real requests and messages your application sends, so its code stays unchanged. Local interceptors run in your test process, and remote interceptors use an [interceptor server](https://zimic.dev/docs/interceptor/cli/server) for end-to-end tests.

- :bulb: **Declarative assertions**

  Restrict what each handler matches with `handler.with()`, set how many times with `handler.times()`, and let `interceptor.checkTimes()` fail the test when your application sent something else. See the guides for [HTTP](https://zimic.dev/docs/interceptor/guides/http/declarative-assertions) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/declarative-assertions).

**Learn more**:

- [`@zimic/interceptor` - Getting started](https://zimic.dev/docs/interceptor/getting-started)
- [`@zimic/interceptor` - Guides](https://zimic.dev/docs/interceptor/guides)
- [`@zimic/interceptor` - API](https://zimic.dev/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](https://zimic.dev/docs/interceptor/cli)
