import { detectSafeActionIntent as detectExistingActionIntent } from './chat_action_intent.js';
import { detectBasicActionIntent } from './basic_action_intent.js';

export function detectSafeActionIntent(message = '') {
  return detectBasicActionIntent(message) || detectExistingActionIntent(message);
}
