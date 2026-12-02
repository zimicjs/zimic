---
title: Introduction | @zimic/fetch
sidebar_label: Introduction
slug: /fetch
---

# Introduction

`@zimic/fetch` is a minimal and type-safe `fetch`-like API client.

[`createFetch`](/docs/zimic-fetch/api/1-create-fetch.md) takes your [`@zimic/http` schema](/docs/zimic-http/guides/1-schemas.md) and returns a thin wrapper around the native [Fetch API](https://developer.mozilla.org/docs/Web/API/Fetch_API). It accepts the same arguments as `fetch` and returns native requests and responses, so there is no new API to learn. Paths, parameters, bodies, and responses are typed by default.

## When to use

- You already use `fetch` and want type safety without adopting a larger HTTP client.
- You want response bodies typed by status code, without casting the result of `response.json()`.
- You need shared defaults, authentication, or retries across your requests.
- You want to [test your client](/docs/zimic-fetch/guides/7-testing.md) with [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md), typed by the same schema.

## Highlights

- :zap: **Typed requests and responses**

  Paths autocomplete, and path params, search params, headers, and bodies are checked against your [`@zimic/http` schema](/docs/zimic-http/guides/1-schemas.md). Each response is typed by its status code, so checking `response.status` narrows the body.

- :muscle: **Defaults, listeners, and errors ready to log**

  Set a base URL and headers once, and refresh tokens or retry requests in [`fetch.onRequest`](/docs/zimic-fetch/api/2-fetch.md#fetchonrequest) and [`fetch.onResponse`](/docs/zimic-fetch/api/2-fetch.md#fetchonresponse). When a request fails, throw [`response.error`](/docs/zimic-fetch/api/4-fetch-response.md#responseerror). It carries the request and the response, and [`toObject()`](/docs/zimic-fetch/api/5-fetch-response-error.md#errortoobject) gives your logs the URL, method, status, headers, and bodies, with no custom error class to write.

- :sparkles: **The fetch you know**

  [`createFetch`](/docs/zimic-fetch/api/1-create-fetch.md) returns a `fetch` you call like the native one. Its requests and responses are native too, so they work with any code that expects the [Fetch API](https://developer.mozilla.org/docs/Web/API/Fetch_API).

**Learn more**:

- [`@zimic/fetch` - Getting started](/docs/zimic-fetch/2-getting-started.mdx)
- [`@zimic/fetch` - Guides](/docs/fetch/guides)
- [`@zimic/fetch` - API](/docs/fetch/api)
