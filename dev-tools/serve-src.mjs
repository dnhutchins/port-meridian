// Serves the client straight from source without Vite or node_modules (for screenshot checks where installs aren't
// possible): apps/client as-is, and packages/ and cartridges/ at their own paths. `#engine/x`, `#kits/x` and `#cartridges` are
// rewritten to those paths (also inside the far worker, where import maps don't reach) and import.meta.env is neutralised.
// (v23.3: a tree older than that needs its own copy of this script.)  Usage: node dev-tools/serve-src.mjs . [port=5199]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2]), port = +(process.argv[3] || 5199);
const client = path.join(root, 'apps/client');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function rewrite(src) {
  return src
    .replace(/(['"])#(engine|kits)\/([\w/-]+)\1/g, (m, q, p, n) => `${q}/packages/${p}/src/${n}.js${q}`)
    .replace(/(['"])#engine\1/g, (m, q) => `${q}/packages/engine/src/index.js${q}`)
    .replace(/(['"])#cartridges\1/g, (m, q) => `${q}/cartridges/index.js${q}`)
    .replace(/import\.meta\.env/g, '({})');
}
http.createServer((req, res) => {
  let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = /^\/(packages|cartridges)\//.test(u) ? path.join(root, u) : path.join(client, u === '/' ? 'index.html' : u);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const pub = path.join(client, 'public', u);
    if (pub.startsWith(client) && fs.existsSync(pub) && !fs.statSync(pub).isDirectory()) file = pub; else { res.writeHead(404); res.end('nf'); return; }
  }
  const ext = path.extname(file);
  let body = fs.readFileSync(file);
  if (ext === '.js' || ext === '.mjs') body = rewrite(body.toString());
  res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(body);
}).listen(port, () => console.log('serving', root, 'on', port));
