// ── 聊天面板（REST + SSE 連接 JARVIS 後端） ──

import { addOrbMessage } from './orb-messages.js';
import { updateSystemData } from './system-monitor.js';
import { getConfig } from '../config/config-loader.js';
import { renderMarkdown } from './markdown.js';
import { getLocalUiSettings, persistUiSettings } from './ui-settings.js';

const terminalContent = document.getElementById('terminal-content');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');
const chatMic = document.getElementById('chat-mic');
const terminalStatus = document.getElementById('terminal-status');
const CHAT_INPUT_HIDDEN_KEY = 'aester-chat-input-hidden';
const VOICE_GREETING_KEY = 'aester-voice-greeting-at';
const sharedChatMessages = [];
const sharedChatListeners = new Set();
const chatSessionId = globalThis.crypto?.randomUUID?.() || `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
let activeIdentity = { verified: false, user_id: '', display_name: '', nickname: '' };
let identityRequest = null;

async function loadActiveIdentity() {
  if (identityRequest) return identityRequest;
  identityRequest = fetch('/api/memory/identity', { headers: { Accept: 'application/json' } })
    .then((response) => response.ok ? response.json() : null)
    .then((payload) => {
      const identity = payload?.identity || {};
      activeIdentity = identity.verified === true ? identity : activeIdentity;
      const nameNode = document.querySelector('[data-aester-user-name]');
      if (nameNode) nameNode.textContent = activeIdentity.display_name || 'Usuario';
      const avatarNode = document.querySelector('[data-aester-user-avatar]');
      if (avatarNode) avatarNode.textContent = (activeIdentity.display_name || 'Usuario').slice(0, 1).toUpperCase();
      globalThis.__AESTER_CONVERSATION_CONTEXT__ = chatRequestContext();
      window.dispatchEvent(new CustomEvent('aester-conversation-context', { detail: globalThis.__AESTER_CONVERSATION_CONTEXT__ }));
      return activeIdentity;
    })
    .catch(() => activeIdentity);
  return identityRequest;
}

function chatRequestContext() {
  return {
    user_id: activeIdentity.verified ? activeIdentity.user_id : '',
    session_id: chatSessionId,
    conversation_id: chatSessionId,
  };
}

function isCurrentConversationEvent(data = {}) {
  const eventContext = data.context || data.message?.context;
  if (!eventContext || typeof eventContext !== 'object') return false;
  const current = chatRequestContext();
  const eventUserId = String(eventContext.user_id || eventContext.userId || '');
  const eventSessionId = String(eventContext.session_id || eventContext.sessionId || '');
  const eventConversationId = String(eventContext.conversation_id || eventContext.conversationId || '');
  return eventUserId === String(current.user_id || '')
    && eventSessionId === String(current.session_id || '')
    && eventConversationId === String(current.conversation_id || '');
}

function publishSharedChatMessage(role, text, timestamp = new Date().toISOString()) {
  const clean = String(text || '').trim();
  if (!clean || !['user', 'assistant'].includes(role)) return null;
  const message = {
    id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    text: clean,
    timestamp,
  };
  sharedChatMessages.push(message);
  if (sharedChatMessages.length > 100) sharedChatMessages.splice(0, sharedChatMessages.length - 100);
  sharedChatListeners.forEach((listener) => listener([...sharedChatMessages], message));
  window.dispatchEvent(new CustomEvent('aester-chat-message', { detail: message }));
  return message;
}

export function getChatMessages() {
  return [...sharedChatMessages];
}

export function subscribeChatMessages(listener) {
  if (typeof listener !== 'function') return () => {};
  sharedChatListeners.add(listener);
  listener([...sharedChatMessages], null);
  return () => sharedChatListeners.delete(listener);
}

// Model Status 面板 DOM
const modelNameEl = document.getElementById('model-name');
const tokensInEl = document.getElementById('tokens-in');
const tokensOutEl = document.getElementById('tokens-out');
const contextValueEl = document.getElementById('context-value');
const contextBarEl = document.getElementById('context-bar');
const contextBarLabelEl = document.getElementById('context-bar-label');
// 單次對話 token 使用量
let lastTokensIn = 0;
let lastTokensOut = 0;
let contextWindow = 128000;  // 會從 API 更新

// ── 里程表數字滾動效果 ──

const isMobileView = window.matchMedia('(max-width: 768px)').matches;

function createOdometer(el) {
  if (!el || el.dataset.odometer === 'ready') return;
  el.dataset.odometer = 'ready';
  el.style.cssText += `
    display: inline-flex;
    overflow: hidden;
    height: 1.2em;
    line-height: 1.2em;
    vertical-align: bottom;
  `;
}

function setOdometerValue(el, value, duration = 800) {
  if (!el) return;

  // 手機版直接顯示文字（odometer 排版會壞）
  if (isMobileView) {
    const formatted = typeof value === 'string' ? value : value.toLocaleString();
    el.textContent = formatted;
    return;
  }

  createOdometer(el);

  const formatted = typeof value === 'string' ? value : value.toLocaleString();
  const chars = formatted.split('');

  // 第一次使用時清空原始文字內容
  if (!el.querySelector('.odo-col')) {
    el.textContent = '';
  }

  // 確保有足夠的 columns（移除多餘的）
  while (el.children.length > chars.length) {
    el.removeChild(el.lastChild);
  }

  chars.forEach((char, i) => {
    let col = el.children[i];

    if (!col) {
      col = document.createElement('span');
      col.className = 'odo-col';
      el.appendChild(col);
    }

    // 非數字字元（逗號、%）直接顯示
    if (!/\d/.test(char)) {
      col.style.cssText = `
        display: inline-block;
        width: auto;
        height: 1.2em;
        line-height: 1.2em;
        overflow: hidden;
      `;
      col.innerHTML = '';
      col.textContent = char;
      col.className = 'odo-col odo-sep';
      return;
    }

    const digit = parseInt(char);
    col.className = 'odo-col';
    col.style.cssText = `
      display: inline-block;
      width: 0.65em;
      height: 1.2em;
      overflow: hidden;
      position: relative;
      text-align: center;
    `;

    // 建立數字捲軸（0-9 + 再一個 0 用於循環）
    let strip = col.querySelector('.odo-strip');
    if (!strip) {
      strip = document.createElement('span');
      strip.className = 'odo-strip';
      strip.style.cssText = `
        display: block;
        transition: transform ${duration}ms cubic-bezier(0.23, 1, 0.32, 1);
        will-change: transform;
      `;
      strip.innerHTML = '0<br>1<br>2<br>3<br>4<br>5<br>6<br>7<br>8<br>9';
      col.innerHTML = '';
      col.appendChild(strip);
    }

    // 更新動畫時長
    strip.style.transitionDuration = duration + 'ms';

    // 滾動到目標數字
    requestAnimationFrame(() => {
      strip.style.transform = `translateY(-${digit * 1.2}em)`;
    });
  });
}

// 進度條平滑動畫
function animateBar(barEl, toPct, duration = 800) {
  if (!barEl) return;
  barEl.style.transition = `width ${duration}ms cubic-bezier(0.23, 1, 0.32, 1)`;
  barEl.style.width = toPct + '%';
}

// 從後端拉 Model Status
async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchModelStatus() {
  try {
    const data = await fetchJsonWithTimeout('/api/model-status', 4500);
    if (!data) return;

    // 模型名稱
    if (data.model && modelNameEl) {
      const display = data.provider
        ? `${data.provider}/${data.model}`.toUpperCase()
        : data.model.toUpperCase();
      modelNameEl.textContent = display;
    }
    if (data.contextWindow) contextWindow = data.contextWindow;

    // Token 使用量（單次對話的 input / output）
    if (data.usage) {
      lastTokensIn = data.usage.input || 0;
      lastTokensOut = data.usage.output || 0;
    }
    setOdometerValue(tokensInEl, lastTokensIn);
    setOdometerValue(tokensOutEl, lastTokensOut);

    // Context 使用率
    const total = data.totalTokens || (lastTokensIn + lastTokensOut);
    const pct = Math.min(100, Math.round((total / contextWindow) * 100));
    setOdometerValue(contextValueEl, pct + '%');
    animateBar(contextBarEl, pct);
    if (contextBarLabelEl) contextBarLabelEl.textContent = pct + '%';
  } catch {
    // ignore
  }
}

let isWaiting = false;
let currentReplyLine = null;
let replyBuffer = '';
let completedRunId = null;
let activeRunId = null;  // 追蹤我們送出的 runId

// TTS 語音播放（透過事件通知 audio.js → Orb + 頻譜 + 波形連動）
let ttsEnabled = true;
let ttsEngine = 'browser';
let voicePreferences = getLocalUiSettings().voice || {};
let lastTtsText = '';
let lastTtsStartedAt = 0;
let voiceRuntimeConfig = {
  enabled: true,
  voiceFirst: true,
  wakeWordEnabled: true,
  autoGreeting: true,
  continuousListening: false,
  silenceMode: false,
};

function extractAesterText(data) {
  if (data == null) return '';
  if (typeof data === 'string') return data.trim();
  for (const key of ['texto', 'text', 'response', 'reply', 'answer', 'message']) {
    const value = data[key];
    if (typeof value === 'string' || typeof value === 'number') {
      const clean = String(value).trim();
      if (clean) return clean;
    }
  }
  return '';
}

function cleanForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/^[\s]*[-*+]\s+/gm, '')
    .replace(/^[\s]*\d+\.\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function refreshTtsEngine() {
  try {
    const res = await fetch('/api/tts/engines');
    if (!res.ok) return ttsEngine;
    const data = await res.json();
    ttsEngine = data.current || ttsEngine || 'browser';
  } catch {
    ttsEngine = ttsEngine || 'browser';
  }
  return ttsEngine;
}

function selectBrowserVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const preferred = voices.find(v => voicePreferences.voiceName && v.name === voicePreferences.voiceName);
  if (preferred) return preferred;
  return voices.find(v => /es-CL/i.test(v.lang) && /male|hombre|lorenzo|tomas|jorge|carlos|juan|diego/i.test(v.name))
    || voices.find(v => /es-/i.test(v.lang) && /male|hombre|lorenzo|tomas|jorge|carlos|juan|diego/i.test(v.name))
    || voices.find(v => /es-CL/i.test(v.lang))
    || voices.find(v => /es-/i.test(v.lang))
    || voices[0]
    || null;
}

function speakWithBrowser(text) {
  const clean = cleanForSpeech(text).slice(0, 500);
  if (!clean || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return false;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'es-CL';
    utterance.rate = Number(voicePreferences.rate) || 1;
    utterance.pitch = 0.92;
    utterance.volume = Number.isFinite(Number(voicePreferences.volume)) ? Number(voicePreferences.volume) : 1;
    const voice = selectBrowserVoice();
    if (voice) utterance.voice = voice;
    utterance.onstart = () => window.dispatchEvent(new CustomEvent('agent-state', { detail: 'responding' }));
    utterance.onend = () => window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    utterance.onerror = () => window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

async function speakText(text) {
  const cleanInput = cleanForSpeech(text);
  if (!ttsEnabled || voiceRuntimeConfig.silenceMode || !cleanInput) return;

  const now = Date.now();
  if (cleanInput === lastTtsText && now - lastTtsStartedAt < 2500) return;
  lastTtsText = cleanInput;
  lastTtsStartedAt = now;

  try {
    if (window.__AESTER_DESKTOP_APP__ === true) {
      const nativeResult = await callNativeVoice('speak', cleanInput.slice(0, 700));
      if (nativeResult.success) return;
      console.warn('[AESTER_VOICE] Native desktop TTS fallback:', nativeResult.message || 'unavailable');
    }

    const engine = await refreshTtsEngine();
    if (engine === 'silent') return;
    if (engine === 'browser') {
      speakWithBrowser(cleanInput);
      return;
    }
    // 限制長度，避免 macOS say 卡太久（超過 500 字截斷）
    const ttsText = cleanInput.slice(0, 500);
    if (!ttsText) return;

    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: ttsText }),
    });
    if (res.status === 204) return;
    if (!res.ok) {
      speakWithBrowser(cleanInput);
      return;
    }

    const blob = await res.blob();
    if (!blob.size) {
      speakWithBrowser(cleanInput);
      return;
    }
    const url = URL.createObjectURL(blob);
    // 通知音頻系統播放（避免循環依賴）
    window.dispatchEvent(new CustomEvent('tts-play', { detail: { url, label: 'TTS_VOICE_OUTPUT' } }));
  } catch {
    speakWithBrowser(cleanInput);
    return;
    // TTS 失敗不影響主流程
  }
}

// 串流速度追蹤
window.addEventListener('tts-engine-changed', (event) => {
  ttsEngine = event.detail?.engine || 'browser';
  voiceRuntimeConfig.silenceMode = ttsEngine === 'silent';
  ttsEnabled = ttsEngine !== 'silent';
});

window.addEventListener('aester-voice-preferences', (event) => {
  voicePreferences = { ...voicePreferences, ...(event.detail || {}) };
  ttsEnabled = voicePreferences.ttsEnabled !== false && ttsEngine !== 'silent';
  voiceRuntimeConfig.continuousListening = voicePreferences.conversationMode === true;
  if (window.__AESTER_DESKTOP_APP__ === true) {
    callNativeVoice('configure', JSON.stringify(voicePreferences)).catch(() => {});
  }
});

window.addEventListener('tts-test-request', () => {
  window.dispatchEvent(new Event('user-interaction'));
  speakText('Hola. Soy Aester. Voz activa y lista para responderte.');
});

window.addEventListener('tts-playback-error', () => {
  if (lastTtsText && ttsEngine !== 'silent') speakWithBrowser(lastTtsText);
});

let lastStreamLen = 0;
let lastStreamTime = 0;
let streamSpeedTimer = null;

// ── SSE 串流 ──
// ── 載入 Gateway 歷史訊息 ──
async function loadHistory() {
  try {
    const displayLimit = parseInt(localStorage.getItem('jarvis-history-limit') || '50');
    // 多拉幾倍，因為 tool calls/heartbeat 會被過濾掉
    const fetchLimit = displayLimit * 4;
    const res = await fetch(`/api/history?limit=${fetchLimit}`);
    if (!res.ok) return;
    const data = await res.json();
    const messages = data.messages || [];

    // 過濾出 user/assistant 的文字訊息
    const chatMessages = [];
    for (const m of messages) {
      if (m.role !== 'user' && m.role !== 'assistant') continue;
      // 跳過包含 tool call 的 assistant 訊息（純工具呼叫不是對話）
      const hasToolCall = (m.content || []).some(c => c.type === 'toolCall');
      const texts = (m.content || [])
        .filter(c => c.type === 'text' && c.text?.trim())
        .map(c => {
          let t = c.text.trim();
          // 剝離 Conversation info metadata，保留使用者實際文字
          if (t.startsWith('Conversation info')) {
            const parts = t.split('\n```\n\n');
            t = parts.length > 1 ? parts.slice(1).join('\n```\n\n').trim() : '';
          }
          return t;
        })
        .filter(t => t && !t.startsWith('Read HEARTBEAT'))
        .filter(t => t !== 'HEARTBEAT_OK')
        .filter(t => t !== 'NO_REPLY')
        .filter(t => !t.startsWith('System:'))
        .filter(t => !t.startsWith('Pre-compaction'));
      if (!texts.length) continue;
      // assistant 有 tool call 但也有文字 → 保留文字（最終回覆）
      // assistant 只有 tool call → 跳過
      if (m.role === 'assistant' && hasToolCall && !m.stopReason?.includes('end_turn')) continue;
      chatMessages.push({
        role: m.role,
        text: texts.join('\n'),
        timestamp: m.timestamp,
      });
    }

    if (!chatMessages.length) return;

    // 只取最後 N 則實際對話
    const displayMessages = chatMessages.slice(-displayLimit);

    // 加一條分隔線
    addChatLine(`── Historial (${displayMessages.length}) ──`, 'system-line');

    for (const msg of displayMessages) {
      const className = msg.role === 'user' ? 'user-line' : 'jin-line';
      let displayTimestamp = '';
      if (msg.timestamp) {
        const d = new Date(msg.timestamp);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        displayTimestamp = `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
      }
      const line = addChatLine(msg.text, className, [], {
        timestamp: msg.timestamp,
        displayTimestamp,
      });
      if (!line) continue;

      // 渲染文字（assistant 用 markdown）
      const msgText = line.querySelector('.msg-text');
      if (msgText) {
        if (msg.role === 'assistant') {
          msgText.innerHTML = renderMarkdown(msg.text);
        } else {
          msgText.textContent = msg.text;
        }
      }
    }

    addChatLine('── Fin del historial ──', 'system-line');
    if (terminalContent) terminalContent.scrollTop = terminalContent.scrollHeight;
  } catch {
    // 靜默失敗，不影響正常使用
  }
}

function connectSSE() {
  const evtSource = new EventSource('/api/events');
  window.__jarvisSSE = evtSource;  // 共用給 tasks.js, schedule.js 等

  evtSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      if (data.type === 'connected') {
        addChatLine('Conexión local establecida ✓', 'system-line');
        return;
      }

      if (data.type === 'system') {
        updateSystemData(data);
        return;
      }

      // chat 事件串流
      if (!isCurrentConversationEvent(data)) return;
      handleChatEvent(data);
    } catch {
      // ignore
    }
  };

  evtSource.onerror = () => {
    // SSE 自動重連
  };
}

function handleChatEvent(data) {
  const text = extractAesterText(data);
  const done = data.done || false;

  if (data.runId && completedRunId === data.runId) return;

  // 只處理我們送出的 runId，或是沒指定 runId 的通用事件
  if (data.runId && activeRunId && data.runId !== activeRunId) return;

  // 有文字 → 更新回覆行
  if (text) {
    if (!currentReplyLine) {
      currentReplyLine = addChatLine('', 'jin-line');
      replyBuffer = '';
      lastStreamLen = 0;
      lastStreamTime = performance.now();
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'responding' }));

      // 定期計算串流速度
      if (streamSpeedTimer) clearInterval(streamSpeedTimer);
      streamSpeedTimer = setInterval(() => {
        const now = performance.now();
        const dt = (now - lastStreamTime) / 1000;
        if (dt > 0) {
          const charsPerSec = (replyBuffer.length - lastStreamLen) / dt;
          // 正規化：~50 chars/sec = 1.0 強度
          const intensity = Math.min(1, charsPerSec / 50);
          window.dispatchEvent(new CustomEvent('agent-stream', { detail: intensity }));
          lastStreamLen = replyBuffer.length;
          lastStreamTime = now;
        }
      }, 200);
    }
    // delta 是累積的完整文字
    replyBuffer = text;
    if (currentReplyLine) {
      const msgSpan = currentReplyLine.querySelector('.msg-text');
      if (msgSpan) msgSpan.textContent = replyBuffer;
      terminalContent.scrollTop = terminalContent.scrollHeight;
    }
  }

  if (done) {
    completedRunId = data.runId || activeRunId || completedRunId;
    // 清理串流追蹤
    if (streamSpeedTimer) { clearInterval(streamSpeedTimer); streamSpeedTimer = null; }
    window.dispatchEvent(new CustomEvent('agent-stream', { detail: 0 }));

    // 回覆完成 → 更新 Model Status（streaming 不帶 usage，需另外拉）
    fetchModelStatus();

    // 回覆完成 → Orb 通知
    if (replyBuffer) {
      const cfg = getConfig();
      const agentName = cfg?.agent?.name || 'Aester';
      addOrbMessage(`${agentName}: ${replyBuffer}`);
      const finalSpoken = data.spokenResponse || replyBuffer;
      speakText(finalSpoken);

      // 串流完成 → Markdown 渲染
      if (currentReplyLine) {
        const msgBody = currentReplyLine.querySelector('.msg-body');
        if (msgBody) {
          const timeEl = msgBody.querySelector('.msg-time');
          msgBody.innerHTML = renderMarkdown(replyBuffer);
          if (timeEl) msgBody.appendChild(timeEl);
        }
        currentReplyLine.classList.add('markdown-rendered');
        terminalContent.scrollTop = terminalContent.scrollHeight;
      }
      publishSharedChatMessage('assistant', replyBuffer);
    }
    currentReplyLine = null;
    replyBuffer = '';
    activeRunId = null;
    isWaiting = false;
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    if (chatSend) chatSend.textContent = 'Enviar';
  }
}

// 時間戳格式
function timeStamp() {
  const now = new Date();
  return now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// ── 公開 API ──
export function addChatLine(text, className, images = [], options = {}) {
  if (!terminalContent) return null;

  const line = document.createElement('div');
  line.className = `terminal-line ${className}`;

  // 系統訊息不加時間戳和標籤
  if (className.includes('system-line') || className.includes('command-line')) {
    line.textContent = text;
  } else {
    // 發送者標籤
    const sender = document.createElement('span');
    sender.className = 'msg-sender';
    const cfg = getConfig();
    sender.textContent = className.includes('user-line') ? 'Tú' : (cfg?.agent?.name || 'Aester');
    line.appendChild(sender);

    // 內容行（text + time）
    const msgBody = document.createElement('div');
    msgBody.className = 'msg-body';

    // 圖片預覽
    if (images.length) {
      const imgContainer = document.createElement('div');
      imgContainer.className = 'msg-images';
      images.forEach(src => {
        const img = document.createElement('img');
        img.src = src;
        img.className = 'msg-image';
        img.addEventListener('click', () => window.open(src, '_blank'));
        imgContainer.appendChild(img);
      });
      msgBody.appendChild(imgContainer);
    }

    const msgText = document.createElement('span');
    msgText.className = 'msg-text';
    msgText.textContent = text;
    msgBody.appendChild(msgText);

    const time = document.createElement('span');
    time.className = 'msg-time';
    time.textContent = options.displayTimestamp || timeStamp();
    msgBody.appendChild(time);

    line.appendChild(msgBody);
  }

  terminalContent.appendChild(line);

  // 限制 terminal 行數，避免 DOM 無限膨脹
  const MAX_LINES = 100;
  const lines = terminalContent.querySelectorAll('.terminal-line');
  if (lines.length > MAX_LINES) {
    const excess = lines.length - MAX_LINES;
    for (let i = 0; i < excess; i++) lines[i].remove();
  }

  terminalContent.scrollTop = terminalContent.scrollHeight;
  const isConversationLine = !className.includes('system-line') && !className.includes('command-line');
  if (!options.skipShared && isConversationLine && String(text || '').trim()) {
    const role = className.includes('user-line') ? 'user' : 'assistant';
    publishSharedChatMessage(role, text, options.timestamp);
  }
  return line;
}

export function addTerminalMessage(message, isCommand = false) {
  if (!terminalContent) return;
  const newLine = document.createElement('div');
  newLine.className = isCommand ? 'terminal-line command-line' : 'terminal-line system-line';
  newLine.textContent = message;
  terminalContent.appendChild(newLine);
  terminalContent.scrollTop = terminalContent.scrollHeight;
}

// ── 送出 ──
const chatAttach = document.getElementById('chat-attach');
const chatFileInput = document.getElementById('chat-file-input');
let pendingFiles = [];  // 待發送的附件

const ATTACH_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>';

function updateAttachBtn(count) {
  if (!chatAttach) return;
  chatAttach.classList.toggle('has-files', count > 0);
  chatAttach.innerHTML = count > 0 ? `${ATTACH_SVG}<span class="attach-badge">${count}</span>` : ATTACH_SVG;
}

// 附件按鈕
if (chatAttach && chatFileInput) {
  chatAttach.addEventListener('click', () => chatFileInput.click());
  chatFileInput.addEventListener('change', () => {
    pendingFiles = Array.from(chatFileInput.files || []);
    updateAttachBtn(pendingFiles.length);
  });
}

// Orb 拖放
const orbDropZone = document.getElementById('three-container') || document.body;
['dragenter', 'dragover'].forEach(evt => {
  orbDropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    orbDropZone.classList.add('drag-over');
  });
});
['dragleave', 'drop'].forEach(evt => {
  orbDropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    orbDropZone.classList.remove('drag-over');
  });
});
orbDropZone.addEventListener('drop', (e) => {
  const files = Array.from(e.dataTransfer?.files || []);
  if (!files.length) return;
  pendingFiles = files;
  updateAttachBtn(files.length);
  // 自動送出：分析這些檔案
  chatInput.value = chatInput.value || 'Analiza estos archivos.';
  handleChatSend();
});

function releaseChatWaitingState() {
  if (streamSpeedTimer) { clearInterval(streamSpeedTimer); streamSpeedTimer = null; }
  window.dispatchEvent(new CustomEvent('agent-stream', { detail: 0 }));
  isWaiting = false;
  activeRunId = null;
  if (chatInput) {
    chatInput.disabled = false;
    chatInput.readOnly = false;
    chatInput.style.removeProperty('pointer-events');
  }
  if (chatSend) chatSend.textContent = 'Enviar';
  window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
}

function renderDirectAssistantReply(text, runId = '', spokenResponse = '') {
  const clean = String(text || '').trim();
  if (!clean) return;
  if (runId && completedRunId === runId) return;

  if (currentReplyLine) {
    const msgBody = currentReplyLine.querySelector('.msg-body');
    if (msgBody) {
      const timeEl = msgBody.querySelector('.msg-time');
      msgBody.innerHTML = renderMarkdown(clean);
      if (timeEl) msgBody.appendChild(timeEl);
    }
    currentReplyLine.classList.add('markdown-rendered');
    terminalContent.scrollTop = terminalContent.scrollHeight;

    const cfg = getConfig();
    const agentName = cfg?.agent?.name || 'Aester';
    addOrbMessage(`${agentName}: ${clean}`);
    const finalSpoken = spokenResponse || clean;
    speakText(finalSpoken);
    completedRunId = runId || completedRunId;
    publishSharedChatMessage('assistant', clean);
    fetchModelStatus();
    return;
  }

  const line = addChatLine('', 'jin-line');
  if (line) {
    const msgBody = line.querySelector('.msg-body');
    if (msgBody) {
      const timeEl = msgBody.querySelector('.msg-time');
      msgBody.innerHTML = renderMarkdown(clean);
      if (timeEl) msgBody.appendChild(timeEl);
    }
    line.classList.add('markdown-rendered');
    terminalContent.scrollTop = terminalContent.scrollHeight;
  }

  const cfg = getConfig();
  const agentName = cfg?.agent?.name || 'Aester';
  addOrbMessage(`${agentName}: ${clean}`);
  const finalSpoken = spokenResponse || clean;
  speakText(finalSpoken);
  publishSharedChatMessage('assistant', clean);
  completedRunId = runId || completedRunId;
  fetchModelStatus();
}

function renderNativeVoiceAssistantReply(text) {
  const clean = String(text || '').trim();
  if (!clean) return;

  const line = addChatLine('', 'jin-line');
  if (line) {
    const msgBody = line.querySelector('.msg-body');
    if (msgBody) {
      const timeEl = msgBody.querySelector('.msg-time');
      msgBody.innerHTML = renderMarkdown(clean);
      if (timeEl) msgBody.appendChild(timeEl);
    }
    line.classList.add('markdown-rendered');
    terminalContent.scrollTop = terminalContent.scrollHeight;
  }

  const cfg = getConfig();
  const agentName = cfg?.agent?.name || 'Aester';
  addOrbMessage(`${agentName}: ${clean}`);
  publishSharedChatMessage('assistant', clean);
  fetchModelStatus();
}

async function handleChatSend() {
  if (!chatInput || isWaiting) return;
  const msg = chatInput.value.trim();
  const hasFiles = pendingFiles.length > 0;
  if (!msg && !hasFiles) return;

  // 用戶互動時提前初始化 AudioContext（解決手機 autoplay 限制）
  window.dispatchEvent(new Event('user-interaction'));

  // 顯示附件資訊（含圖片預覽）
  if (hasFiles) {
    const imageUrls = [];
    const fileNames = [];
    pendingFiles.forEach(f => {
      fileNames.push(f.name);
      if (f.type.startsWith('image/')) {
        imageUrls.push(URL.createObjectURL(f));
      }
    });
    addChatLine(msg || `📎 ${fileNames.join(', ')}`, 'user-line', imageUrls);
  } else {
    addChatLine(msg, 'user-line');
  }
  chatInput.value = '';

  isWaiting = true;
  window.dispatchEvent(new CustomEvent('agent-state', { detail: 'thinking' }));
  if (chatSend) chatSend.textContent = '...';

  // 不預建回覆行，等 SSE 第一個 chunk 再建
  currentReplyLine = null;
  replyBuffer = '';

  completedRunId = null;
  const controller = new AbortController();
  const requestTimeout = setTimeout(() => controller.abort(), 30000);
  let responseRunId = null;

  try {
    await loadActiveIdentity();
    const requestContext = chatRequestContext();
    let res;
    if (hasFiles) {
      // 帶檔案 → FormData
      const formData = new FormData();
      formData.append('message', msg);
      formData.append('user_id', requestContext.user_id);
      formData.append('session_id', requestContext.session_id);
      formData.append('conversation_id', requestContext.conversation_id);
      pendingFiles.forEach(f => formData.append('files', f));
      res = await fetch('/api/chat/upload', { method: 'POST', body: formData, signal: controller.signal });
      // 清除附件
      pendingFiles = [];
      if (chatAttach) { updateAttachBtn(0); }
      if (chatFileInput) chatFileInput.value = '';
    } else {
      res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ message: msg, ...requestContext }),
      });
    }

    const result = await res.json();
    responseRunId = result.runId || null;

    if (!res.ok) {
      const message = String(result.error || 'No pude completar la respuesta.').slice(0, 140);
      addChatLine(`No pude completar la respuesta: ${message}`, 'system-line');
      currentReplyLine = null;
      return;
    }

    // 記錄 runId，等 SSE 串流
    activeRunId = responseRunId;

    // 超時 fallback
    const responseText = extractAesterText(result);
    if (responseText && completedRunId !== responseRunId) {
      renderDirectAssistantReply(responseText, responseRunId, result.spokenResponse);
      currentReplyLine = null;
      replyBuffer = '';
    }

  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    const message = timedOut
      ? 'La solicitud al backend local tardó demasiado. Puedes intentarlo nuevamente.'
      : `No pude conectar con el backend local: ${String(err?.message || 'backend local no disponible').slice(0, 140)}`;
    addChatLine(message, 'system-line');
    currentReplyLine = null;
  } finally {
    clearTimeout(requestTimeout);
    releaseChatWaitingState();
  }
}

export async function submitChatMessage(message) {
  const clean = String(message || '').trim();
  if (!clean || !chatInput || isWaiting) return false;
  chatInput.value = clean;
  await handleChatSend();
  return true;
}

export function toggleChatVoice() {
  if (!chatMic || chatMic.disabled) return false;
  chatMic.click();
  return true;
}

export async function stopChatVoice() {
  try { window.speechSynthesis?.cancel?.(); } catch {}
  if (window.__AESTER_DESKTOP_APP__ === true) {
    await callNativeVoice('cancel');
    await callNativeVoice('stopSpeaking');
  } else {
    stopRecognition();
  }
  nativeVoiceListening = false;
  nativeVoiceSpeaking = false;
  window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
  return true;
}


// ── Micrófono local (Web Speech API) ──
let recognition = null;
let micListening = false;
let finalVoiceTranscript = '';
let continuousListenMode = false;
let wakeArmedUntil = 0;
let restartMicAfterReply = false;
let lastWakeAt = 0;
let lastVoiceSubmitAt = 0;
let voiceRestartTimer = null;
let micSilenceTimer = null;
let voiceErrorActive = false;
let voiceTimedOut = false;
let nativeVoiceListening = false;
let nativeVoiceSpeaking = false;
const MIC_IDLE_TIMEOUT_MS = 10000;
const VOICE_UI_CLASSES = [
  'listening',
  'processing',
  'voice-active',
  'wake-active',
  'voice-disabled',
  'voice-blocked',
  'blocked',
];

function foldVoiceText(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function stripWakePhrase(text) {
  return String(text || '')
    .replace(/\b(hola|oye|hey)\s+(aester|esther)\b[,\s]*/i, '')
    .replace(/^\s*(aester|esther)\b[,\s]*/i, '')
    .trim();
}

function shouldWakeAester(text) {
  return /\b(hola|oye|hey)\s+(aester|esther)\b/i.test(foldVoiceText(text))
    || /^\s*(aester|esther)\s*$/i.test(foldVoiceText(text));
}

function setVoiceStatus(state) {
  const labels = {
    idle: 'Listo',
    listening: 'Escuchando',
    transcribing: 'Transcribiendo',
    transcribing_partial: 'Transcribiendo',
    transcribing_final: 'Transcribiendo',
    thinking: 'Procesando',
    processing: 'Procesando',
    responding: 'Hablando',
    speaking: 'Hablando',
    silence: 'Silencio',
    error: 'Error de microfono',
  };
  if (terminalStatus) terminalStatus.textContent = labels[state] || 'Listo';
}

function clearMicSilenceTimer() {
  if (!micSilenceTimer) return;
  clearTimeout(micSilenceTimer);
  micSilenceTimer = null;
}

function clearVoiceUiClasses() {
  const targets = [
    document.documentElement,
    document.body,
    document.getElementById('app'),
    document.querySelector('.app'),
    document.querySelector('.jarvis-interface'),
    document.querySelector('.interface-container'),
    document.querySelector('.terminal-panel.chat-panel'),
  ].filter(Boolean);

  targets.forEach((target) => {
    target.classList.remove(...VOICE_UI_CLASSES);
    target.removeAttribute('inert');
    target.style.removeProperty('pointer-events');
    target.style.removeProperty('filter');
    target.style.removeProperty('opacity');
    target.style.removeProperty('backdrop-filter');
  });

  document
    .querySelectorAll('[data-voice-overlay], .voice-overlay, .microphone-overlay, .speech-overlay')
    .forEach((overlay) => {
      overlay.classList.remove('active', 'visible', 'open');
      overlay.setAttribute('hidden', '');
      overlay.style.display = 'none';
      overlay.style.pointerEvents = 'none';
    });

  if (chatInput) {
    chatInput.disabled = false;
    chatInput.readOnly = false;
    chatInput.style.removeProperty('pointer-events');
  }
}

function resetMicUi(status = 'idle') {
  clearVoiceUiClasses();
  chatMic?.classList.remove('listening', 'mic-error');
  chatMic?.classList.toggle('continuous', continuousListenMode);
  chatMic?.removeAttribute('aria-busy');
  if (chatInput) {
    chatInput.placeholder = continuousListenMode ? 'Di Hola Aester...' : 'Escribe tu mensaje...';
  }
  setVoiceStatus(status);
}

function scheduleMicSilenceTimeout(timeoutMs = MIC_IDLE_TIMEOUT_MS) {
  clearMicSilenceTimer();
  micSilenceTimer = setTimeout(() => {
    voiceTimedOut = true;
    finalVoiceTranscript = '';
    wakeArmedUntil = 0;
    restartMicAfterReply = false;
    continuousListenMode = false;
    addChatLine('No detecte voz. Puedes escribir o intentar de nuevo.', 'system-line');
    try {
      recognition?.abort?.();
    } catch {
      // Limpieza visual aunque Web Speech falle.
    } finally {
      micListening = false;
      resetMicUi('idle');
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    }
  }, timeoutMs);
}

function scheduleRecognitionRestart(delay = 650) {
  if (voiceRestartTimer) clearTimeout(voiceRestartTimer);
  voiceRestartTimer = setTimeout(() => {
    voiceRestartTimer = null;
    startRecognition(true);
  }, delay);
}

function startRecognition(continuous = false) {
  if (!voiceRuntimeConfig.enabled || !recognition || micListening) return false;
  finalVoiceTranscript = '';
  voiceErrorActive = false;
  voiceTimedOut = false;
  recognition.continuous = continuous;
  recognition.interimResults = false;
  try {
    micListening = true;
    chatMic?.classList.add('listening');
    chatMic?.classList.toggle('continuous', continuousListenMode);
    if (chatInput) chatInput.placeholder = 'Aester te escucha...';
    setVoiceStatus('listening');
    scheduleMicSilenceTimeout(continuous ? 12000 : MIC_IDLE_TIMEOUT_MS);
    recognition.start();
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'listening' }));
    return true;
  } catch {
    micListening = false;
    voiceErrorActive = true;
    clearMicSilenceTimer();
    resetMicUi('idle');
    addChatLine('No pude iniciar el microfono. Puedes seguir escribiendo normalmente.', 'system-line');
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    return false;
  }
}

function stopRecognition() {
  if (!recognition) return;
  clearMicSilenceTimer();
  try {
    if (micListening) recognition.stop();
    else recognition.abort?.();
  } catch {
    micListening = false;
    resetMicUi('idle');
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
  }
}

function toggleContinuousListenMode() {
  if (!voiceRuntimeConfig.enabled || !voiceRuntimeConfig.wakeWordEnabled) return;
  continuousListenMode = !continuousListenMode;
  wakeArmedUntil = 0;
  chatMic.classList.toggle('continuous', continuousListenMode);
  chatMic.title = continuousListenMode
    ? 'Modo escucha activo. Di Hola Aester para hablar.'
    : 'Hablar con Aester. Doble clic activa modo escucha.';
  if (continuousListenMode) startRecognition(true);
  else {
    stopRecognition();
    resetMicUi('idle');
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
  }
  setVoiceStatus(continuousListenMode ? 'listening' : 'idle');
}

function installMicFallback(message, title) {
  chatMic.addEventListener('click', () => {
    try {
      continuousListenMode = false;
      restartMicAfterReply = false;
      wakeArmedUntil = 0;
      finalVoiceTranscript = '';
      resetMicUi('idle');
      addChatLine(message, 'system-line');
    } catch {
      // La UI debe volver a texto aunque el aviso falle.
    } finally {
      clearMicSilenceTimer();
      micListening = false;
      voiceErrorActive = false;
      voiceTimedOut = false;
      resetMicUi('idle');
      chatMic.classList.remove('mic-disabled', 'listening', 'mic-error', 'continuous');
      chatMic.removeAttribute('aria-disabled');
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
      chatInput.disabled = false;
      chatInput.readOnly = false;
      chatInput.focus();
    }
  });
  chatMic.classList.remove('mic-disabled', 'listening', 'mic-error', 'continuous');
  chatMic.removeAttribute('aria-disabled');
  chatMic.title = title;
  resetMicUi('idle');
}

function parseNativeVoicePayload(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return { success: false, message: 'Respuesta invalida del puente de voz.' };
  }
}

function getNativeVoiceBridge() {
  return window.__AESTER_NATIVE_VOICE_BRIDGE__ || null;
}

function callNativeVoice(method, ...args) {
  return new Promise((resolve) => {
    const bridge = getNativeVoiceBridge();
    if (!bridge || typeof bridge[method] !== 'function') {
      resolve({
        success: false,
        message: 'Voz nativa desktop no conectada todavia.',
      });
      return;
    }
    try {
      bridge[method](...args, (rawResult) => {
        resolve(parseNativeVoicePayload(rawResult));
      });
    } catch (error) {
      resolve({
        success: false,
        message: String(error?.message || 'No pude usar la voz nativa.').slice(0, 140),
      });
    }
  });
}

function applyNativeVoiceVisualState(state, message = '') {
  clearVoiceUiClasses();
  chatMic?.classList.toggle('listening', state === 'listening');
  chatMic?.classList.toggle('continuous', false);
  if (chatInput) {
    chatInput.disabled = false;
    chatInput.readOnly = false;
    chatInput.placeholder = state === 'listening' ? 'Aester te escucha...' : 'Escribe tu mensaje...';
  }
  setVoiceStatus(state || 'idle');
  const agentState = state === 'thinking' || state === 'transcribing' || state === 'transcribing_partial' || state === 'transcribing_final'
    ? 'thinking'
    : state === 'speaking'
      ? 'responding'
      : state === 'listening'
        ? 'listening'
        : state === 'error'
          ? 'error'
          : 'idle';
  window.dispatchEvent(new CustomEvent('agent-state', { detail: agentState }));
  if (message && terminalStatus) terminalStatus.textContent = message;
}

async function startNativeVoicePushToTalk() {
  resetMicUi('idle');
  const statusResult = await callNativeVoice('status');
  const status = statusResult.status || {};
  if (!statusResult.success || !status.ready) {
    const message = status.message || statusResult.message || 'Voz nativa no configurada.';
    addChatLine(message, 'system-line');
    resetMicUi('error');
    setTimeout(() => resetMicUi('idle'), 1400);
    chatInput?.focus();
    return;
  }

  const result = await callNativeVoice('startPushToTalk');
  if (!result.success) {
    addChatLine(result.message || 'No pude iniciar la voz nativa.', 'system-line');
    resetMicUi('error');
    setTimeout(() => resetMicUi('idle'), 1400);
  }
}

function installNativeDesktopMic() {
  chatMic.addEventListener('click', async () => {
    try {
      if (nativeVoiceListening) {
        await callNativeVoice('cancel');
        nativeVoiceListening = false;
        applyNativeVoiceVisualState('idle', 'Listo');
        return;
      }
      if (nativeVoiceSpeaking) {
        await callNativeVoice('stopSpeaking');
        nativeVoiceSpeaking = false;
        applyNativeVoiceVisualState('idle', 'Listo');
        return;
      }
      await startNativeVoicePushToTalk();
    } catch {
      nativeVoiceListening = false;
      nativeVoiceSpeaking = false;
      resetMicUi('error');
      addChatLine('No pude activar la voz nativa. Puedes seguir escribiendo.', 'system-line');
      setTimeout(() => resetMicUi('idle'), 1400);
    } finally {
      chatInput.disabled = false;
      chatInput.readOnly = false;
    }
  });
  chatMic.classList.remove('mic-disabled', 'listening', 'mic-error', 'continuous');
  chatMic.removeAttribute('aria-disabled');
  chatMic.title = 'Voz nativa desktop. Click para hablar; click durante escucha para cancelar.';
  resetMicUi('idle');
}

window.addEventListener('aester-native-voice-ready', (event) => {
  if (window.__AESTER_DESKTOP_APP__ !== true || !chatMic) return;
  const ready = event.detail?.ready === true;
  chatMic.title = ready
    ? 'Voz nativa desktop. Click para hablar; click durante escucha para cancelar.'
    : 'Voz nativa desktop conectandose. El texto sigue activo.';
  if (ready) callNativeVoice('configure', JSON.stringify(voicePreferences)).catch(() => {});
});

window.addEventListener('aester-native-voice-event', (event) => {
  if (window.__AESTER_DESKTOP_APP__ !== true) return;
  const payload = event.detail || {};
  const state = payload.state || 'idle';
  const message = payload.message || '';

  if (payload.type === 'transcript') {
    const text = extractAesterText(payload);
    if (text) {
      chatInput.value = text;
      if (payload.final === true && payload.autoSend === true) {
        addChatLine(text, 'user-line');
        chatInput.value = '';
      }
    }
    if (payload.final === true) {
      nativeVoiceListening = false;
      nativeVoiceSpeaking = false;
      resetMicUi('idle');
      chatInput.disabled = false;
      chatInput.readOnly = false;
      if (text && !isWaiting) {
        handleChatSend();
      } else {
        chatInput.focus();
        window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
      }
    }
    return;
  }

  if (payload.type === 'partial_transcript') {
    const text = extractAesterText(payload);
    if (text) {
      chatInput.value = text;
      setVoiceStatus('transcribing_partial');
    }
    return;
  }

  if (payload.type === 'response') {
    renderNativeVoiceAssistantReply(extractAesterText(payload));
    return;
  }

  if (payload.type === 'error') {
    nativeVoiceListening = false;
    nativeVoiceSpeaking = false;
    addChatLine(message || 'No pude usar la voz nativa. Puedes seguir escribiendo.', 'system-line');
    resetMicUi('error');
    setTimeout(() => resetMicUi('idle'), 1400);
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    return;
  }

  nativeVoiceListening = state === 'listening' || state === 'transcribing' || state === 'transcribing_partial' || state === 'transcribing_final';
  nativeVoiceSpeaking = state === 'speaking';
  applyNativeVoiceVisualState(state, message);
  if (state === 'idle') {
    nativeVoiceListening = false;
    nativeVoiceSpeaking = false;
    resetMicUi('idle');
  }
});

function initAesterMic() {
  if (!chatMic || !chatInput) return;
  if (chatMic.dataset.aesterMicReady === '1') return;
  chatMic.dataset.aesterMicReady = '1';

  if (window.__AESTER_DESKTOP_APP__ === true) {
    installNativeDesktopMic();
    return;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    const isDesktop = window.__AESTER_DESKTOP_APP__ === true;
    const message = isDesktop
      ? 'La voz nativa desktop aun no esta activa. Abre Aester en Chrome para usar dictado o activa el proveedor STT local.'
      : 'Microfono no disponible en este navegador. Puedes seguir escribiendo normalmente.';
    const title = isDesktop
      ? 'Voz desktop pendiente. El chat de texto sigue activo.'
      : 'Microfono no disponible en este navegador.';
    installMicFallback(message, title);
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = 'es-CL';
  recognition.interimResults = false;
  recognition.continuous = false;

  recognition.onstart = () => {
    micListening = true;
    voiceErrorActive = false;
    voiceTimedOut = false;
    chatMic.classList.add('listening');
    chatMic.classList.toggle('continuous', continuousListenMode);
    chatInput.placeholder = 'Aester te escucha...';
    setVoiceStatus('listening');
    scheduleMicSilenceTimeout(continuousListenMode ? 12000 : MIC_IDLE_TIMEOUT_MS);
    window.dispatchEvent(new CustomEvent('agent-state', { detail: 'listening' }));
  };

  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (!event.results[i].isFinal) continue;
      transcript += event.results[i][0].transcript;
      finalVoiceTranscript += ` ${event.results[i][0].transcript}`;
    }
    const visibleTranscript = (finalVoiceTranscript || transcript).trim();
    if (!visibleTranscript) return;
    clearMicSilenceTimer();
    chatInput.value = visibleTranscript;

    if (!continuousListenMode) {
      stopRecognition();
      return;
    }

    const now = Date.now();
    if (now - lastVoiceSubmitAt < 1200) {
      scheduleMicSilenceTimeout(12000);
      return;
    }
    if (shouldWakeAester(visibleTranscript)) {
      if (now - lastWakeAt < 1800) {
        scheduleMicSilenceTimeout(12000);
        return;
      }
      lastWakeAt = now;
      const command = stripWakePhrase(visibleTranscript);
      if (command) {
        chatInput.value = command;
        restartMicAfterReply = true;
        lastVoiceSubmitAt = now;
        stopRecognition();
        handleChatSend();
      } else {
        wakeArmedUntil = now + 9000;
        chatInput.value = '';
        finalVoiceTranscript = '';
        addChatLine('Te escucho.', 'system-line');
        speakText('Te escucho.');
        setVoiceStatus('listening');
        scheduleMicSilenceTimeout(MIC_IDLE_TIMEOUT_MS);
      }
      return;
    }

    if (wakeArmedUntil > now) {
      chatInput.value = visibleTranscript;
      wakeArmedUntil = 0;
      restartMicAfterReply = true;
      lastVoiceSubmitAt = now;
      stopRecognition();
      handleChatSend();
      return;
    }

    scheduleMicSilenceTimeout(12000);
  };

  recognition.onerror = (event) => {
    voiceErrorActive = true;
    clearMicSilenceTimer();
    micListening = false;
    continuousListenMode = false;
    restartMicAfterReply = false;
    wakeArmedUntil = 0;
    finalVoiceTranscript = '';
    const reason = event?.error === 'not-allowed'
      ? 'Permiso de microfono bloqueado. Activalo en el navegador o en la app.'
      : event?.error === 'no-speech'
        ? 'No detecte voz. Puedes intentarlo de nuevo o escribir.'
      : 'No pude escuchar bien. Intenta de nuevo.';
    try {
      addChatLine(reason, 'system-line');
    } finally {
      resetMicUi('error');
      chatMic.classList.add('mic-error');
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'error' }));
      setTimeout(() => {
        if (!micListening && !isWaiting) {
          chatMic.classList.remove('mic-error');
          resetMicUi('idle');
          window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
        }
      }, 1200);
    }
  };

  recognition.onend = () => {
    clearMicSilenceTimer();
    micListening = false;
    resetMicUi(continuousListenMode ? 'listening' : 'idle');

    if (voiceErrorActive || voiceTimedOut) {
      finalVoiceTranscript = '';
      voiceErrorActive = false;
      voiceTimedOut = false;
      setTimeout(() => {
        if (!micListening && !isWaiting) setVoiceStatus('idle');
      }, 900);
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
      return;
    }

    const spoken = finalVoiceTranscript.trim();
    if (!continuousListenMode && spoken && !isWaiting) {
      chatInput.value = spoken;
      finalVoiceTranscript = '';
      lastVoiceSubmitAt = Date.now();
      handleChatSend();
      return;
    }

    if (continuousListenMode && !restartMicAfterReply && !isWaiting) {
      scheduleRecognitionRestart(700);
      return;
    }

    if (!isWaiting) {
      setVoiceStatus(continuousListenMode ? 'listening' : 'idle');
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    }
  };

  chatMic.title = 'Hablar con Aester. Doble clic activa modo escucha.';

  chatMic.addEventListener('click', () => {
    try {
      if (continuousListenMode) return;
      if (micListening) {
        stopRecognition();
      } else {
        startRecognition(false);
      }
    } catch {
      clearMicSilenceTimer();
      micListening = false;
      resetMicUi('idle');
      addChatLine('El microfono no pudo activarse. Puedes seguir escribiendo normalmente.', 'system-line');
      window.dispatchEvent(new CustomEvent('agent-state', { detail: 'idle' }));
    }
  });
}

// ── 初始化打字動畫 ──
chatMic?.addEventListener('dblclick', (event) => {
  event.preventDefault();
  try {
    if (!recognition) {
      addChatLine('Modo escucha no disponible en este navegador.', 'system-line');
      return;
    }
    toggleContinuousListenMode();
  } catch {
    continuousListenMode = false;
    micListening = false;
    clearMicSilenceTimer();
    resetMicUi('error');
    addChatLine('No pude activar el modo escucha.', 'system-line');
    setTimeout(() => resetMicUi('idle'), 1200);
  }
});

window.addEventListener('agent-state', (event) => {
  setVoiceStatus(event.detail || 'idle');
  if ((event.detail === 'idle' || event.detail === 'error') && !micListening) {
    clearVoiceUiClasses();
  }
  if (event.detail !== 'idle' || !continuousListenMode || !restartMicAfterReply) return;
  if (isWaiting) return;
  restartMicAfterReply = false;
  scheduleRecognitionRestart(900);
});

let lastUserActionTime = Date.now();
export function updateUserActivity() {
  lastUserActionTime = Date.now();
}

// ── 初始化 ──
function initChatInputToggle() {
  const panel = document.querySelector('.terminal-panel.chat-panel');
  const header = panel?.querySelector('.terminal-header');
  if (!panel || !header || header.querySelector('.chat-input-toggle')) return;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'chat-input-toggle';
  toggle.textContent = '⌨';
  toggle.title = 'Mostrar u ocultar input';
  toggle.setAttribute('aria-label', 'Mostrar u ocultar input del chat');

  const sync = (hidden) => {
    panel.classList.toggle('chat-input-hidden', hidden);
    toggle.classList.toggle('is-hidden', hidden);
    toggle.setAttribute('aria-pressed', hidden ? 'true' : 'false');
  };

  const savedUi = getLocalUiSettings();
  sync(savedUi.chatInputHidden ?? localStorage.getItem(CHAT_INPUT_HIDDEN_KEY) === '1');

  toggle.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const hidden = !panel.classList.contains('chat-input-hidden');
    localStorage.setItem(CHAT_INPUT_HIDDEN_KEY, hidden ? '1' : '0');
    persistUiSettings({ chatInputHidden: hidden });
    sync(hidden);
    if (!hidden) chatInput?.focus();
  });

  header.insertBefore(toggle, header.querySelector('#terminal-status'));
}

function applyVoiceRuntimeConfig(status = {}) {
  const voice = status.voice || status.performance?.voice || {};
  voiceRuntimeConfig = { ...voiceRuntimeConfig, ...voice };

  const silenceActive = voiceRuntimeConfig.silenceMode === true;
  const preferencesAllowTts = voicePreferences.ttsEnabled !== false;

  if (silenceActive) {
    ttsEnabled = false;
    ttsEngine = 'silent';
    setVoiceStatus('silence');
    return;
  }

  // Recuperar la voz cuando Aester sale del modo silencio.
  ttsEnabled = preferencesAllowTts;

  if (!ttsEngine || ttsEngine === 'silent') {
    ttsEngine = 'edge';
  }

  setVoiceStatus('idle');

  refreshTtsEngine()
    .then((engine) => {
      if (engine && engine !== 'silent') {
        ttsEngine = engine;
        ttsEnabled = preferencesAllowTts;
      }
    })
    .catch(() => {
      ttsEngine = 'edge';
      ttsEnabled = preferencesAllowTts;
    });
}

function maybeVoiceGreeting(agentName = 'Aester') {
  if (!voiceRuntimeConfig.enabled || !voiceRuntimeConfig.autoGreeting || voiceRuntimeConfig.silenceMode) return;
  const last = Number(localStorage.getItem(VOICE_GREETING_KEY) || 0);
  const now = Date.now();
  if (now - last < 10 * 60 * 1000) return;
  localStorage.setItem(VOICE_GREETING_KEY, String(now));
  setTimeout(() => {
    speakText(`Hola, estoy listo. Que hacemos hoy?`);
  }, 1300);
}

function maybeStartConfiguredListening() {
  if (!voiceRuntimeConfig.enabled || !voiceRuntimeConfig.wakeWordEnabled || !voiceRuntimeConfig.continuousListening) return;
  if (continuousListenMode || !recognition) return;
  continuousListenMode = true;
  chatMic?.classList.add('continuous');
  chatInput.placeholder = 'Di Hola Aester...';
  scheduleRecognitionRestart(1200);
}

export function initChat() {
  initChatInputToggle();
  void loadActiveIdentity();

  // 監聽外部模組的 terminal 訊息（解耦用，避免循環依賴）
  window.addEventListener('terminal-message', (e) => {
    const { message, isCommand } = e.detail;
    addTerminalMessage(message, isCommand);
  });

  if (chatSend) chatSend.addEventListener('click', handleChatSend);
  initAesterMic();
  if (chatInput) {
    // IME 輸入中（注音/日文等）按 Enter 是確認選字，不送出
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) handleChatSend();
    });

    // Ctrl+V / Cmd+V 貼圖支援
    chatInput.addEventListener('paste', (e) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imageItems = items.filter(item => item.type.startsWith('image/'));
      if (!imageItems.length) return;

      e.preventDefault();
      const files = imageItems.map(item => item.getAsFile()).filter(Boolean);
      pendingFiles = [...pendingFiles, ...files];
      updateAttachBtn(pendingFiles.length);
      // 顯示通知
      addChatLine(`Pegaste ${files.length} imagen(es). Escribe un mensaje y envia.`, 'system-line');
    });
  }

  // 初始化系統訊息（config 已載入）
  const cfg = getConfig();
  const agentName = cfg?.agent?.name || 'Aester';
  const agentEmoji = cfg?.agent?.emoji || '🤖';

  // 直接顯示系統訊息，不用打字動畫
  setTimeout(() => {
    addChatLine(`${agentName} está listo para escucharte.`, 'system-line');
  }, 1000);

  // 手機版：點 header 收合/展開聊天面板
  if (window.matchMedia('(max-width: 768px)').matches) {
    const chatHeader = document.querySelector('.terminal-panel.chat-panel .terminal-header');
    if (chatHeader) {
      let swiped = false;

      chatHeader.addEventListener('click', () => {
        if (swiped) { swiped = false; return; }
        const panel = document.querySelector('.terminal-panel.chat-panel');
        if (panel) {
          panel.classList.remove('chat-fullscreen');
          panel.classList.toggle('chat-collapsed');
        }
      });

      // 手機版：上滑 header 展開全螢幕，下滑縮回
      let touchStartY = 0;
      chatHeader.addEventListener('touchstart', (e) => {
        touchStartY = e.touches[0].clientY;
        swiped = false;
      }, { passive: true });
      chatHeader.addEventListener('touchend', (e) => {
        const deltaY = touchStartY - e.changedTouches[0].clientY;
        const panel = document.querySelector('.terminal-panel.chat-panel');
        if (!panel) return;
        if (deltaY > 50) {
          swiped = true;
          panel.classList.remove('chat-collapsed');
          panel.classList.add('chat-fullscreen');
        } else if (deltaY < -50) {
          swiped = true;
          panel.classList.remove('chat-fullscreen');
        }
      }, { passive: true });
    }
  }

  // 歷史訊息數量選擇器
  const historyLimit = document.getElementById('history-limit');
  if (historyLimit) {
    const saved = localStorage.getItem('jarvis-history-limit');
    if (saved) historyLimit.value = saved;
    historyLimit.addEventListener('change', () => {
      localStorage.setItem('jarvis-history-limit', historyLimit.value);
    });
  }

  // 載入歷史訊息，完成後再連 SSE
  loadHistory().then(() => {
    setTimeout(connectSSE, 500);
  });

  // 初始化 Model Status
  setTimeout(fetchModelStatus, 3500);

  // 檢查後端狀態
  setTimeout(async () => {
    try {
      const data = await fetchJsonWithTimeout('/api/status', 3500);
      if (!data) throw new Error('status unavailable');
      if (data.gateway) {
        addChatLine('Motor local conectado ✓', 'system-line');
        addOrbMessage('Aester conectado ✓');
      } else {
        addChatLine('Conectando con el motor local...', 'system-line');
      }
      applyVoiceRuntimeConfig(data);
      maybeVoiceGreeting(agentName);
      maybeStartConfiguredListening();
    } catch {
      addChatLine('Modo demo: backend local no disponible', 'system-line');
      addOrbMessage('Modo demo');
    }
  }, 3000);
}
