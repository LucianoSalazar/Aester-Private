import { Router } from 'express';
import { access, readFile, readdir } from 'fs/promises';
import os from 'os';
import path from 'path';

const router = Router();

const SKILL_BADGE = {
  whisper: 'MIC',
  'x-api': 'API',
  gog: 'MAIL',
  gmail: 'MAIL',
  calendar: 'CAL',
  weather: 'WX',
  nordvpn: 'VPN',
  github: 'GH',
  gemini: 'AI',
  imsg: 'MSG',
  healthcheck: 'OK',
  'azure-anthropic': 'AI',
  meditation: 'ZEN',
  'video-frames': 'VID',
  'skill-creator': 'DEV',
  slack: 'SLK',
  discord: 'DSC',
  spotify: 'AUD',
  notion: 'N',
  obsidian: 'OBS',
  trello: 'TR',
};

async function findGlobalSkillsDir() {
  const candidates = [
    '/opt/homebrew/lib/node_modules/openclaw/skills',
    '/usr/local/lib/node_modules/openclaw/skills',
    '/usr/lib/node_modules/openclaw/skills',
  ];
  for (const dir of candidates) {
    try {
      await access(dir);
      return dir;
    } catch {}
  }
  return null;
}

async function parseSkillMd(filePath) {
  try {
    const content = await readFile(filePath, 'utf8');
    const meta = {};
    const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
    if (fmMatch) {
      for (const line of fmMatch[1].split('\n')) {
        const [key, ...rest] = line.split(':');
        if (!key || !rest.length) continue;
        let val = rest.join(':').trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        meta[key.trim()] = val;
      }
    }
    return meta;
  } catch {
    return {};
  }
}

async function appendLegacyOpenClawSkills(skills, seen) {
  const userDir = path.join(os.homedir(), '.openclaw', 'workspace', 'skills');
  try {
    const entries = await readdir(userDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const meta = await parseSkillMd(path.join(userDir, entry.name, 'SKILL.md'));
      skills.push({
        name: meta.name || entry.name,
        slug: entry.name,
        description: meta.description || '',
        emoji: SKILL_BADGE[entry.name] || 'BOX',
        source: 'workspace',
        path: path.join(userDir, entry.name),
      });
      seen.add(entry.name);
    }
  } catch {}

  const globalDir = await findGlobalSkillsDir();
  if (!globalDir) return;

  try {
    const entries = await readdir(globalDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || seen.has(entry.name)) continue;
      const meta = await parseSkillMd(path.join(globalDir, entry.name, 'SKILL.md'));
      skills.push({
        name: meta.name || entry.name,
        slug: entry.name,
        description: meta.description || '',
        emoji: SKILL_BADGE[entry.name] || 'BOX',
        source: 'global',
        path: path.join(globalDir, entry.name),
      });
    }
  } catch {}
}

router.get('/skills', async (req, res) => {
  const skills = [];
  const seen = new Set();

  if (process.env.AESTER_INCLUDE_OPENCLAW_SKILLS === 'true') {
    await appendLegacyOpenClawSkills(skills, seen);
  }

  const aesterCapabilities = [
    ['memoria', 'Memoria local migrada por categorias, busqueda y contexto de prompt.'],
    ['personalidad', 'Identidad Aester con tono chileno natural, reglas de respuesta y sanitizacion.'],
    ['ollama', 'Motor local Ollama con fallback de modelos Aester Fast, Qwen y Phi.'],
    ['herramientas-locales', 'Calculo, archivos, carpetas, busqueda local, borradores y enlaces seguros.'],
    ['automation-core', 'Catalogo de automatizaciones recuperado con estados de configuracion.'],
    ['gestion-archivos', 'Listado, conteo, busqueda, estructura de proyectos y planes de ordenamiento.'],
  ];

  for (const [slug, description] of aesterCapabilities) {
    if (seen.has(slug)) continue;
    skills.push({
      name: slug.replaceAll('-', ' ').toUpperCase(),
      slug,
      description,
      emoji: 'A',
      source: 'workspace',
      path: 'server/aester',
    });
    seen.add(slug);
  }

  skills.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'workspace' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  res.json(skills);
});

export default router;
