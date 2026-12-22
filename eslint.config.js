import js from '@eslint/js';
import globals from 'globals';
import { PAIR_SECRET, SCREEN_IMPORTS, SCREENS } from './scripts/import-boundaries.mjs';

// A pair's direction is worked out once, in core/protocol.js.
const DIRECTION = {
  selector: 'ConditionalExpression > Literal[value=/^(a2b|b2a)$/]',
  message: 'Use outgoing(pair), incoming(pair) or opposite(direction) from app/js/core/protocol.js.',
};
// The pair-id pattern lives there too. (Twilio SIDs, IS… and CA…, only look similar.)
const PAIR_ID = {
  selector: 'Literal[regex.pattern=/(^|[^A-Z])\\[0-9a-f\\]\\{32\\}/]',
  message: 'Use isPairId() or PAIR_ID_PATTERN from app/js/core/protocol.js.',
};
// Only store.js opens transactions, so every write is atomic and reports failure the same way.
const TRANSACTION = [
  'CallExpression[callee.property.name=/^(transaction|objectStore)$/]',
  'ImportSpecifier[imported.name="openDatabase"]',
].map((selector) => ({ selector, message: 'Use storeTransaction, tableTransaction or ledgerTransaction from app/js/store.js.' }));
// Feature IDs come from disclosures/*.json, through the generated FEATURES constants.
const FEATURE_ID = [
  'CallExpression[callee.object.name=/^(sharing|controls)$/][callee.property.name=/^(mode|allow|run)$/][arguments.0.type="Literal"]',
  'Property[key.name="feature"] > Literal',
  'BinaryExpression[left.property.name="feature"] > Literal',
].map((selector) => ({ selector, message: 'Use FEATURES from app/js/disclosures.js.' }));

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
    files: ['**/*.{js,mjs}'],
    ignores: ['app/js/core/protocol.js'],
    rules: { 'no-restricted-syntax': ['error', DIRECTION] },
  },
  {
    files: ['app/js/**/*.js', 'app/sw.js'],
    ignores: ['app/js/core/protocol.js', '**/*.test.js'],
    rules: { 'no-restricted-syntax': ['error', DIRECTION, PAIR_ID, ...TRANSACTION, ...FEATURE_ID] },
  },
  {
    files: ['app/js/store.js'],
    rules: { 'no-restricted-syntax': ['error', DIRECTION, PAIR_ID, ...FEATURE_ID] },
  },
  {
    // Requests leave the app from one folder, where disclosures/ and consent are checked.
    files: ['app/js/**/*.js'],
    ignores: ['app/js/providers/**', '**/*.test.js'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: 'Only app/js/providers/ may make requests.' }],
      'no-restricted-properties': ['error', ...['globalThis', 'window', 'self'].map((object) => ({ object, property: 'fetch', message: 'Only app/js/providers/ may make requests.' }))],
    },
  },
  {
    files: [SCREENS],
    rules: {
      'no-restricted-imports': SCREEN_IMPORTS,
      'no-restricted-syntax': ['error', DIRECTION, PAIR_ID, ...TRANSACTION, ...FEATURE_ID, PAIR_SECRET],
    },
  },
];
