import Link from '@docusaurus/Link';
import { useStorageSlot } from '@docusaurus/theme-common';
import { ReactNode } from 'react';

export type Protocol = 'http' | 'websocket';

interface Props {
  hrefs: Record<Protocol, string>;
  children: ReactNode;
}

/** Links to the page of the protocol last selected in the `protocols` tabs, or HTTP when there is none. */
function ProtocolLink({ hrefs, children }: Props) {
  // The docs save the selected tab of each `<Tabs groupId>` under this key.
  const [selectedProtocol] = useStorageSlot('docusaurus.tab.protocols');

  return <Link href={selectedProtocol === 'websocket' ? hrefs.websocket : hrefs.http}>{children}</Link>;
}

export default ProtocolLink;
