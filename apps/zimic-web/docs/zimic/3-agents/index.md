---
title: Coding agents
sidebar_label: Coding agents
slug: /agents
---

# Coding agents

This guide helps you set up coding agents, such as Claude Code, Codex, Cursor, and GitHub Copilot, to work with Zimic.

## Using Context7

[Context7](https://context7.com) is an MCP server that serves the documentation of libraries to coding agents. It serves the current documentation of all Zimic packages, along with rules for common mistakes.

Install the Context7 MCP server in your agent by following the [Context7 installation guide](https://github.com/upstash/context7). Then, add this instruction to the project instructions of your agent, such as `AGENTS.md` or `CLAUDE.md`:

```md
When working with Zimic packages (@zimic/http, @zimic/fetch, @zimic/interceptor, @zimic/ws), use Context7 with the library ID /zimicjs/zimic to get their documentation.
```
