export const AvatarState = Object.freeze({
  NORMAL: 'normal',
  ESCUCHA: 'escucha',
  PENSANDO: 'pensando',
  HABLANDO: 'hablando',
  ALEGRE: 'alegre',
  TAROT: 'tarot',
  GYM: 'gym',
  PERIODISTA: 'periodista',
  PSICOLOGO: 'psicologo',
  DURMIENDO: 'durmiendo',
  SUSPIRANDO: 'suspirando',
  ASTERA: 'astera',
});

export const AVATAR_STATE_ASSETS = Object.freeze({
  [AvatarState.NORMAL]: '/assets/aester/normal.webp',
  [AvatarState.ESCUCHA]: '/assets/aester/escucha.webp',
  [AvatarState.PENSANDO]: '/assets/aester/pensando.webp',
  [AvatarState.HABLANDO]: '/assets/aester/hablando.webp',
  [AvatarState.ALEGRE]: '/assets/aester/alegre.webp',
  [AvatarState.TAROT]: '/assets/aester/tarot.webp',
  [AvatarState.GYM]: '/assets/aester/gym.webp',
  [AvatarState.PERIODISTA]: '/assets/aester/periodista.webp',
  [AvatarState.PSICOLOGO]: '/assets/aester/psicologo.webp',
  [AvatarState.DURMIENDO]: '/assets/aester/durmiendo.webp',
  [AvatarState.SUSPIRANDO]: '/assets/aester/suspirando.webp',
  [AvatarState.ASTERA]: '/assets/aester/astera.webp',
});

const AVATAR_STATE_ALIASES = Object.freeze({
  balanced: AvatarState.NORMAL,
  balanceado: AvatarState.NORMAL,
  default: AvatarState.NORMAL,
  idle: AvatarState.NORMAL,
  escuchando: AvatarState.ESCUCHA,
  listening: AvatarState.ESCUCHA,
  thinking: AvatarState.PENSANDO,
  pensando: AvatarState.PENSANDO,
  responding: AvatarState.HABLANDO,
  speaking: AvatarState.HABLANDO,
  hablando: AvatarState.HABLANDO,
  happy: AvatarState.ALEGRE,
  feliz: AvatarState.ALEGRE,
  psicologia: AvatarState.PSICOLOGO,
  psicología: AvatarState.PSICOLOGO,
  psicologo: AvatarState.PSICOLOGO,
  psicólogo: AvatarState.PSICOLOGO,
});

export function normalizeAvatarState(state) {
  const key = String(state || '').trim().toLowerCase();
  if (Object.values(AvatarState).includes(key)) return key;
  return AVATAR_STATE_ALIASES[key] || AvatarState.NORMAL;
}

export function imageForAvatarState(state) {
  return AVATAR_STATE_ASSETS[normalizeAvatarState(state)] || AVATAR_STATE_ASSETS[AvatarState.NORMAL];
}
