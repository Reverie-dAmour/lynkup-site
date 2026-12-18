import { collectCitations, getSearchTool } from '../tools/opportunities.mjs';

export class ProviderError extends Error {
  constructor(message, status = 502, upstreamStatus = null) { super(message); this.status = status; this.upstreamStatus = upstreamStatus; }
}

export async function generateReply({ messages, moduleHint, apiKey, model, fetchImpl = fetch }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        instructions: buildInstructions(moduleHint),
        input: messages,
        tools: [getSearchTool()],
        tool_choice: 'auto',
        max_tool_calls: 2,
        max_output_tokens: 1200,
        text: { format: { type: 'json_schema', name: 'lyn_reply', strict: true, schema: {
          type: 'object', additionalProperties: false,
          properties: {
            module: { type: 'string', enum: ['academic', 'skills', 'projects', 'career', 'opportunities', 'planning', 'general'] },
            text: { type: 'string' },
            suggestions: { type: 'array', items: { type: 'string' } }
          }, required: ['module', 'text', 'suggestions']
        } } }
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = typeof data?.error?.message === 'string' ? data.error.message.replace(/[\r\n\s]+/g, ' ').slice(0, 350) : '';
      if (response.status === 401 || response.status === 403) throw new ProviderError(`La API key no es válida o carece de permisos.${detail ? ` Detalle del proveedor: ${detail}` : ''}`, 503, response.status);
      if (response.status === 429) throw new ProviderError(`El proveedor limitó temporalmente la solicitud.${detail ? ` Detalle: ${detail}` : ''}`, 429, response.status);
      throw new ProviderError(`OpenAI respondió HTTP ${response.status}.${detail ? ` Detalle del proveedor: ${detail}` : ' Revisa el modelo y el formato de la solicitud.'}`, 502, response.status);
    }
    const rawText = (data.output ?? []).filter(item => item.type === 'message')
      .flatMap(item => item.content ?? [])
      .filter(part => part.type === 'output_text')
      .map(part => part.text || '').join('\n\n').trim();
    if (!rawText) throw new ProviderError('LYN no recibió una respuesta completa. Puedes intentarlo nuevamente.', 502);
    let parsed;
    try { parsed = JSON.parse(rawText); } catch { throw new ProviderError('LYN no pudo estructurar esta respuesta. Puedes intentarlo nuevamente.', 502); }
    const modules = ['academic', 'skills', 'projects', 'career', 'opportunities', 'planning', 'general'];
    const text = typeof parsed.text === 'string' ? parsed.text.slice(0, 12000) : '';
    if (!text) throw new ProviderError('LYN no recibió una respuesta completa. Puedes intentarlo nuevamente.', 502);
    return { text, module: modules.includes(parsed.module) ? parsed.module : 'general', suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.filter(x => typeof x === 'string').slice(0, 3) : [], citations: collectCitations(data), responseId: data.id ?? null };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error.name === 'AbortError') throw new ProviderError('LYN tardó demasiado en responder. Inténtalo nuevamente.', 504);
    const code = error.cause?.code;
    throw new ProviderError(`No se pudo conectar con el servicio de LYN${code ? ` (${code})` : ''}. Revisa la conexión del servidor con OpenAI e inténtalo de nuevo.`, 502);
  } finally { clearTimeout(timeout); }
}

function buildInstructions(moduleHint) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return instructionsFactory({ moduleHint, today });
}
import { buildInstructions as instructionsFactory } from '../core/coordinator.mjs';
