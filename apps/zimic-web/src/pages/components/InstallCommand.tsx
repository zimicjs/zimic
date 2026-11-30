import { useStorageSlot } from '@docusaurus/theme-common';

import Snippet from './Snippet';

const packageManagers = {
  npm: { command: 'npm install', developmentFlag: '--save-dev' },
  pnpm: { command: 'pnpm add', developmentFlag: '--dev' },
  yarn: { command: 'yarn add', developmentFlag: '--dev' },
};

type PackageManagerName = keyof typeof packageManagers;

function isPackageManagerName(name: string | null): name is PackageManagerName {
  return name !== null && Object.hasOwn(packageManagers, name);
}

interface Props {
  packages: string[];
  isDevelopmentOnly?: boolean;
}

function InstallCommand({ packages, isDevelopmentOnly }: Props) {
  // The docs save the selected tab of each `<Tabs groupId>` under this key.
  const [packageManagerName] = useStorageSlot('docusaurus.tab.package-managers');
  const packageManager = packageManagers[isPackageManagerName(packageManagerName) ? packageManagerName : 'npm'];

  return (
    <Snippet
      language="bash"
      code={[packageManager.command, ...packages, isDevelopmentOnly && packageManager.developmentFlag]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export default InstallCommand;
