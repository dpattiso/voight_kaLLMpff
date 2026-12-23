import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'logs/', 'voice-cache/', 'voice-samples/', '.voice/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // the game itself runs in the browser
    files: ['src/**/*.ts', 'intro/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    // the API, the build config and the helper scripts run in Node
    files: ['server/**/*.{ts,mjs}', 'scripts/**/*.mjs', 'vite.config.ts', 'intro/vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    rules: {
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
    },
  },
  // formatting is Prettier's job: switch off any lint rule that would argue with it
  prettier,
);
