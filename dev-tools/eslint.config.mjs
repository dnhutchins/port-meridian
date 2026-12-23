// Bug-finding rules only (undefined names, unreachable code, dupes); no style rules.
// Needs eslint, @eslint/js and globals: the root package's dev dependencies since v22.11 (`npm ci`; else /opt/npm-tools).
// From the project root: npm run lint (npm run check runs it first).
const tool = (name, file) => import(name).catch(() => import(`/opt/npm-tools/node_modules/${name}/${file}`)).then(m => m.default);
const js = await tool('@eslint/js', 'src/index.js'), globals = await tool('globals', 'index.js');
export default [{
  files: ['**/*.js', '**/*.mjs'],
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { __pm: 'readonly', ...globals.browser, ...globals.worker, ...globals.node } },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
  rules: { ...js.configs.recommended.rules, 'no-empty': 'off', 'no-control-regex': 'off', 'no-unused-vars': 'off', 'no-useless-assignment': 'off', 'no-cond-assign': 'off', 'no-prototype-builtins': 'off' },
},
// (one row for each folder: a later row for the same file would replace the earlier one)
// (v23.3, docs/CARTRIDGE-DESIGN.md) who may import whom: cartridges the kits and the engine, kits the engine, the engine neither
...[
  { files: ['apps/client/src/**'], ignores: ['apps/client/src/main.js', 'apps/client/src/far-worker.js'], no: '^#kits|packages/kits|cartridges', why: 'The engine knows no kit and no cartridge: ask `cart` for it.' },
  { files: ['packages/engine/src/**'], ignores: [], no: '^#kits|packages/kits|cartridges|apps/client', why: 'The engine\'s rules know no kit, no cartridge and no page.' },
  { files: ['packages/kits/src/**'], ignores: [], no: 'cartridges|apps/client', why: 'A kit holds rules and no content, and takes the page from `game`: let the cartridge pass it in.' },
  { files: ['cartridges/**', 'docs/example-cartridge/**'], ignores: ['**/tests/**'], no: 'apps/client', why: 'That is the engine\'s page: take it from `game`.' }
].map(({ files, ignores, no, why }) => ({ files, ignores, rules: { 'no-restricted-syntax': ['error', ...['ImportDeclaration', 'ImportExpression', 'ExportNamedDeclaration', 'ExportAllDeclaration'].map(t => ({ selector: `${t}[source.value=/${no.replaceAll('/', '\\u002F')}/]`, message: why }))] } }))];
