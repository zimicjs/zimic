import Link from '@docusaurus/Link';
import { ReactNode } from 'react';

import CodeLink from './CodeLink';
import ProtocolLink, { Protocol } from './ProtocolLink';
import * as snippets from './snippets';

export interface PackageUsage {
  protocol: Protocol;
  isExperimental?: boolean;
  packageNames: string[];
  isDevelopmentOnly?: boolean;
  example: { title: string; code: string };
}

export interface PackageInfo {
  id: string;
  name: string;
  isExperimental?: boolean;
  href: string;
  summary: string;
  description: ReactNode;
  features: { title: string; description: ReactNode }[];
  usages: PackageUsage[];
}

const httpSchemaLink = <Link href="/docs/http/guides/schemas">HTTP schema</Link>;
const webSocketSchemaLink = <Link href="/docs/ws/guides/schemas">WebSocket schema</Link>;

const httpPackage: PackageInfo = {
  id: 'http',
  name: '@zimic/http',
  href: '/docs/http',
  summary: 'Describe your API once, in TypeScript',
  description: (
    <>
      Declare the paths, methods, parameters, and responses of an API in an {httpSchemaLink}. Your editor autocompletes
      every request, and the compiler checks every response.
    </>
  ),
  features: [
    {
      title: 'HTTP schemas',
      description: 'Write paths, methods, parameters, and responses by hand, in one type.',
    },
    {
      title: 'Generated from OpenAPI',
      description: (
        <>
          Already have an OpenAPI document? <CodeLink href="/docs/http/guides/typegen">zimic-http typegen</CodeLink>{' '}
          writes the schema for you.
        </>
      ),
    },
    {
      title: 'Typed headers, search params, and form data',
      description: (
        <>
          <CodeLink href="/docs/http/api/http-headers">HttpHeaders</CodeLink>,{' '}
          <CodeLink href="/docs/http/api/http-search-params">HttpSearchParams</CodeLink>, and{' '}
          <CodeLink href="/docs/http/api/http-form-data">HttpFormData</CodeLink> are drop-in replacements for the native
          classes.
        </>
      ),
    },
  ],
  usages: [
    {
      protocol: 'http',
      packageNames: ['@zimic/http'],
      example: { title: 'schema.ts', code: snippets.httpSchema },
    },
  ],
};

const fetchPackage: PackageInfo = {
  id: 'fetch',
  name: '@zimic/fetch',
  href: '/docs/fetch',
  summary: 'The fetch you know, with types',
  description: (
    <>
      <CodeLink href="/docs/fetch/api/create-fetch">createFetch</CodeLink> turns your {httpSchemaLink} into a client
      with the same API as the native <code>fetch</code>. Paths, parameters, and bodies autocomplete, and a mistake is a
      compile error.
    </>
  ),
  features: [
    {
      title: 'Typed requests and responses',
      description: (
        <>
          Paths autocomplete, and a wrong parameter or body does not compile. Check <code>response.status</code> and the
          body type narrows to match.
        </>
      ),
    },
    {
      title: 'Defaults, listeners, and errors ready to log',
      description: (
        <>
          Set defaults once and retry in{' '}
          <CodeLink href="/docs/fetch/api/fetch#fetchonresponse">fetch.onResponse</CodeLink>. Throw{' '}
          <CodeLink href="/docs/fetch/api/fetch-response#responseerror">response.error</CodeLink> and{' '}
          <Link href="/docs/fetch/guides/errors#logging-response-errors">log</Link> the URL, method, status, headers,
          and bodies of a failed request, with no custom error class.
        </>
      ),
    },
    {
      title: 'The fetch you know',
      description: 'Same options as the native fetch, with native requests and responses.',
    },
  ],
  usages: [
    {
      protocol: 'http',
      packageNames: ['@zimic/http', '@zimic/fetch'],
      example: { title: 'users.ts', code: snippets.fetchClient },
    },
  ],
};

