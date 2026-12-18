const WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 600_000);
const MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX || 12);
const buckets = new Map();

export function getClientKey(req) {
  const hops = Math.max(0, Number(process.env.TRUST_PROXY_HOPS || 0));
  if (hops > 0) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
    if (forwarded.length >= hops) return forwarded[Math.max(0, forwarded.length - hops)];
  }
  return req.socket.remoteAddress || 'unknown';
}

export function takeRateLimit(key, now = Date.now()) {
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start >= WINDOW_MS) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 5000) for (const [id, value] of buckets) if (now - value.start > WINDOW_MS) buckets.delete(id);
    return { allowed: true, remaining: MAX_REQUESTS - 1, retryAfter: 0 };
  }
  bucket.count += 1;
  return { allowed: bucket.count <= MAX_REQUESTS, remaining: Math.max(0, MAX_REQUESTS - bucket.count), retryAfter: Math.ceil((bucket.start + WINDOW_MS - now) / 1000) };
}

export function validateChatBody(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.messages)) return { error: 'Envía una conversación válida.' };
  if (body.messages.length < 1 || body.messages.length > 20) return { error: 'La conversación debe contener entre 1 y 20 mensajes recientes.' };
  const messages = [];
  for (const item of body.messages) {
    if (!item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string') return { error: 'Hay un mensaje con formato no válido.' };
    const content = item.content.trim();
    if (!content || content.length > 5000) return { error: 'Cada mensaje debe tener texto y no superar 5.000 caracteres.' };
    messages.push({ role: item.role, content });
  }
  if (messages.at(-1).role !== 'user') return { error: 'El último mensaje debe ser una consulta del usuario.' };
  const hints = ['auto', 'academic', 'skills', 'projects', 'career', 'opportunities', 'planning'];
  const moduleHint = hints.includes(body.moduleHint) ? body.moduleHint : 'auto';
  return { value: { messages, moduleHint } };
}
