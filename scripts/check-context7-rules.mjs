// Use this script to check if the rules in `context7.json` fit the length limit of Context7.
//
// Usage:
//   pnpm lint:context7

import fs from 'node:fs';

// Context7 crops longer rules, so agents never see the rest. The limit comes from `rules.items.maxLength` in
// https://context7.com/schema/context7.json.
const MAX_RULE_LENGTH = 255;

const { rules } = JSON.parse(fs.readFileSync(new URL('../context7.json', import.meta.url), 'utf-8'));

const longRules = rules.filter((rule) => rule.length > MAX_RULE_LENGTH);

for (const rule of longRules) {
  console.error(`Rule has ${rule.length} characters, but the limit is ${MAX_RULE_LENGTH}: ${rule}\n`);
}

if (longRules.length > 0) {
  console.error('Some rules in context7.json are too long. Please shorten or split the rules above.');
  process.exitCode = 1;
} else {
  console.log(`All ${rules.length} rules in context7.json fit the limit of ${MAX_RULE_LENGTH} characters.`);
}
