import { search_memory } from '../memory/premium-memory.js';

export async function searchKnowledge(query, limit = 6) {
  const matches = await search_memory(query, limit);
  return matches.map((item) => ({
    id: item.id,
    type: item.type,
    text: item.text,
    source: item.source || 'premium-memory',
  }));
}
