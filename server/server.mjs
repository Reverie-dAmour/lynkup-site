import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateReply, ProviderError } from './providers/openai-responses.mjs';
import { getClientKey, takeRateLimit, validateChatBody } from './security/limits.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const MAX_BODY = 110_000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function sendJson(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0; const parts = [];
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw Object.assign(new Error('El mensaje supera el tamaño permitido.'), { status: 413 });
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw Object.assign(new Error('El cuerpo de la solicitud no es JSON válido.'), { status: 400 }); }
}

async function serveStatic(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { return sendJson(res, 400, { error: 'Ruta no válida.' }); }
  if (pathname === '/') pathname = '/index.html';
  if (pathname.split('/').some(part => part.startsWith('.') || part === '..')) return sendJson(res, 404, { error: 'No se encontró el recurso.' });
  const absolute = path.resolve(ROOT, `.${pathname}`);
  if (!absolute.startsWith(ROOT + path.sep)) return sendJson(res, 404, { error: 'No se encontró el recurso.' });
  try {
    const stat = await import('node:fs/promises').then(fs => fs.stat(absolute));
    if (!stat.isFile()) return sendJson(res, 404, { error: 'No se encontró el recurso.' });
    const fs = await import('node:fs');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(absolute)] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': path.extname(absolute) === '.html' ? 'no-store' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(absolute).pipe(res);
  } catch { sendJson(res, 404, { error: 'No se encontró el recurso.' }); }
}

export function createServer({ fetchImpl = fetch, env = process.env } = {}) {
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    try {
      if (req.url === '/api/chat' && req.method === 'OPTIONS') {
        const origin = req.headers.origin;
        const allowedOrigin = env.CORS_ORIGIN?.trim();
        if (!origin || !allowedOrigin || origin !== allowedOrigin) return sendJson(res, 403, { error: 'Preflight CORS rechazado. Configura CORS_ORIGIN con el origen exacto del frontend.' });
        res.writeHead(204, { 'Access-Control-Allow-Origin': allowedOrigin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' });
        return res.end();
      }
      if (req.url === '/api/health' && req.method === 'GET') return sendJson(res, 200, { status: 'ok', configured: Boolean(env.OPENAI_API_KEY) });
      if (req.url === '/api/chat') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido.' }, { Allow: 'POST' });
        const origin = req.headers.origin;
        if (origin) {
          let parsed;
          try { parsed = new URL(origin); } catch { return sendJson(res, 403, { error: 'Origen no permitido.' }); }
          const sameOrigin = parsed.host === req.headers.host;
          const configuredCorsOrigin = env.CORS_ORIGIN?.trim();
          if (!['http:', 'https:'].includes(parsed.protocol) || (!sameOrigin && origin !== configuredCorsOrigin)) return sendJson(res, 403, { error: 'Origen no permitido. Si el frontend está en otro dominio, configura CORS_ORIGIN con ese origen exacto.' });
          if (!sameOrigin && configuredCorsOrigin) res.setHeader('Access-Control-Allow-Origin', configuredCorsOrigin);
          if (!sameOrigin) res.setHeader('Vary', 'Origin');
        }
        const limit = takeRateLimit(getClientKey(req));
        if (!limit.allowed) return sendJson(res, 429, { error: 'Alcanzaste el límite temporal de mensajes. Inténtalo más tarde.' }, { 'Retry-After': String(limit.retryAfter) });
        let body;
        try { body = await readBody(req); }
        catch (error) { return sendJson(res, error.status || 400, { error: error.message }); }
        const validated = validateChatBody(body);
        if (validated.error) return sendJson(res, 400, { error: validated.error });
        if (!env.OPENAI_API_KEY) return sendJson(res, 503, { error: 'LYN aún no está configurada. El administrador debe agregar OPENAI_API_KEY al servidor.' });
        const model = /^[a-zA-Z0-9._-]{2,80}$/.test(env.OPENAI_MODEL || '') ? env.OPENAI_MODEL : 'gpt-6-luna';
        try {
          const result = await generateReply({ ...validated.value, apiKey: env.OPENAI_API_KEY, model, fetchImpl });
          return sendJson(res, 200, { text: result.text, module: result.module, suggestions: result.suggestions, citations: result.citations, responseId: result.responseId, model });
        } catch (error) {
          if (error instanceof ProviderError) return sendJson(res, error.status, { error: error.message, ...(error.upstreamStatus ? { upstreamStatus: error.upstreamStatus } : {}) });
          return sendJson(res, 502, { error: 'LYN encontró un problema. Puedes reintentar.' });
        }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 404, { error: 'No se encontró el recurso.' });
      return await serveStatic(req, res);
    } catch {
      if (!res.headersSent) return sendJson(res, 500, { error: 'Ocurrió un error interno. Inténtalo nuevamente.' });
      res.destroy();
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`LYnKUP listo en http://localhost:${port}`);
    if (!process.env.OPENAI_API_KEY) console.warn('LYN sin configurar: falta OPENAI_API_KEY. Copia .env.example a .env y agrega una clave válida.');
    if (process.env.CORS_ORIGIN) console.log(`CORS habilitado para: ${process.env.CORS_ORIGIN}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}