const webSocketPackage: PackageInfo = {
  id: 'ws',
  name: '@zimic/ws',
  isExperimental: true,
  href: '/docs/ws',
  summary: 'Typed WebSockets, for clients and servers',
  description: (
    <>
      Declare the messages of each path in a {webSocketSchemaLink}. The compiler then checks every message you send or
      receive.
    </>
  ),
  features: [
    {
      title: 'Typed messages and connections',
      description: (
        <>
          <CodeLink href="/docs/ws/api/websocket-client">WebSocketClient</CodeLink> and{' '}
          <CodeLink href="/docs/ws/api/websocket-server">WebSocketServer</CodeLink> share the schema, so both sides
          agree on every message.
        </>
      ),
    },
    {
      title: 'A client you already know',
      description: 'WebSocketClient follows the native WebSocket, in browsers and Node.js.',
    },
    {
      title: 'Awaitable connections',
      description: (
        <>
          Await <CodeLink href="/docs/ws/api/websocket-client#clientopen">client.open()</CodeLink> and{' '}
          <CodeLink href="/docs/ws/api/websocket-client#clientclose">client.close()</CodeLink>, and reconnect the same
          client with its listeners.
        </>
      ),
    },
  ],
  usages: [
    {
      protocol: 'websocket',
      packageNames: ['@zimic/ws'],
      example: { title: 'chat.ts', code: snippets.webSocketClient },
    },
  ],
};

const interceptorPackage: PackageInfo = {
  id: 'interceptor',
  name: '@zimic/interceptor',
  href: '/docs/interceptor',
  summary: 'Mock your API with the same types as your client',
  description: (
    <>
      Reuse the {httpSchemaLink} from <CodeLink href="/docs/http">@zimic/http</CodeLink> or the {webSocketSchemaLink}{' '}
      from <CodeLink href="/docs/ws">@zimic/ws</CodeLink> to mock an API in tests and development. Interceptors answer
      the real requests and messages of your application.
    </>
  ),
  features: [
    {
      title: 'Typed mocks',
      description: 'A mock with the wrong path, parameters, or body does not compile.',
    },
    {
      title: 'Declarative assertions',
      description: (
        <>
          State what you expect with{' '}
          <ProtocolLink
            hrefs={{
              http: '/docs/interceptor/api/http-request-handler#handlerwith',
              websocket: '/docs/interceptor/api/websocket-message-handler#handlerwith',
            }}
          >
            <code>handler.with()</code>
          </ProtocolLink>{' '}
          and{' '}
          <ProtocolLink
            hrefs={{
              http: '/docs/interceptor/api/http-request-handler#handlertimes',
              websocket: '/docs/interceptor/api/websocket-message-handler#handlertimes',
            }}
          >
            <code>handler.times()</code>
          </ProtocolLink>
          .{' '}
          <ProtocolLink
            hrefs={{
              http: '/docs/interceptor/api/http-interceptor#interceptorchecktimes',
              websocket: '/docs/interceptor/api/websocket-interceptor#interceptorchecktimes',
            }}
          >
            <code>interceptor.checkTimes()</code>
          </ProtocolLink>{' '}
          fails the test when your application sent something else.
        </>
      ),
    },
    {
      title: 'Local or remote',
      description: (
        <>
          <ProtocolLink
            hrefs={{
              http: '/docs/interceptor/guides/http/local-interceptors',
              websocket: '/docs/interceptor/guides/ws/local-interceptors',
            }}
          >
            Local interceptors
          </ProtocolLink>{' '}
          run inside your test process.{' '}
          <ProtocolLink
            hrefs={{
              http: '/docs/interceptor/guides/http/remote-interceptors',
              websocket: '/docs/interceptor/guides/ws/remote-interceptors',
            }}
          >
            Remote interceptors
          </ProtocolLink>{' '}
          use an <Link href="/docs/interceptor/cli/server">interceptor server</Link>, for end-to-end tests.
        </>
      ),
    },
  ],
  usages: [
    {
      protocol: 'http',
      packageNames: ['@zimic/http', '@zimic/interceptor'],
      isDevelopmentOnly: true,
      example: { title: 'users.test.ts', code: snippets.httpInterceptor },
    },
    {
      protocol: 'websocket',
      isExperimental: true,
      packageNames: ['@zimic/ws', '@zimic/interceptor'],
      isDevelopmentOnly: true,
      example: { title: 'chat.test.ts', code: snippets.webSocketInterceptor },
    },
  ],
};

export const packages = [httpPackage, fetchPackage, webSocketPackage, interceptorPackage];
