import type { Plugin } from 'vitest/config';

const TYPE_TEST_PATTERN = '**/*.types.test.ts';

/** Counts test files in the coverage, except type tests (`*.types.test.ts`). */
export const countTestFilesInCoverage: Plugin = {
  name: 'count-test-files-in-coverage',

  configureVitest({ vitest, project }) {
    const { coverage } = vitest.config;

    // Vitest always excludes the test files of each project from the coverage and has no option to count them.
    const testPatterns = [...vitest.config.include, ...project.config.include];
    const excludeWithoutTestFiles = coverage.exclude.filter((pattern) => !testPatterns.includes(pattern));

    // All projects share the same exclusion list, so an earlier project may have already removed the same patterns.
    const isExclusionAlreadyProcessed = coverage.exclude.includes(TYPE_TEST_PATTERN);

    if (!isExclusionAlreadyProcessed && excludeWithoutTestFiles.length === coverage.exclude.length) {
      throw new Error(
        `Could not count the test files of project '${project.name}' in the coverage: ` +
          'Vitest did not add their patterns to `coverage.exclude`.',
      );
    }

    coverage.exclude = [...excludeWithoutTestFiles, TYPE_TEST_PATTERN];
  },
};
