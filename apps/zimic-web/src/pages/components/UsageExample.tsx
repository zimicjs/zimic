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
      <InstallCommand packageNames={usage.packageNames} isDevelopmentOnly={usage.isDevelopmentOnly} />
      <Snippet
        title={
          usage.isExperimental ? (
            // In the title bar, so the badge does not push the panel down when switching tabs.
            <span className="flex items-center justify-between gap-3">
              {usage.example.title}
              <span className="-my-1">
                <ExperimentalBadge />
              </span>
            </span>
          ) : (
            usage.example.title
          )
        }
        code={usage.example.code}
      />
    </div>
  );
}

export default UsageExample;
