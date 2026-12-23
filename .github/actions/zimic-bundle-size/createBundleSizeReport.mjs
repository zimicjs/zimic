/**
 * Prints a Markdown table comparing the minified and gzipped size of each public entry point in two built checkouts.
 *
 * Usage: node createBundleSizeReport.mjs <base-directory> <head-directory>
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

function formatChange(baseSize, headSize) {
  const difference = headSize - baseSize;

  if (difference === 0) {
    return 'No change';
  }

  const [icon, sign] = difference > 0 ? ['▲', '+'] : ['▼', '-'];
  const absoluteDifference = Math.abs(difference);
  const percentage = ((absoluteDifference / baseSize) * 100).toFixed(1);

  return `${icon} ${sign}${formatSize(absoluteDifference)} (${sign}${percentage}%)`;
}

function formatRow(entryPointName, baseSize, headSize) {
  const existsInBoth = baseSize !== undefined && headSize !== undefined;

  const columns = [
    `\`${entryPointName}\``,
    baseSize === undefined ? '-' : formatSize(baseSize),
    headSize === undefined ? '-' : formatSize(headSize),
    existsInBoth ? formatChange(baseSize, headSize) : '-',
  ];

  return `| ${columns.join(' | ')} |`;
}

const [baseDirectory, headDirectory] = process.argv.slice(2);

const baseSizes = await measureEntryPoints(baseDirectory);
const headSizes = await measureEntryPoints(headDirectory);
const entryPointNames = new Set([...headSizes.keys(), ...baseSizes.keys()]);

const report = [
  '### Bundle size',
  '',
  '| Entry point | Before | After | Change |',
  '| --- | ---: | ---: | ---: |',
  ...Array.from(entryPointNames, (name) => formatRow(name, baseSizes.get(name), headSizes.get(name))),
  '',
  'ESM bundles, minified and gzipped, without dependencies.',
];

console.log(report.join('\n'));
