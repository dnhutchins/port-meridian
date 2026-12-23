// #engine, #kits and #cartridges for the client's tests (v23.3). In packages/ and cartridges/ Node reads them from the root
// package.json by itself; apps/client has a package.json of its own, which may not point outside it (Vite has aliases).
// Import this before a module of ../src that uses one.
import { register } from 'node:module';
const root = new URL('../../../', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  const m = /^#(engine|kits)(?:\\/(.+))?$/.exec(s);
  return next(m ? ${JSON.stringify(root)} + 'packages/' + m[1] + '/src/' + (m[2] || 'index') + '.js' : s === '#cartridges' ? ${JSON.stringify(root)} + 'cartridges/index.js' : s, c); }`));
