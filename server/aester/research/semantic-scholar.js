import { safeText } from '../safety.js';

const SEMANTIC_SCHOLAR_URL = 'https://api.semanticscholar.org/graph/v1/paper/search';
const FIELDS = [
  'title',
  'authors',
  'year',
  'venue',
  'url',
  'abstract',
  'citationCount',
  'openAccessPdf',
].join(',');

export function cleanResearchQuery(text) {
  return safeText(text, 260)
    .replace(/\b(semantic scholar|google scholar|scholar|pubmed|paper|papers|articulo cientifico|articulos cientificos)\b/gi, ' ')
    .replace(/\b(busca|buscar|buscame|investiga|encuentra|fuentes|sobre|en|de|del|la|el|los|las)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchSemanticScholar(query, options = {}) {
  const clean = cleanResearchQuery(query) || safeText(query, 260);
  if (!clean) return { ok: false, message: 'Dime que tema academico quieres buscar.', papers: [] };

  const limit = Math.min(Math.max(Number(options.limit || 5), 1), 10);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(options.timeoutMs || 12000));

  try {
    const url = new URL(SEMANTIC_SCHOLAR_URL);
    url.searchParams.set('query', clean);
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('fields', FIELDS);

    const headers = { accept: 'application/json' };
    if (process.env.SEMANTIC_SCHOLAR_API_KEY) headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY;

    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`Semantic Scholar respondio ${response.status}`);
    const data = await response.json();
    const papers = Array.isArray(data.data) ? data.data.map(compactPaper) : [];
    return {
      ok: true,
      query: clean,
      total: data.total || papers.length,
      papers,
      message: papers.length
        ? `Encontre ${papers.length} papers iniciales en Semantic Scholar para "${clean}".`
        : `No encontre papers en Semantic Scholar para "${clean}".`,
    };
  } catch (err) {
    return {
      ok: false,
      query: clean,
      papers: [],
      message: `No pude consultar Semantic Scholar ahora: ${err.name === 'AbortError' ? 'timeout' : err.message}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function compactPaper(paper = {}) {
  return {
    title: safeText(paper.title || 'Sin titulo', 220),
    year: paper.year || null,
    venue: safeText(paper.venue || '', 120),
    url: paper.url || '',
    citationCount: paper.citationCount || 0,
    abstract: safeText(paper.abstract || '', 520),
    authors: Array.isArray(paper.authors) ? paper.authors.slice(0, 5).map((author) => author.name).filter(Boolean) : [],
    pdf: paper.openAccessPdf?.url || '',
  };
}
