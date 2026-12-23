/**
 * Prints a Markdown report comparing the minified and gzipped size of each public entry point in two built checkouts.
 *
 * Usage: node createBundleSizeReport.mjs <base-directory> <head-directory> <base-commit> <head-commit>
 */

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { gzipSync } from 'zlib';

const PUBLIC_PACKAGE_DIRECTORIES = ['zimic-http', 'zimic-fetch', 'zimic-ws', 'zimic-interceptor'];

// Both checkouts are measured with the same tsup, so that differences come from the built files, not the measurement.
const TSUP_FILE = path.resolve(import.meta.dirname, '../../../packages/zimic-http/node_modules/.bin/tsup');

const STATUS_ICONS = {
  larger: '▲',
  smaller: '▼',
  added: '✚',
  removed: '✖',
  unchanged: '●',
};

const execFileAsync = promisify(execFile);

async function bundleEntryPoint(packageDirectory, entryFile) {
  const outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'zimic-bundle-size-'));

  try {
    // The explicit target keeps the published syntax. By default, tsup would transpile it again based on tsconfig.json.
    const bundleOptions = ['--no-config', '--format', 'esm', '--platform', 'node', '--target', 'esnext'];
    // Without splitting, the bundle includes the chunks that the entry point shares with others.
    const sizeOptions = ['--minify', '--treeshake', '--no-splitting'];

    await execFileAsync(
      TSUP_FILE,
      [entryFile, ...bundleOptions, ...sizeOptions, '--out-dir', outputDirectory, '--silent'],
      { cwd: packageDirectory },
    );

    const [bundleFileName] = await fs.readdir(outputDirectory);
    return await fs.readFile(path.join(outputDirectory, bundleFileName));
  } finally {
    await fs.rm(outputDirectory, { recursive: true, force: true });
  }
}

async function measureEntryPoints(repositoryDirectory) {
  const gzippedSizes = new Map();

  for (const packageDirectoryName of PUBLIC_PACKAGE_DIRECTORIES) {
    const packageDirectory = path.join(repositoryDirectory, 'packages', packageDirectoryName);

    // A package can exist in only one of the compared checkouts.
    if (!existsSync(packageDirectory)) {
      continue;
    }

    const packageManifest = JSON.parse(await fs.readFile(path.join(packageDirectory, 'package.json'), 'utf-8'));

    const entryPoints = await Promise.all(
      Object.entries(packageManifest.exports)
        .filter(([exportPath]) => exportPath !== './package.json')
        .map(async ([exportPath, exportConditions]) => ({
          name: path.posix.join(packageManifest.name, exportPath),
          bundle: await bundleEntryPoint(packageDirectory, exportConditions.import),
        })),
    );

    for (const { name, bundle } of entryPoints) {
      const isTypeOnly = bundle.length === 0;

      if (!isTypeOnly) {
        gzippedSizes.set(name, gzipSync(bundle).length);
      }
    }
  }

  return gzippedSizes;
}

function formatSize(bytes) {
  return bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(2)} kB`;
}

function getStatus(baseSize, headSize) {
  if (baseSize === undefined) {
    return 'added';
  }
  if (headSize === undefined) {
    return 'removed';
  }
  if (headSize === baseSize) {
    return 'unchanged';
  }
  return headSize > baseSize ? 'larger' : 'smaller';
}

function formatChange({ baseSize, headSize, status }) {
  if (status === 'added' || status === 'removed') {
    return '-';
  }
  if (status === 'unchanged') {
    return `${STATUS_ICONS.unchanged} No change`;
  }

  const sign = status === 'larger' ? '+' : '-';
  const difference = Math.abs(headSize - baseSize);
  const percentage = ((difference / baseSize) * 100).toFixed(1);

  return `${STATUS_ICONS[status]} **${sign}${formatSize(difference)}** (${sign}${percentage}%)`;
}

function formatRow(entryPoint) {
  const columns = [
    `\`${entryPoint.name}\``,
    entryPoint.baseSize === undefined ? '-' : formatSize(entryPoint.baseSize),
    entryPoint.headSize === undefined ? '-' : formatSize(entryPoint.headSize),
    formatChange(entryPoint),
  ];

  return `| ${columns.join(' | ')} |`;
}

function formatPackageTable([packageName, entryPoints]) {
  return [
    `#### \`${packageName}\``,
    '',
    '| Entry point | Before | After | Change |',
    '| :-- | --: | --: | :-- |',
    ...entryPoints.map(formatRow),
    '',
  ];
}

function getHighlight(entryPoints) {
  const statuses = new Set(entryPoints.map(({ status }) => status));

  if (statuses.has('larger')) {
    return { alertType: 'WARNING', title: 'Bundle size increased' };
  }
  if (statuses.has('smaller')) {
    return { alertType: 'TIP', title: 'Bundle size decreased' };
  }
  if (statuses.has('added') || statuses.has('removed')) {
    return { alertType: 'NOTE', title: 'Entry points added or removed' };
  }
  return { alertType: 'NOTE', title: 'No change in bundle size' };
}

function formatStatusCounts(entryPoints) {
  return Object.entries(STATUS_ICONS)
    .map(([status, icon]) => ({ status, icon, count: entryPoints.filter((entry) => entry.status === status).length }))
    .filter(({ count }) => count > 0)
    .map(({ status, icon, count }) => `${icon} **${count}** ${status}`)
    .join(' &nbsp;·&nbsp; ');
}

const [baseDirectory, headDirectory, baseCommit, headCommit] = process.argv.slice(2);

const baseSizes = await measureEntryPoints(baseDirectory);
const headSizes = await measureEntryPoints(headDirectory);

const entryPoints = Array.from(new Set([...headSizes.keys(), ...baseSizes.keys()]), (name) => {
  const baseSize = baseSizes.get(name);
  const headSize = headSizes.get(name);
  return { name, baseSize, headSize, status: getStatus(baseSize, headSize) };
});

const entryPointsByPackage = Object.groupBy(entryPoints, ({ name }) => name.split('/').slice(0, 2).join('/'));

const highlight = getHighlight(entryPoints);

const report = [
  '## 📦 Bundle size',
  '',
  `> [!${highlight.alertType}]`,
  `> **${highlight.title}**`,
  '>',
  `> ${formatStatusCounts(entryPoints)}`,
  '',
  ...Object.entries(entryPointsByPackage).flatMap(formatPackageTable),
  '<details>',
  '<summary>How sizes are compared</summary>',
  '',
  `- **Before** is the base branch at ${baseCommit}.`,
  `- **After** is this pull request at ${headCommit}, merged into the base branch.`,
  '- Both versions are built with turbo. Each public entry point is then bundled with the internal code it imports, minified with tsup, and gzipped.',
  '- Only the ESM output is measured.',
  '- Dependencies and peer dependencies are not included, so their size and upgrades do not appear here.',
  '- Entry points that export only types are hidden, because they have no runtime code.',
  '- A `-` means that the entry point does not exist in that version.',
  '',
  '</details>',
];

console.log(report.join('\n'));
