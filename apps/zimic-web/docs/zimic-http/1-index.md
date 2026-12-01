---
title: Introduction | @zimic/http
sidebar_label: Introduction
slug: /http
---

# Introduction

`@zimic/http` is a collection of type-safe utilities to describe and handle HTTP requests and responses, including headers, search params, and form data.

At its core is the [HTTP schema](/docs/zimic-http/guides/1-schemas.md), a TypeScript type that declares the paths, methods, parameters, and responses of an API in one place. A schema is only a type, so it adds nothing to your bundle. Use it directly in your code, or share it with [`@zimic/fetch`](/docs/zimic-fetch/1-index.md) to make typed requests and with [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md) to declare typed mocks.

## When to use

- You call or implement an HTTP API and want TypeScript to check its paths, parameters, and responses. Declare the schema by hand, or [generate it](/docs/zimic-http/guides/2-typegen.mdx) from an [OpenAPI](https://www.openapis.org) document if your API has one.
- You want typed headers, search params, and form data without leaving the native APIs.

## Highlights

- :star: **HTTP schemas**

  Write the paths, methods, parameters, bodies, and responses by status code of an API by hand, in one [TypeScript type](/docs/zimic-http/guides/1-schemas.md). Your code, [`@zimic/fetch`](/docs/zimic-fetch/1-index.md), and [`@zimic/interceptor`](/docs/zimic-interceptor/1-index.md) use it to type requests and responses.

- :bulb: **Generated from OpenAPI**

  Already have an [OpenAPI](https://www.openapis.org) document? Generate the schema from a local file or a URL with [`zimic-http typegen`](/docs/zimic-http/guides/2-typegen.mdx).

- :pushpin: **Typed headers, search params, and form data**

  [`HttpHeaders`](/docs/zimic-http/api/2-http-headers.md), [`HttpSearchParams`](/docs/zimic-http/api/3-http-search-params.md), and [`HttpFormData`](/docs/zimic-http/api/4-http-form-data.md) type their entries with the schema and work wherever the native classes do.

**Learn more**:

- [`@zimic/http` - Getting started](/docs/zimic-http/2-getting-started.mdx)
- [`@zimic/http` - Guides](/docs/http/guides)
- [`@zimic/http` - API](/docs/http/api)
- [`@zimic/http` - CLI](/docs/http/cli)
