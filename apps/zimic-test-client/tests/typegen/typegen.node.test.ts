import { runCommand } from '@zimic/utils/process';
import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, it } from 'vitest';

import { checkTypes, lint } from '@tests/utils/linting';

/* istanbul ignore next -- @preserve
 * Ignoring because each test run covers either the CI or the local value. */
const retryCount = process.env.CI === 'true' ? 1 : 0;

async function normalizeStripeTypes(generatedFilePath: string) {
  const output = await fs.promises.readFile(generatedFilePath, 'utf-8');

  const normalizedOutput = output
    .replace(
      /Get(.+): HttpSchema\.Method<{\n    request: {\n([^]*?)body\?: Record<string, any>;/g,
      'Get$1: HttpSchema.Method<{\n    request: {\n$2',
    )
    .replace(
      /PostFiles: HttpSchema.Method<{\n    request: {\n([^]*?)(\s*)body: HttpFormData<{/g,
      'PostFiles: HttpSchema.Method<{\n    request: {\n$1' +
        '$2// @ts-expect-error Form data should not contain object values.\n$2body: HttpFormData<{',
    );

  await fs.promises.writeFile(generatedFilePath, normalizedOutput);
}

describe('Typegen', () => {
  const generatedDirectory = path.join(__dirname, 'generated');
  const tsconfigFilePath = path.join(generatedDirectory, 'tsconfig.json');
  const eslintConfigFilePath = path.join(generatedDirectory, 'eslint.config.mjs');

  beforeAll(async () => {
    const generatedFileNames = await fs.promises.readdir(generatedDirectory);
    const generatedTypeScriptFileNames = generatedFileNames.filter((fileName) => fileName.endsWith('.ts'));

    await Promise.all(
      generatedTypeScriptFileNames.map(
        /* istanbul ignore next
         * If there are no generated TypeScript files yet, this function won't run. */
        async (fileName) => {
          const filePath = path.join(generatedDirectory, fileName);
          await fs.promises.unlink(filePath);
        },
      ),
    );
  });

  afterAll(async () => {
    const typesCheckPromise = checkTypes(tsconfigFilePath);
    const lintPromise = lint(path.join(generatedDirectory, '*.ts'), eslintConfigFilePath);

    await Promise.all([typesCheckPromise, lintPromise]);
  }, 60 * 1000);

  describe('OpenAPI', { timeout: 60 * 1000 }, () => {
    it.concurrent.each([
      {
        input:
          'https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.yaml',
        serviceName: 'GitHub',
        outputFileName: 'github-3.0.openapi.ts',
      },
      {
        input:
          'https://raw.githubusercontent.com/github/rest-api-description/main/descriptions-next/api.github.com/api.github.com.yaml',
        serviceName: 'GitHub',
        outputFileName: 'github-3.1.openapi.ts',
      },
      {
        input: 'https://raw.githubusercontent.com/stripe/openapi/master/openapi/spec3.yaml',
        serviceName: 'Stripe',
        outputFileName: 'stripe-3.0.openapi.ts',
      },
      {
        input:
          'https://raw.githubusercontent.com/googlemaps/openapi-specification/ef437434d55ad2d988c0fc8c0b3d14fe2dcb7441/dist/google-maps-platform-openapi3.json',
        serviceName: 'GoogleMaps',
        outputFileName: 'google-maps-3.0.openapi.ts',
      },
      {
        input: 'https://router.hereapi.com/v8/openapi',
        serviceName: 'HereRouting',
        outputFileName: 'here-routing-3.0.openapi.ts',
      },
    ])(
      'should correctly generate types from $serviceName OpenAPI schema to $outputFileName',
      { retry: retryCount },
      async ({ input, serviceName, outputFileName }) => {
        const generatedFilePath = path.join(generatedDirectory, outputFileName);

        await runCommand(
          'pnpm',
          ['zimic-http', 'typegen', 'openapi', input, '--output', generatedFilePath, '--service-name', serviceName],
          { stdio: ['ignore', 'ignore', 'inherit'] },
        );

        if (serviceName === 'Stripe') {
          await normalizeStripeTypes(generatedFilePath);
        }
      },
    );
  });
});
