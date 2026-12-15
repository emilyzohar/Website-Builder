import http from 'node:http';
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const password = process.env.EDITOR_PASSWORD;
if (!password || password.length < 12) throw new Error('Set EDITOR_PASSWORD to at least 12 characters.');
const root = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const dataDir = resolve(process.env.SITE_DATA_DIR || './data');
const dataFile = resolve(dataDir, 'site.json');
await mkdir(dataDir, { recursive: true });
let published = JSON.parse(await readFile(dataFile, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return 'null';
  throw error;
}));
let writing = false;
const sessions = new Map();
let attempts = [];
const digest = value => createHash('sha256').update(value).digest();
const secret = digest(password);
const json = (res, status, value) => res.writeHead(status, {
  'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
}).end(JSON.stringify(value));

async function body(req, limit) {
  if (req.headers['content-type'] !== 'application/json') throw Object.assign(new Error('Expected JSON.'), { status: 415 });
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('The request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); }
  catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }); }
}

function validSite(site) {
  return site && typeof site.name === 'string' && site.name.trim() &&
    typeof site.description === 'string' && typeof site.orcid === 'string' &&
    (!site.orcid || /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(site.orcid)) &&
    ['angular', 'curved'].includes(site.shape) &&
    Array.isArray(site.colors) && site.colors.length === 3 &&
    site.colors.every(color => /^#[\da-f]{6}$/i.test(color)) &&
    Array.isArray(site.sections) && site.sections.length <= 60 &&
    new Set(site.sections.map(section => section?.id)).size === site.sections.length &&
    site.sections.every(section => section && /^[a-z][a-z0-9-]*$/.test(section.id) &&
      typeof section.label === 'string' && typeof section.html === 'string' &&
      ['home', 'page', 'hidden'].includes(section.placement));
}

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.ico': 'image/x-icon'
};

http.createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const now = Date.now();
    if (path === '/api/site' && req.method === 'GET') return json(res, 200, published || { revision: 0, site: null });
    if (path === '/api/login' && req.method === 'POST') {
      attempts = attempts.filter(time => now - time < 60_000);
      if (attempts.length >= 12) return json(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      attempts.push(now);
      const input = await body(req, 4096);
      if (typeof input?.password !== 'string' || !timingSafeEqual(digest(input.password), secret)) {
        return json(res, 401, { error: 'Incorrect password.' });
      }
      for (const [token, expires] of sessions) if (expires <= now) sessions.delete(token);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, now + 2 * 60 * 60 * 1000);
      return json(res, 200, { token });
    }
    if (path === '/api/site' && req.method === 'PUT') {
      const token = req.headers.authorization?.replace(/^Bearer /, '');
      if ((sessions.get(token) || 0) <= now) return json(res, 401, { error: 'Your session expired. Copy any unsaved text before reloading and signing in again.' });
      const input = await body(req, 6 * 1024 * 1024);
      if (!validSite(input?.site)) return json(res, 400, { error: 'Check the name, ORCID, and section settings.' });
      if (writing || input.revision !== (published?.revision || 0)) {
        return json(res, 409, { error: 'Another edit was published. Reload before publishing again.' });
      }
      writing = true;
      try {
        const next = { revision: input.revision + 1, site: input.site };
        await writeFile(dataFile + '.tmp', JSON.stringify(next), { mode: 0o600 });
        await rename(dataFile + '.tmp', dataFile);
        published = next;
        return json(res, 200, { revision: next.revision });
      } finally { writing = false; }
    }
    if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Method not allowed.' });
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    const type = types[extname(file)];
    if (!file.startsWith(root + sep) || !type) return json(res, 404, { error: 'Not found.' });
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
    if (status === 500) console.error(error);
    if (!res.headersSent) json(res, status, { error: status === 500 ? 'Server error.' : status === 404 ? 'Not found.' : error.message });
  }
}).listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => {
  console.log('Portfolio builder is running.');
});
