import TabItem from '@theme/TabItem';
import Tabs from '@theme/Tabs';

import InstallCommand from './InstallCommand';
import { PackageInfo, PackageUsage } from './packages';
import { Protocol } from './ProtocolLink';
import Snippet from './Snippet';

const protocolLabels: Record<Protocol, string> = {
  http: 'HTTP',
  websocket: 'WebSocket',
};

function UsageExample({ usage }: { usage: PackageUsage }) {
  return (
    <div className="flex flex-col gap-4">
      <InstallCommand packages={usage.packages} isDevelopmentOnly={usage.isDevelopmentOnly} />
      <Snippet title={usage.example.title} code={usage.example.code} />
    </div>
  );
}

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
