import useTabGroupSelection from '@/hooks/useTabGroupSelection';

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
  packageNames: string[];
  isDevelopmentOnly?: boolean;
}

function InstallCommand({ packageNames, isDevelopmentOnly }: Props) {
  const packageManagerName = useTabGroupSelection('package-managers');
  const packageManager = packageManagers[isPackageManagerName(packageManagerName) ? packageManagerName : 'npm'];

  return (
    <Snippet
      language="bash"
      code={[packageManager.command, ...packageNames, isDevelopmentOnly && packageManager.developmentFlag]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export default InstallCommand;
