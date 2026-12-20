// Serves the client straight from source without Vite or node_modules (for screenshot
// checks where installs aren't possible): apps/client as-is, @port-meridian/shared/* rewritten
// to packages/shared/src/*.js (also inside the far worker, where import maps don't reach) and
// import.meta.env neutralised. Usage: node dev-tools/serve-src.mjs . [port=5199]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2]), port = +(process.argv[3] || 5199);
const client = path.join(root, 'apps/client'), shared = path.join(root, 'packages/shared/src');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function rewrite(src) {
  return src
    .replace(/(['"])@port-meridian\/shared\/([\w-]+)\1/g, (m, q, n) => `${q}/shared/${n}.js${q}`)
    .replace(/(['"])@port-meridian\/shared\1/g, (m, q) => `${q}/shared/index.js${q}`)
    .replace(/import\.meta\.env/g, '({})');
}
http.createServer((req, res) => {
  let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file;
  if (u.startsWith('/shared/')) file = path.join(shared, u.slice(8));
  else file = path.join(client, u === '/' ? 'index.html' : u);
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
