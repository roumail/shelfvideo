import playwright from 'eslint-plugin-playwright';

export default [
  {
    files: ['test/**/*.js'],
    ...playwright.configs['flat/recommended'],
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-skipped-test': 'off',
      'playwright/expect-expect': 'off',
    },
  },
];
