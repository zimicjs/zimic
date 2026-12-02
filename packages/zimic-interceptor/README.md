<p align="center">
  <img src="../../docs/zimic.png" align="center" width="100px" height="100px">
</p>

<h1 align="center">
  @zimic/interceptor
</h1>

<p align="center">
  Typed mocks for HTTP requests and WebSocket messages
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

`@zimic/interceptor` intercepts the HTTP requests and WebSocket messages of your application and answers them with typed mocks, in tests and development.

Interceptors take the schema of your API, an [HTTP schema](https://zimic.dev/docs/http/guides/schemas) from [`@zimic/http`](https://zimic.dev/docs/http) or a [WebSocket schema](https://zimic.dev/docs/ws/guides/schemas) from [`@zimic/ws`](https://zimic.dev/docs/ws), and answer the requests and messages that match their handlers. HTTP interceptors work with any HTTP client, such as the native `fetch`, [`@zimic/fetch`](https://zimic.dev/docs/fetch), and [axios](https://axios.rest).

## Highlights

- **Typed mocks**

  Declare [HTTP](https://zimic.dev/docs/interceptor/guides/http/local-interceptors) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/local-interceptors) interceptors with your [`@zimic/http`](https://zimic.dev/docs/http/guides/schemas) and [`@zimic/ws`](https://zimic.dev/docs/ws/guides/schemas) schemas. TypeScript flags a mock with the wrong path, parameters, body, or message. WebSocket support is experimental.

- **Network-level interception**

  Interceptors handle the real requests and messages your application sends, so its code stays unchanged. Local interceptors run in the same process as your application, and remote interceptors use an [interceptor server](https://zimic.dev/docs/interceptor/cli/server) to serve other processes, such as in end-to-end tests.

- **Declarative assertions**

  Restrict what each handler matches with `handler.with()`, set how many times with `handler.times()`, and let `interceptor.checkTimes()` fail the test when your application sent something else. See the guides for [HTTP](https://zimic.dev/docs/interceptor/guides/http/declarative-assertions) and [WebSocket](https://zimic.dev/docs/interceptor/guides/ws/declarative-assertions).

## When to use

- You test code that calls an HTTP or WebSocket API and want TypeScript to keep your mocks in sync with it.
- You develop against a backend that is unavailable or not ready yet.
- You want your tests to verify which requests and messages your application sends.
- You run end-to-end tests where the application and the tests are separate processes.

**Learn more**:

- [`@zimic/interceptor` - Getting started](https://zimic.dev/docs/interceptor/getting-started)
- [`@zimic/interceptor` - Guides](https://zimic.dev/docs/interceptor/guides)
- [`@zimic/interceptor` - API](https://zimic.dev/docs/interceptor/api)
- [`@zimic/interceptor` - CLI](https://zimic.dev/docs/interceptor/cli)
