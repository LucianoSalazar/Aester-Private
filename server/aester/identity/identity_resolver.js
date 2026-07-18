import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const REGISTRY_FILE = path.join(ROOT, 'config', 'identity.json');

function clean(value = '', limit = 120) {
  return String(value || '').trim().slice(0, limit);
}

export function normalizeUserId(value = '') {
  return clean(value, 120).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

function loadRegistry() {
  try {
    const parsed = JSON.parse(readFileSync(REGISTRY_FILE, 'utf8'));
    const users = Array.isArray(parsed.users) ? parsed.users : [];
    const channelIdentities = Array.isArray(parsed.channel_identities) ? parsed.channel_identities : [];
    return {
      version: Number(parsed.version || 1),
      active_user_id: normalizeUserId(parsed.active_user_id),
      channel_identities: channelIdentities.map((row) => ({
        channel: clean(row.channel, 40).toLowerCase(),
        user_id: normalizeUserId(row.user_id),
        external_user_ids_env: clean(row.external_user_ids_env, 120),
      })).filter((row) => row.channel && row.user_id && row.external_user_ids_env),
      users: users.map((row) => ({
        user_id: normalizeUserId(row.user_id),
        verified: row.verified === true,
        display_name: clean(row.display_name, 80),
        nickname: clean(row.nickname, 80),
        language: clean(row.language || 'es-CL', 20),
      })).filter((row) => row.user_id),
    };
  } catch {
    return { version: 1, active_user_id: '', channel_identities: [], users: [] };
  }
}

export function getIdentityRegistry() {
  return loadRegistry();
}

export function resolveVerifiedIdentity(userId = '') {
  const normalized = normalizeUserId(userId);
  const user = loadRegistry().users.find((row) => row.user_id === normalized && row.verified === true);
  if (!user) {
    return {
      verified: false,
      user_id: normalized,
      display_name: '',
      nickname: '',
      language: 'es-CL',
    };
  }
  return { ...user };
}

export function getActiveVerifiedIdentity() {
  const registry = loadRegistry();
  return resolveVerifiedIdentity(registry.active_user_id);
}

export function resolveChannelIdentity(channel = '', externalUserId = '', env = process.env) {
  const normalizedChannel = clean(channel, 40).toLowerCase();
  const normalizedExternalId = clean(externalUserId, 120);
  if (!normalizedChannel || !normalizedExternalId) return resolveVerifiedIdentity('');
  const registry = loadRegistry();
  const mapping = registry.channel_identities.find((row) => {
    if (row.channel !== normalizedChannel) return false;
    const allowedIds = String(env?.[row.external_user_ids_env] || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    return allowedIds.includes(normalizedExternalId);
  });
  return mapping ? resolveVerifiedIdentity(mapping.user_id) : resolveVerifiedIdentity('');
}

export function buildIdentityPrompt(userId = '') {
  const identity = resolveVerifiedIdentity(userId);
  if (!identity.verified) {
    return [
      'Identidad del usuario: no verificada.',
      '- No uses nombres propios, apodos ni datos de perfil para dirigirte al usuario.',
      '- No inventes un nombre y no reutilices nombres vistos en otros recuerdos, historiales, sesiones o tests.',
      '- Usa referencias neutrales como "tú" solo cuando sean necesarias.',
    ].join('\n');
  }
  return [
    'Identidad del usuario: verificada por user_id.',
    `- user_id: ${identity.user_id}.`,
    `- Nombre permitido: ${identity.display_name}.`,
    identity.nickname ? `- Apodo permitido: ${identity.nickname}.` : '',
    '- Usa el nombre o apodo con moderación y nunca como saludo repetitivo.',
    '- No uses ningún otro nombre propio para dirigirte al usuario.',
  ].filter(Boolean).join('\n');
}

export function verifiedDisplayName(userId = '') {
  return resolveVerifiedIdentity(userId).display_name;
}

export function verifiedNickname(userId = '') {
  return resolveVerifiedIdentity(userId).nickname;
}

export function identityPublicPayload(identity = {}) {
  return {
    verified: identity.verified === true,
    user_id: identity.verified === true ? clean(identity.user_id, 120) : '',
    display_name: identity.verified === true ? clean(identity.display_name, 80) : '',
    nickname: identity.verified === true ? clean(identity.nickname, 80) : '',
    language: clean(identity.language || 'es-CL', 20),
  };
}
