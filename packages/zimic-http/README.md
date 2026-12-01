<p align="center">
  <img src="../../docs/zimic.png" align="center" width="100px" height="100px">
</p>

<h1 align="center">
  @zimic/http
</h1>

<p align="center">
  Type-safe HTTP utilities for TypeScript
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zimic/http">npm</a>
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

[![NPM Downloads - @zimic/http](https://img.shields.io/npm/dm/@zimic/http?style=flat&logo=npm&color=0E69BE&label=%20%40zimic%2Fhttp&labelColor=353C43)](https://www.npmjs.com/package/@zimic/http)&nbsp; [![Bundle size - @zimic/http](https://badgen.net/bundlephobia/minzip/@zimic/http?color=0E69BE&labelColor=353C43&label=@zimic/http%20min%20gzip)](https://bundlephobia.com/package/@zimic/http)<br />

</div>

---

`@zimic/http` is a collection of type-safe utilities to describe and handle HTTP requests and responses, including headers, search params, and form data.

At its core is the [HTTP schema](https://zimic.dev/docs/http/guides/schemas), a TypeScript type that declares the paths, methods, parameters, and responses of an API in one place. A schema is only a type, so it adds nothing to your bundle. Use it directly in your code, or share it with [`@zimic/fetch`](https://zimic.dev/docs/fetch) to make typed requests and with [`@zimic/interceptor`](https://zimic.dev/docs/interceptor) to declare typed mocks.

## When to use

- You call or implement an HTTP API and want TypeScript to check its paths, parameters, and responses. Declare the schema by hand, or [generate it](https://zimic.dev/docs/http/guides/typegen) from an [OpenAPI](https://www.openapis.org) document if your API has one.
- You want typed headers, search params, and form data without leaving the native APIs.

## Highlights

- :star: **HTTP schemas**

  Write the paths, methods, parameters, bodies, and responses by status code of an API by hand, in one [TypeScript type](https://zimic.dev/docs/http/guides/schemas). Your code, [`@zimic/fetch`](https://zimic.dev/docs/fetch), and [`@zimic/interceptor`](https://zimic.dev/docs/interceptor) use it to type requests and responses.

- :bulb: **Generated from OpenAPI**

  Already have an [OpenAPI](https://www.openapis.org) document? Generate the schema from a local file or a URL with [`zimic-http typegen`](https://zimic.dev/docs/http/guides/typegen).

- :pushpin: **Typed headers, search params, and form data**

  [`HttpHeaders`](https://zimic.dev/docs/http/api/http-headers), [`HttpSearchParams`](https://zimic.dev/docs/http/api/http-search-params), and [`HttpFormData`](https://zimic.dev/docs/http/api/http-form-data) type their entries with the schema and work wherever the native classes do.

**Learn more**:

- [`@zimic/http` - Getting started](https://zimic.dev/docs/http/getting-started)
- [`@zimic/http` - Guides](https://zimic.dev/docs/http/guides)
- [`@zimic/http` - API](https://zimic.dev/docs/http/api)
- [`@zimic/http` - CLI](https://zimic.dev/docs/http/cli)
