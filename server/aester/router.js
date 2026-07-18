function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function looksLikeCalculation(text) {
  const clean = String(text || '').trim();
  return /^[\d\s+\-*/().,%]+$/.test(clean) && /[+\-*/%]/.test(clean);
}

function after(text, pattern) {
  const match = String(text || '').match(pattern);
  return match ? match[1].trim(' .:-') : '';
}

export function routeMessage(text) {
  const clean = String(text || '').trim();
  const lowered = fold(clean);

  if (looksLikeCalculation(clean)) return { kind: 'calculate', payload: clean, confidence: 0.96, data: { expression: clean } };
  if (/\b(que recuerdas|muestrame tu memoria|mostrar memoria|ver memoria)\b/.test(lowered)) return { kind: 'memory_show', payload: clean, confidence: 0.9, data: {} };
  if (/\b(busca en memoria|memoria sobre|recuerdos sobre)\b/.test(lowered)) return { kind: 'memory_search', payload: clean, confidence: 0.88, data: { query: clean } };
  if (/\b(recuerda|no olvides|prefiero|me gusta|quiero que recuerdes)\b/.test(lowered)) return { kind: 'memory_remember', payload: clean, confidence: 0.9, data: {} };
  if (/\b(decision importante|guarda esta decision|guardemos esta decision)\b/.test(lowered)) return { kind: 'memory_save_decision', payload: clean, confidence: 0.9, data: {} };

  if (/\b(lista|listar|muestra|mostrar)\b.*\b(archivos|carpeta|descargas|documentos|escritorio)\b/.test(lowered)) {
    return { kind: 'list_folder', payload: clean, confidence: 0.86, data: { path: pathHint(clean) } };
  }
  if (/\b(cuantos|cuantas|contar|cuenta)\b.*\b(archivos|carpetas|elementos)\b/.test(lowered)) {
    return { kind: 'count_files', payload: clean, confidence: 0.86, data: { path: pathHint(clean) } };
  }
  if (/\b(recientes|ultimos|ultimas)\b.*\b(archivos|documentos)\b/.test(lowered)) {
    return { kind: 'recent_files', payload: clean, confidence: 0.82, data: { location: pathHint(clean) } };
  }
  if (/\b(busca|buscar|encuentra|localiza)\b.*\b(archivo|carpeta|pdf|documento|imagen|video)\b/.test(lowered)) {
    return { kind: 'find_files', payload: clean, confidence: 0.88, data: { query: clean } };
  }
  if (/\b(crea|crear)\b.*\bcarpeta\b/.test(lowered)) {
    const name = after(clean, /carpeta\s+(?:llamada|llamado|con nombre)?\s*(.+?)(?:\s+en\s+(?:el\s+)?(?:escritorio|descargas|downloads)|\.|$)/i) || clean;
    return { kind: 'create_folder', payload: clean, confidence: 0.9, data: { name, location: lowered.includes('descarga') ? 'downloads' : 'desktop' } };
  }
  if (/\b(crea|crear)\b.*\b(estructura|proyecto)\b/.test(lowered)) {
    const name = after(clean, /(?:proyecto|estructura)(?:\s+de\s+proyecto)?\s+(?:llamado|llamada|con nombre)?\s*(.+?)(?:\s+en\s+(?:el\s+)?(?:escritorio|descargas|downloads)|\.|$)/i) || clean;
    return { kind: 'create_project_structure', payload: clean, confidence: 0.88, data: { name, location: lowered.includes('descarga') ? 'downloads' : 'desktop' } };
  }
  if (/\b(ordena|ordenar|organiza|organizar)\b.*\b(descargas|carpeta|archivos|tipo)\b/.test(lowered)) {
    return { kind: 'organize_folder', payload: clean, confidence: 0.9, data: { path: pathHint(clean) || 'downloads' } };
  }

  if (/\b(estado del sistema|estado de mi pc|ram|cpu|rendimiento|system status)\b/.test(lowered)) {
    return { kind: 'system_status', payload: clean, confidence: 0.9, data: {} };
  }
  if (/\b(guarda|guardar|anota|crear nota|guarda una nota)\b.*\b(nota|esto|local)\b/.test(lowered)) {
    return { kind: 'save_note_local', payload: clean, confidence: 0.88, data: { note: clean } };
  }
  if (/\b(abre|abrir)\b.*\b(carpeta|folder|descargas|documentos|escritorio)\b/.test(lowered)) {
    return { kind: 'open_folder', payload: clean, confidence: 0.86, data: { path: pathHint(clean) } };
  }
  if (/\b(articulo cientifico|paper|google scholar|scholar|pubmed)\b/.test(lowered) && /\b(busca|buscar|encuentra|abre|investiga)\b/.test(lowered)) {
    return { kind: 'search_scientific_paper', payload: clean, confidence: 0.88, data: { query: clean } };
  }
  if (/\b(busca|buscar|googlea|buscame|investiga)\b/.test(lowered) && /\b(internet|web|google|actual|noticias|precio|hoy)\b/.test(lowered)) {
    return { kind: 'search_web', payload: clean, confidence: 0.84, data: { query: clean } };
  }
  if (/\b(abre|abrir)\b.*\bspotify\b/.test(lowered)) {
    return { kind: 'open_spotify', payload: clean, confidence: 0.9, data: {} };
  }
  if (/\bspotify\b/.test(lowered) && /\b(pon|reproduce|busca|playlist|musica|cancion)\b/.test(lowered)) {
    return { kind: 'play_spotify_placeholder', payload: clean, confidence: 0.86, data: { query: clean } };
  }
  if (/\b(abre|abrir)\b.*\byoutube\b/.test(lowered)) {
    return { kind: 'open_youtube', payload: clean, confidence: 0.88, data: { query: /\b(busca|buscar|pon|reproduce)\b/.test(lowered) ? clean : '' } };
  }
  if (/\b(youtube|youtube music)\b/.test(lowered) && /\b(pon|reproduce|busca|musica|cancion|video)\b/.test(lowered)) {
    return { kind: 'play_youtube_music', payload: clean, confidence: 0.86, data: { query: clean } };
  }
  if (/\b(telegram)\b/.test(lowered) && /\b(envia|mandar|manda|mensaje)\b/.test(lowered)) {
    return { kind: 'n8n_action', payload: clean, confidence: 0.82, data: { action: 'send_telegram_message', payload: { message: clean } } };
  }
  if (/\b(clima|tiempo|temperatura)\b/.test(lowered)) {
    return { kind: 'n8n_action', payload: clean, confidence: 0.76, data: { action: 'weather_request', payload: { query: clean, location: 'Santiago, Chile' } } };
  }
  if (/\b(genera|crear|crea)\b.*\b(imagen|foto|ilustracion)\b/.test(lowered)) {
    return { kind: 'n8n_action', payload: clean, confidence: 0.78, data: { action: 'image_generation_request', payload: { prompt: clean } } };
  }

  if (/\b(youtube|spotify|musica|playlist|cancion)\b/.test(lowered) && /\b(abre|abrir|pon|reproduce|busca)\b/.test(lowered)) {
    return { kind: 'music_open', payload: clean, confidence: 0.86, data: { query: clean } };
  }
  if (/\b(abre|abrir|entra a)\b.*\b(gmail|correo)\b/.test(lowered)) return { kind: 'open_url', payload: 'gmail', confidence: 0.88, data: { url: 'https://mail.google.com/' } };
  if (/\b(abre|abrir|entra a)\b.*\b(drive)\b/.test(lowered)) return { kind: 'open_url', payload: 'drive', confidence: 0.88, data: { url: 'https://drive.google.com/' } };
  if (/\b(redacta|prepara|manda|envia|escribe)\b.*\b(correo|email|mail)\b/.test(lowered)) return { kind: 'email_draft', payload: clean, confidence: 0.82, data: {} };
  if (/\b(necesito|quiero|tengo que)\b.*\b(contarte algo|decirte algo|hablar)\b/.test(lowered) || /\bmodo acompanamiento\b/.test(lowered)) {
    return { kind: 'chat', payload: clean, confidence: 0.9, data: { mode: 'acompanamiento' } };
  }

  const mode = /\b(python|codigo|programacion|error|traceback|javascript|typescript|react|bug)\b/.test(lowered)
    ? 'code'
    : /\b(investiga|analiza|profundo|complejo|resumen largo)\b/.test(lowered)
      ? 'smart'
      : 'text';
  return { kind: 'chat', payload: clean, confidence: 0.9, data: { mode } };
}

function pathHint(text) {
  const lowered = fold(text);
  if (lowered.includes('descarga') || lowered.includes('downloads')) return 'downloads';
  if (lowered.includes('document')) return 'documents';
  if (lowered.includes('escritorio') || lowered.includes('desktop')) return 'desktop';
  const quoted = String(text || '').match(/["']([^"']+)["']/);
  if (quoted) return quoted[1].trim();
  return 'desktop';
}
