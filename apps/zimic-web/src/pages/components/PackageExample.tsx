import TabItem from '@theme/TabItem';
import Tabs from '@theme/Tabs';

import { PackageInfo } from './packages';
import { Protocol } from './ProtocolLink';
import UsageExample from './UsageExample';

const protocolLabels: Record<Protocol, string> = {
  http: 'HTTP',
  websocket: 'WebSocket',
};

interface Props {
  package: PackageInfo;
}

function PackageExample({ package: packageInfo }: Props) {
  const [firstUsage] = packageInfo.usages;

  return (
    <div className="min-w-0 text-left">
      {packageInfo.usages.length === 1 ? (
        <UsageExample usage={firstUsage} />
      ) : (
        // The values match the protocol tabs in the docs, so the selection carries across pages.
        <Tabs groupId="protocols">
          {packageInfo.usages.map((usage) => (
            <TabItem key={usage.protocol} value={usage.protocol} label={protocolLabels[usage.protocol]}>
              <UsageExample usage={usage} />
            </TabItem>
          ))}
        </Tabs>
      )}
    </div>
  );
}

export default PackageExample;
