// GATEWAY local que imita a Kong (la puerta de entrada de Supabase) en un solo puerto:
//   /rest/v1/*       → PostgREST REAL           (exige `apikey` firmada, como Kong)
//   /auth/v1/*       → emulador de GoTrue (gotrue.mjs)
//   /functions/v1/N  → servidor Deno REAL de la función N
//   /realtime/v1/*   → NO emulado: 404 (la app cae en su sondeo de 5 s)
// Se ejecuta como proceso aparte; la configuración llega en la variable STACK_GATEWAY_CONFIG (JSON).
import http from 'node:http';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createGoTrue, verifyJwt } from './gotrue.mjs';

const cfg = JSON.parse(process.env.STACK_GATEWAY_CONFIG ?? '{}');
const { Pool } = createRequire(`${cfg.stackHome}/package.json`)('pg');
const pool = new Pool({ connectionString: cfg.pgUrl, max: 4 });
const gotrue = createGoTrue({ pool, jwtSecret: cfg.jwtSecret, issuer: `http://127.0.0.1:${cfg.port}/auth/v1` });
const logFd = fs.openSync(cfg.logFile, 'a');
const log = (o) => fs.writeSync(logFd, JSON.stringify({ t: new Date().toISOString(), ...o }) + '\n');

const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range,content-type,x-supabase-api-version', 'access-control-max-age': '600',
};
const send = (res, status, body, extra = {}) => {
  const data = body == null ? '' : JSON.stringify(body);
  res.writeHead(status, { ...CORS, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...extra }); res.end(data);
};
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > 2e6) { reject(new Error('cuerpo demasiado grande')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); req.on('error', reject);
});

function proxy(req, res, port, path) {
  const headers = { ...req.headers, host: `127.0.0.1:${port}` };
  const up = http.request({ host: '127.0.0.1', port, method: req.method, path, headers }, (r) => {
    const h = { ...r.headers }; for (const [k, v] of Object.entries(CORS)) if (!(k in h)) h[k] = v;
    res.writeHead(r.statusCode ?? 502, h); r.pipe(res);
  });
  up.on('error', (e) => send(res, 502, { message: `El servicio local no responde (${e.code ?? e.message})` }));
  req.pipe(up);
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now(); const url = new URL(req.url ?? '/', 'http://x'); const p = url.pathname;
  res.on('finish', () => log({ ms: Date.now() - t0, method: req.method, path: p, status: res.statusCode }));
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...CORS, 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*' }); return res.end(); }
    if (p === '/_stack/health') return send(res, 200, { ok: true, gateway: cfg.port, postgrest: cfg.postgrestPort, functions: cfg.functions });

    if (p.startsWith('/rest/v1') || p.startsWith('/auth/v1')) { // Kong: apikey obligatoria y firmada (anon o service_role)
      const key = req.headers.apikey ?? url.searchParams.get('apikey');
      if (!key) return send(res, 401, { message: 'No API key found in request', hint: 'No `apikey` request header or url param was found.' });
      const c = verifyJwt(key, cfg.jwtSecret);
      if (!c || !['anon', 'service_role'].includes(c.role)) return send(res, 401, { message: 'Invalid authentication credentials' });
      if (!req.headers.authorization) req.headers.authorization = `Bearer ${key}`;
    }
    if (p.startsWith('/rest/v1')) return proxy(req, res, cfg.postgrestPort, (p.slice('/rest/v1'.length) || '/') + url.search);
    if (p.startsWith('/auth/v1')) {
      const raw = req.method === 'GET' || req.method === 'HEAD' ? '' : await readBody(req);
      let body = {}; if (raw) { try { body = JSON.parse(raw); } catch { return send(res, 400, { code: 400, error_code: 'bad_json', msg: 'Cuerpo no es JSON' }); } }
      const r = await gotrue.handle({ method: req.method, path: p.slice('/auth/v1'.length) || '/', query: url.searchParams, headers: req.headers, body });
      return r.status === 204 ? (res.writeHead(204, CORS), res.end()) : send(res, r.status, r.body, { 'x-supabase-api-version': '2024-01-01' });
    }
    const fn = /^\/functions\/v1\/([A-Za-z0-9_-]+)(\/.*)?$/.exec(p);
    if (fn) {
      const port = cfg.functions[fn[1]];
      if (!port) return send(res, 404, { code: 'NOT_FOUND', message: 'Requested function was not found' });
      return proxy(req, res, port, (fn[2] ?? '/') + url.search);
    }
    return send(res, 404, { message: `Ruta no emulada: ${p}` }); // /realtime/v1, /storage/v1…
  } catch (e) {
    log({ error: String(e?.stack ?? e) }); if (!res.headersSent) send(res, 500, { message: String(e?.message ?? e) }); else res.end();
  }
});
server.on('upgrade', (req, socket) => { log({ method: 'UPGRADE', path: req.url, status: 404 }); socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); });
server.listen(cfg.port, '127.0.0.1', () => log({ event: 'listening', port: cfg.port }));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { server.close(); pool.end().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); });
