// Bug-finding rules only (undefined names, unreachable code, dupes); no style rules.
// Needs eslint, @eslint/js and globals (here: /opt/npm-tools). From the project root:
//   /opt/npm-tools/node_modules/.bin/eslint -c dev-tools/eslint.config.mjs packages/shared apps/client/src apps/client/tests apps/server/src apps/server/tests
const tool = (name, file) => import(name).catch(() => import(`/opt/npm-tools/node_modules/${name}/${file}`)).then(m => m.default);
const js = await tool('@eslint/js', 'src/index.js'), globals = await tool('globals', 'index.js');
export default [{
  files: ['**/*.js', '**/*.mjs'],
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { __pm: 'readonly', ...globals.browser, ...globals.worker, ...globals.node } },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
  rules: { ...js.configs.recommended.rules, 'no-empty': 'off', 'no-control-regex': 'off', 'no-unused-vars': 'off', 'no-useless-assignment': 'off', 'no-cond-assign': 'off', 'no-prototype-builtins': 'off' },
}];
