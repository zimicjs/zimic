<p align="center">
  <img src="../../docs/zimic.png" align="center" width="100px" height="100px">
</p>

<h1 align="center">
  @zimic/fetch
</h1>

<p align="center">
  Type-safe Fetch client for TypeScript
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zimic/fetch">npm</a>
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

[![NPM Downloads - @zimic/fetch](https://img.shields.io/npm/dm/@zimic/fetch?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Ffetch&labelColor=353C43)](https://www.npmjs.com/package/@zimic/fetch)&nbsp; [![Bundle size - @zimic/fetch](https://badgen.net/bundlephobia/minzip/@zimic/fetch?color=0E69BE&labelColor=353C43&label=@zimic/fetch%20min%20gzip)](https://bundlephobia.com/package/@zimic/fetch)<br />

</div>

---

`@zimic/fetch` is a type-safe API client built on the native `fetch`.

[`createFetch`](https://zimic.dev/docs/fetch/api/create-fetch) takes your [`@zimic/http` schema](https://zimic.dev/docs/http/guides/schemas) and a base URL, and returns a `fetch` typed by that schema, so every request and response matches your API.

## When to use

- You already use `fetch` and want type safety without adopting a larger HTTP client.
- You need shared defaults, authentication, or retries across your requests.
- You want to [test your client](https://zimic.dev/docs/fetch/guides/testing) with [`@zimic/interceptor`](https://zimic.dev/docs/interceptor), typed by the same schema.

## Highlights

- :zap: **Typed requests and responses**

  Paths autocomplete, and path params, search params, headers, and bodies are checked against your [`@zimic/http` schema](https://zimic.dev/docs/http/guides/schemas). Each response is typed by its status code, so checking `response.status` narrows the body.

- :muscle: **Defaults, listeners, and errors ready to log**

  Set a base URL and headers once, and refresh tokens or retry requests in [`fetch.onRequest`](https://zimic.dev/docs/fetch/api/fetch#fetchonrequest) and [`fetch.onResponse`](https://zimic.dev/docs/fetch/api/fetch#fetchonresponse). When a request fails, throw [`response.error`](https://zimic.dev/docs/fetch/api/fetch-response#responseerror). It carries the request and the response, and [`toObject()`](https://zimic.dev/docs/fetch/api/fetch-response-error#errortoobject) gives your logs the URL, method, status, headers, and bodies, with no custom error class to write.

- :sparkles: **The fetch you know**

  [`createFetch`](https://zimic.dev/docs/fetch/api/create-fetch) returns a `fetch` you call like the native one. Its requests and responses are native too, so they work with any code that expects the [Fetch API](https://developer.mozilla.org/docs/Web/API/Fetch_API).

**Learn more**:

- [`@zimic/fetch` - Getting started](https://zimic.dev/docs/fetch/getting-started)
- [`@zimic/fetch` - Guides](https://zimic.dev/docs/fetch/guides)
- [`@zimic/fetch` - API](https://zimic.dev/docs/fetch/api)
