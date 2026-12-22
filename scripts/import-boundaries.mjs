/**
 * What screens may not do. eslint.config.js uses these rules for every file in app/js/screens/.
 * Screens show things: storage, providers and pair keys belong to the app modules in app/js/.
 */
export const SCREENS = 'app/js/screens/**/*.js';

export const SCREEN_IMPORTS = ['error', { patterns: [{
  group: ['**/store.js', '**/providers/**'],
  message: 'Screens may not import storage or providers. Put the logic in an app module and import that.',
}] }];

export const PAIR_SECRET = {
  selector: 'MemberExpression[property.name="secret"]',
  message: 'Screens may not handle a pair\'s secret. Use app/js/checks.js, pairing.js or link-proofs.js.',
};
