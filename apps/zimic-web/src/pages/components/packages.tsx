import Link from '@docusaurus/Link';
import { ReactNode } from 'react';

import CodeLink from './CodeLink';
import ProtocolLink, { Protocol } from './ProtocolLink';
import * as snippets from './snippets';

export interface PackageUsage {
  protocol: Protocol;
  isExperimental: boolean;
  packages: string[];
  isDevelopmentOnly: boolean;
  example: { title: string; code: string };
}

export interface PackageInfo {
  id: string;
  name: string;
  isExperimental: boolean;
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
  isExperimental: false,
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
    {
      title: 'Zero runtime cost',
      description: 'A schema is only a type, so it adds nothing to your bundle.',
    },
  ],
  usages: [
    {
      protocol: 'http',
      isExperimental: false,
      packages: ['@zimic/http'],
      isDevelopmentOnly: false,
      example: { title: 'schema.ts', code: snippets.httpSchema },
    },
  ],
};

const fetchPackage: PackageInfo = {
  id: 'fetch',
  name: '@zimic/fetch',
  isExperimental: false,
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
      title: 'Responses typed by status code',
      description: (
        <>
          Check <code>response.status</code> and the body type narrows to match. Throw{' '}
          <CodeLink href="/docs/fetch/api/fetch-response#responseerror">response.error</CodeLink> to{' '}
          <Link href="/docs/fetch/guides/errors">handle failures</Link> in one place.
        </>
      ),
    },
    {
      title: 'Defaults and listeners',
      description: (
        <>
          Set a base URL and headers once. Refresh tokens or retry requests with{' '}
          <CodeLink href="/docs/fetch/api/fetch#fetchonrequest">fetch.onRequest</CodeLink> and{' '}
          <CodeLink href="/docs/fetch/api/fetch#fetchonresponse">fetch.onResponse</CodeLink>.
        </>
      ),
    },
    {
      title: 'Zero dependencies',
      description: 'Nothing extra to install. Runs in browsers and Node.js.',
    },
  ],
  usages: [
    {
      protocol: 'http',
      isExperimental: false,
      packages: ['@zimic/http', '@zimic/fetch'],
      isDevelopmentOnly: false,
      example: { title: 'users.ts', code: snippets.fetch },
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
      title: 'A client you already know',
      description: (
        <>
          <CodeLink href="/docs/ws/api/websocket-client">WebSocketClient</CodeLink> follows the native{' '}
          <code>WebSocket</code>. It adds typed messages and an awaitable{' '}
          <CodeLink href="/docs/ws/api/websocket-client#clientopen">client.open()</CodeLink>.
        </>
      ),
    },
    {
      title: 'A typed server',
      description: (
        <>
          <CodeLink href="/docs/ws/api/websocket-server">WebSocketServer</CodeLink> attaches to any Node.js HTTP or
          HTTPS server.
        </>
      ),
    },
    {
      title: 'One schema for both sides',
      description: 'Share the schema between client and server, so they never disagree on a message.',
    },
  ],
  usages: [
    {
      protocol: 'websocket',
      isExperimental: false,
      packages: ['@zimic/ws'],
      isDevelopmentOnly: false,
      example: { title: 'chat.ts', code: snippets.webSocket },
    },
  ],
};

const interceptorPackage: PackageInfo = {
  id: 'interceptor',
  name: '@zimic/interceptor',
  isExperimental: false,
  href: '/docs/interceptor',
  summary: 'Mock your API with the same types as your client',
  description: (
    <>
      Reuse the {httpSchemaLink} from <CodeLink href="/docs/http">@zimic/http</CodeLink> or the {webSocketSchemaLink}{' '}
      from <CodeLink href="/docs/ws">@zimic/ws</CodeLink> to mock an API in tests and development. Interceptors answer
      the real requests and messages of your application, whichever client it uses.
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
      isExperimental: false,
      packages: ['@zimic/http', '@zimic/interceptor'],
      isDevelopmentOnly: true,
      example: { title: 'users.test.ts', code: snippets.httpInterceptor },
    },
    {
      protocol: 'websocket',
      isExperimental: true,
      packages: ['@zimic/ws', '@zimic/interceptor'],
      isDevelopmentOnly: true,
      example: { title: 'chat.test.ts', code: snippets.webSocketInterceptor },
    },
  ],
};

export const packages = [httpPackage, fetchPackage, webSocketPackage, interceptorPackage];
