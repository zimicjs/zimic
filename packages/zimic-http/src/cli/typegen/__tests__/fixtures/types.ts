import { type typegenFixtures } from './typegenFixtures';

export type TypegenFixtureType = keyof typeof typegenFixtures;

export type TypegenFixtureCaseName = keyof (typeof typegenFixtures)[TypegenFixtureType]['cases'];

interface BaseTypegenFixtureCase {
  input: string;
  extraArguments: string[];
  url?: boolean;
  fileURL?: boolean;
  outputDirectoryExists?: boolean;
}

export type TypegenFixtureCase = BaseTypegenFixtureCase &
  ({ stdout: true; expectedOutput: string } | { stdout?: false; expectedOutput?: string });
