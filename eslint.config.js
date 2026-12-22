import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['app/vendor/**', '**/.*'] },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest', sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, crypto: 'readonly', structuredClone: 'readonly' },
    },
    rules: {
      ...js.configs.recommended.rules,
      // Preserve the existing rule policy during the security dependency upgrade.
      'no-extra-semi': 'error',
      'no-inner-declarations': ['error', 'functions', { blockScopedFunctions: 'disallow' }],
      'no-mixed-spaces-and-tabs': 'error',
      'no-new-symbol': 'error',
      'no-constant-binary-expression': 'off',
      'no-empty-static-block': 'off',
      'no-new-native-nonconstructor': 'off',
      'no-unassigned-vars': 'off',
      'no-unused-private-class-members': 'off',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_', caughtErrors: 'none', caughtErrorsIgnorePattern: '^_' }],
    },
  },
  {
    // A pair's direction is worked out once, in core/protocol.js.
    files: ['**/*.{js,mjs}'],
    ignores: ['app/js/core/protocol.js'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'ConditionalExpression > Literal[value=/^(a2b|b2a)$/]',
        message: 'Use outgoing(pair), incoming(pair) or opposite(direction) from app/js/core/protocol.js.',
      }],
    },
  },
];
