import json from '@eslint/json';

export default [
  {
    files: ['context7.json'],
    plugins: { json },
    language: 'json/json',
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          // The limit comes from `rules.items.maxLength` in https://context7.com/schema/context7.json.
          selector: 'Member[name.value="rules"] > Array > Element > String[value=/.{256}/]',
          message: 'Context7 crops rules longer than 255 characters. Shorten or split this rule.',
        },
      ],
    },
  },
];
