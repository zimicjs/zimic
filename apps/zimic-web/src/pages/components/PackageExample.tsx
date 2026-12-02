import TabItem from '@theme/TabItem';
import Tabs from '@theme/Tabs';

import { PackageInfo } from './packages';
import { protocolLabels } from './ProtocolLink';
import UsageExample from './UsageExample';

interface Props {
  package: PackageInfo;
}

function PackageExample({ package: packageInfo }: Props) {
  return (
    <div className="min-w-0 text-left">
      {packageInfo.usages.length === 1 ? (
        <UsageExample usage={packageInfo.usages[0]} />
      ) : (
        // The values match the protocol tabs in the docs, so the selection carries across pages.
        <Tabs groupId="protocols">
          {packageInfo.usages.map((usage) => (
            <TabItem
              key={usage.protocol}
              value={usage.protocol}
              label={`${protocolLabels[usage.protocol]}${usage.isExperimental ? ' (experimental)' : ''}`}
            >
              <UsageExample usage={usage} />
            </TabItem>
          ))}
        </Tabs>
      )}
    </div>
  );
}

export default PackageExample;
