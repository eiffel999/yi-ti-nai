// 静态文件：/ -> client/，/shared/ -> shared/
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
export async function serveStatic(root, req, res) {
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (path.endsWith('/')) path += 'index.html';
  const shared = path.startsWith('/shared/'), base = join(root, shared ? 'shared' : 'client'), file = normalize(join(base, shared ? path.slice(8) : path));
  if (!file.startsWith(base + sep) || path.includes('\0')) { res.writeHead(403).end(); return; }
  try { const data = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data); }
  catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404'); }
}
