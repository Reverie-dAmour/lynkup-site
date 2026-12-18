/* Adaptador de búsqueda: Responses API aloja web_search hoy; esta interfaz permite cambiarlo luego. */
export function getSearchTool() {
  return { type: 'web_search' };
}

export function collectCitations(response) {
  const citations = [];
  for (const item of response?.output ?? []) {
    if (item.type !== 'message') continue;
    for (const part of item.content ?? []) {
      for (const annotation of part.annotations ?? []) {
        if (annotation.type !== 'url_citation' || !annotation.url) continue;
        try {
          const url = new URL(annotation.url);
          if (url.protocol !== 'https:') continue;
          const key = url.href;
          if (!citations.some(entry => entry.url === key)) citations.push({
            title: String(annotation.title || url.hostname).slice(0, 180),
            url: key,
            domain: url.hostname
          });
        } catch { /* Descarta URLs malformadas provenientes del proveedor. */ }
      }
    }
  }
  return citations.slice(0, 8);
}
