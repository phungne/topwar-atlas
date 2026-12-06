import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import { sharedTypeScriptConfig } from './frontend/eslint.config.js';

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ...sharedTypeScriptConfig,
    files: [...sharedTypeScriptConfig.files, 'public/engine.d.mts'],
  },
  {
    files: ['**/*.ts', 'public/engine.d.mts'],
    languageOptions: {
      globals: globals.node,
      parserOptions: { tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
    },
  },
];
