import Link from '@docusaurus/Link';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import { ReactNode } from 'react';

import useTabGroupSelection from '@/hooks/useTabGroupSelection';

export const protocolLabels = {
  http: 'HTTP',
  websocket: 'WebSocket',
};

export type Protocol = keyof typeof protocolLabels;

export const PROTOCOL_TAB_GROUP_ID = 'protocols';
export const DEFAULT_PROTOCOL: Protocol = 'http';

function isProtocol(value: string | null): value is Protocol {
  return value !== null && Object.hasOwn(protocolLabels, value);
}

interface Props {
  hrefs: Record<Protocol, string>;
  children: ReactNode;
}

function ProtocolLink({ hrefs, children }: Props) {
  const selectedProtocol = useTabGroupSelection(PROTOCOL_TAB_GROUP_ID);
  const brokenLinks = useBrokenLinks();

  // The static build renders only the default protocol, so the other links would skip the broken link check.
  for (const href of Object.values(hrefs)) {
    brokenLinks.collectLink(href);
  }

  return <Link href={hrefs[isProtocol(selectedProtocol) ? selectedProtocol : DEFAULT_PROTOCOL]}>{children}</Link>;
}

export default ProtocolLink;
