import ExperimentalBadge from './ExperimentalBadge';
import InstallCommand from './InstallCommand';
import { PackageUsage } from './packages';
import Snippet from './Snippet';

interface Props {
  usage: PackageUsage;
}

function UsageExample({ usage }: Props) {
  return (
    <div className="flex flex-col gap-4">
      {usage.isExperimental && (
        <div>
          <ExperimentalBadge />
        </div>
      )}
      <InstallCommand packageNames={usage.packageNames} isDevelopmentOnly={usage.isDevelopmentOnly} />
      <Snippet title={usage.example.title} code={usage.example.code} />
    </div>
  );
}

export default UsageExample;
