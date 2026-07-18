function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function trimCommandNoise(text = '') {
  return String(text || '')
    .replace(/\b(youtube|spotify)\b/gi, ' ')
    .replace(/\b(abre|abrir|busca|buscar|pon|reproduce|reproducir|ponme|quiero|escuchar|oye|y|en|con)\b/gi, ' ')
    .replace(/\b(musica|cancion|playlist)\s*$/gi, 'musica')
    .replace(/^[\s:.,-]+|[\s:.,-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMediaQuery(text = '') {
  const clean = trimCommandNoise(text)
    .replace(/^(?:un|una|unos|unas)?\s*(?:video|videos|cancion|canciones)\s+(?:sobre|de)\s+/i, '')
    .trim();
  return clean || 'musica para estudiar';
}

function extractMediaQuery(message = '') {
  const text = String(message || '').trim();
  const directPatterns = [
    /\b(?:busca|buscar|pon|ponme|reproduce|reproducir)\b(?:\s+en\s+(?:youtube|spotify))?\s*[:,-]?\s*(.+)$/i,
    /\b(?:quiero\s+escuchar|escuchar)\b\s*[:,-]?\s*(.+)$/i,
    /\b(?:youtube|spotify)\b\s+(?:con|para)\s+(.+)$/i,
  ];
  for (const pattern of directPatterns) {
    const match = text.match(pattern);
    if (match?.[1]?.trim()) return cleanMediaQuery(match[1]);
  }
  return cleanMediaQuery(text);
}

function extractWordContent(message = '') {
  const text = String(message || '').trim();
  const patterns = [
    /\bque\s+diga\s*:?\s*([\s\S]+)$/i,
    /\bque\s+contenga\s*:?\s*([\s\S]+)$/i,
    /\bcon\s+contenido\s*:?\s*([\s\S]+)$/i,
    /\bcontenido\s*:?\s*([\s\S]+)$/i,
    /\btexto\s*:?\s*([\s\S]+)$/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return '';
}

function extractWordTitle(message = '') {
  const text = String(message || '').trim();
  const match = text.match(/\b(?:llamado|llamada|titulado|titulo)\s+["']?([^"':]+?)["']?\s+(?:que|con|contenido|texto|$)/i);
  return match?.[1]?.trim() || 'Documento Aester';
}

function wantsPlay(lowered = '') {
  return /\b(pon|ponme|reproduce|reproducir|escuchar|quiero escuchar)\b/.test(lowered);
}

function wantsSearch(lowered = '') {
  return /\b(busca|buscar|abre|abrir)\b/.test(lowered);
}

function looksLikeMusic(lowered = '') {
  return /\b(musica|cancion|canciones|playlist|spotify|youtube|escuchar|reproduce|ponme|pon)\b/.test(lowered);
}

function musicPayload(action, query, extras = {}) {
  return {
    action,
    ...(query ? { query } : {}),
    ...extras,
  };
}

function spotifyControl(lowered = '') {
  if (/\b(pausa|pausar)\b/.test(lowered)) return 'pause';
  if (/\b(reanuda|reanudar|continua|continuar)\b/.test(lowered)) return 'resume';
  if (/\b(siguiente)\b/.test(lowered)) return 'next';
  if (/\b(anterior)\b/.test(lowered)) return 'previous';
  if (/\b(volumen)\b/.test(lowered)) return 'set_volume';
  if (/\b(que suena|reproduccion actual|cancion actual)\b/.test(lowered)) return 'current';
  return '';
}

export function detectSafeActionIntent(message = '') {
  const original = String(message || '').trim();
  const lowered = fold(original);
  if (!original || original.length > 600) return null;

  const mentionsYouTube = /\byoutube\b/.test(lowered);
  const mentionsSpotify = /\bspotify\b/.test(lowered);

  if (/\b(abre|abrir)\b.*\b(primer|segundo|tercer|[1-9])\s+resultado\b/.test(lowered)) {
    const ordinal = lowered.match(/\b(primer|segundo|tercer|[1-9])\s+resultado\b/)?.[1] || 'primer';
    const indexes = { primer: 1, segundo: 2, tercer: 3 };
    return {
      action: 'youtube.open_result',
      confidence: 0.98,
      payload: musicPayload('youtube.open_result', '', { index: indexes[ordinal] || Number(ordinal) || 1 }),
    };
  }

  if (mentionsYouTube && /\b(estado|status|funciona|disponible)\b/.test(lowered)) {
    return { action: 'youtube.status', confidence: 0.98, payload: musicPayload('youtube.status', '') };
  }

  if (mentionsSpotify) {
    const control = spotifyControl(lowered);
    if (control) {
      return {
        action: 'spotify.status',
        confidence: 0.99,
        payload: musicPayload('spotify.status', '', { requested_operation: control }),
      };
    }
    if (/\b(estado|status|funciona|disponible)\b/.test(lowered)) {
      return { action: 'spotify.status', confidence: 0.98, payload: musicPayload('spotify.status', '') };
    }
  }

  if (!mentionsSpotify && !mentionsYouTube) {
    const control = /\b(pausa|pausar)\b/.test(lowered)
      ? 'pause'
      : /\bsiguiente\s+cancion\b/.test(lowered)
        ? 'next'
        : /\bcancion\s+anterior\b/.test(lowered)
          ? 'previous'
          : '';
    if (control) {
      return {
        action: 'spotify.status',
        confidence: 0.96,
        payload: musicPayload('spotify.status', '', { requested_operation: control }),
      };
    }
    if (/\b(busca|buscar|muestra|muestrame)\b.*\b(video|videos|entrevista|entrevistas)\b/.test(lowered)) {
      return {
        action: 'youtube.search',
        confidence: 0.96,
        payload: musicPayload('youtube.search', extractMediaQuery(original)),
      };
    }
    if (/\b(busca|buscar)\b.*\b(cancion|canciones|artista|album|playlist)\b/.test(lowered)) {
      return {
        action: 'spotify.search',
        confidence: 0.96,
        payload: musicPayload('spotify.search', extractMediaQuery(original)),
      };
    }
  }

  if (mentionsYouTube && (wantsPlay(lowered) || wantsSearch(lowered))) {
    const onlyOpen = /^(?:aester[,:]?\s*)?(?:abre|abrir|pon)\s+(?:la\s+(?:app|aplicacion|pagina)\s+(?:de\s+)?)?youtube[.!]?$/i.test(lowered);
    const action = onlyOpen ? 'youtube.open' : 'youtube.search';
    return {
      action,
      confidence: 0.97,
      payload: musicPayload(action, onlyOpen ? '' : extractMediaQuery(original)),
    };
  }

  if (mentionsSpotify && (wantsPlay(lowered) || wantsSearch(lowered))) {
    const onlyOpen = /^(?:aester[,:]?\s*)?(?:abre|abrir|pon)\s+(?:la\s+(?:app|aplicacion)\s+(?:de\s+)?)?spotify[.!]?$/i.test(lowered);
    const action = onlyOpen ? 'spotify.open' : 'spotify.search';
    return {
      action,
      confidence: 0.97,
      payload: musicPayload(action, onlyOpen ? '' : extractMediaQuery(original), wantsPlay(lowered) ? { requested_operation: 'play' } : {}),
    };
  }

  if (!mentionsSpotify && !mentionsYouTube && looksLikeMusic(lowered) && (wantsPlay(lowered) || /\bquiero escuchar\b/.test(lowered))) {
    const query = extractMediaQuery(original);
    return {
      action: 'music_platform_choice',
      confidence: 0.82,
      message: `Prefieres Spotify o YouTube para buscar "${query}"?`,
      payload: null,
      query,
    };
  }

  if (/\b(crea|crear|genera|generar)\b/.test(lowered) && /\b(word|docx|documento)\b/.test(lowered)) {
    const content = extractWordContent(original);
    if (!content) return null;
    return {
      action: 'create_word_document',
      confidence: 0.9,
      payload: {
        action: 'create_word_document',
        title: extractWordTitle(original),
        content,
        filename: 'documento_aester',
      },
    };
  }

  return null;
}
