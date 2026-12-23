# zimic-web

The [zimic.dev](https://zimic.dev) documentation website, built with Docusaurus.

- Package docs live in `docs/zimic-<package>`, split into an index, a getting-started page, and `api`, `guides`, and `cli` directories as the package needs. The numeric file prefix sets the sidebar order.
- Each page sets `title: <Name> | @zimic/<package>`, `sidebar_label`, and a `slug` that defines its route under `/docs`. Package JSDoc links depend on slugs and headings (see "Public JSDoc" in the root `AGENTS.md`).
- Register a new package's docs in the sidebars of `src/config/sidebars.ts` and in the navbar and footer of `docusaurus.config.ts`.
- The build fails on broken internal links and anchors. Run the `build` script after changing routes, headings, or links. After changing a `slug`, run `pnpm exec docusaurus clear` before `build`, because cached pages keep the old route and report false broken links.
- Context7 indexes only `docs`, as set by `folders` in the root `context7.json`. Update `folders` when docs move elsewhere, and keep its `rules` in sync with the docs (see "Published artifacts" in the root `AGENTS.md`).

## Writing style

- Name only concepts that exist in the API, so readers build a correct model of the library. Call a capability by the construct that provides it, such as a WebSocket interceptor with the Socket.IO protocol, not a Socket.IO interceptor.
- Use one term for each concept across pages, matching the names in the API and its errors.
- Use "interceptor server" only for `InterceptorServer` and the `zimic-interceptor server` CLI. Call `interceptor.server` a server handle.
- Use progressive disclosure: present the core information and common cases first. Introduce additional options, alternatives, considerations, and detailed descriptions in the sections or pages about them.
- Integrate new capabilities into the existing narrative instead of appending sections or notes.
- Document each rule on one page and link to it from others. State runtime requirements only on the getting started page.
- Keep core behavior in body text. Use admonitions only for skippable prerequisites, warnings, or tips. Use `info` for facts and `tip` for optional advice.
- Leave out implementation details users cannot act on. Do not mention internal dependencies. Name a library only when users may use it themselves.
- Write one rule per sentence, without semicolons or colon-joined clauses. Keep example lists short.
- Make code examples type-check against the schema on the same page, and match URLs to the schema paths.
- Omit optional arguments such as handler paths in examples unless the example is about them, so readers don't take them as required.

### Product copy

These rules apply to copy that introduces the project or a package, such as the home page, introduction pages, READMEs, taglines, and highlights.

- Lead with the capabilities users rely on most. Give each highlight one capability, and merge the ones users meet together.
- Back every claim with a capability the docs show. Avoid absolute promises the docs cannot prove, such as telling readers they have nothing to learn. When a claim is too absolute, remove the absolute part instead of adding a caveat, and leave exceptions out of highlights.
- Check every claim about the whole project against each package, including how packages depend on each other. Say a resource is shared only by the packages that share it.
- Replace generic reassurance and filler, such as advice on adopting the project gradually, with a concrete fact or capability.
- Describe what a capability does. Name the problem it solves only when that problem is why users choose it. Leave out asides about work the reader no longer does.
- Use the words readers already know, not internal mechanics or jargon, such as "TypeScript" over "the compiler". Avoid terms readers may take for a different technique.
- Present optional inputs and tools as optional, so the copy implies no prerequisite the reader may lack.
- Keep each point at one level and in one place. Copy about the whole project covers what every package shares, and copy about a package covers that package. An introduction explains the concept, and its highlights list the capabilities.
- Keep the titles in a set short and parallel, and their descriptions of similar length. Leave decorative icons out of prose pages.
- Avoid repeating a distinctive phrase in adjacent copy, such as a tagline and the title right below it.
- Keep home page snippets short and focused on how the API looks: the schema, the highlighted call, and its typed result. Show a result with a `console.log` and a comment of its value instead of assertions, promise wrappers, or cleanup.

## Page parity

Analogous pages share their layout, teaching strategy, and level of detail. Keep these consistent between counterparts:

- Section order and headings. Translate headings by swapping only protocol or package nouns, such as `requests` and `messages`, or `HTTP` and `WebSocket`.
- Example shape, including schema size, variable names, tabs, and highlighted lines.
- Admonition types, titles, and placement.
- The depth of explanation for each shared concept.

Counterparts:

- Package pages: the index, getting started, guides, and API of each package. Getting started pages share the requirements, installation, first usage, and next steps sections, and the agents tip.
- Package descriptions: the highlight bullets of a package use the same text in the root `README.md`, the package `README.md`, `docs/zimic/1-index/index.md`, and the package index page. The package features on the home page, in `src/pages/components/packages.tsx`, use the same titles with one-line descriptions.
- Taglines: the project tagline uses the same text in the `tagline` of `docusaurus.config.ts`, the root `README.md` subtitle, and the root `package.json` `description`. The GitHub repository description mirrors the project tagline, so ask the user before updating it.
- Package taglines: each package has a tagline sentence and a subtitle. The tagline sentence opens the package index page and the package entries in the Ecosystem sections of the root `README.md` and `docs/zimic/1-index/index.md`, adjusted only to fit the sentence. The subtitle is a short form of the tagline sentence, used as the package `README.md` subtitle and `package.json` `description`.
- Package introductions: package index pages follow one section order, with capabilities before guidance on when to use them: tagline sentence, intro paragraph, Highlights, When to use, Learn more. Package READMEs follow the same order without the tagline sentence, because their subtitle already states it.
- `@zimic/http` and `@zimic/ws`: the schemas guides and the schema API pages.
- HTTP and WebSocket interceptors: the two halves of `zimic-interceptor/2-getting-started.mdx`, the guides in `guides/http` and `guides/ws`, and the pages in `api/http` and `api/ws`.
  - The local, remote, declarative assertions, testing, declarative delays, and unhandled requests, messages, or connections guides correspond directly.
  - The headers, search params, path params, and bodies guides correspond to the messages and the connections guides.
  - The typegen guide is HTTP-only, and the Socket.IO guide is WebSocket-only.
  - The HTTP request handler page corresponds to both the message handler and the connection handler pages.
- Tabs: reuse the shared `groupId` values, such as `runtime-environments`, `typescript-version`, `package-managers`, and `zimic-http-interceptor-type` or `zimic-websocket-interceptor-type`, so a reader's selection carries across pages.

When adding or changing a page or section:

- Compare it with each counterpart in both directions. Apply each change that fits a counterpart in the same change.
- Diverge only for a protocol or package reason, such as WebSocket connections being long-lived and bidirectional. Put protocol-only material in its own section or page, such as connections or Socket.IO, instead of growing a shared section.
- When counterparts differ without such a reason, fix the one that breaks the writing style rules. Otherwise, follow the HTTP page.
