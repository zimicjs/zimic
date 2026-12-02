import ExperimentalBadge from './ExperimentalBadge';
import { PackageInfo } from './packages';

interface Props {
  package: PackageInfo;
}

function PackageIntro({ package: packageInfo }: Props) {
  return (
    <div className="flex flex-col items-start gap-4 text-left">
      <h3 className="dark:text-white-light mb-0 text-2xl font-bold text-slate-900 md:text-3xl">
        {packageInfo.summary}
        {/* Inline, so the badge does not push the panel down when switching tabs. */}
        {packageInfo.isExperimental && (
          <span className="ml-3 inline-block align-middle">
            <ExperimentalBadge />
          </span>
        )}
      </h3>
      <p className="mb-0 max-w-2xl text-base text-slate-600 dark:text-slate-300">{packageInfo.description}</p>
    </div>
  );
}

export default PackageIntro;
