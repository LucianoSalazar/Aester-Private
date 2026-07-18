import os from 'os';
import { execFile } from 'child_process';
import { mkdtemp, unlink, rmdir, readFile } from 'fs/promises';
import { createReadStream } from 'fs';
import path from 'path';

const TTS_ENGINES = {
  browser: {
    name: 'Voz basica',
    description: 'Web Speech API en el navegador. Rapida, liviana y sin instalacion.',
    available: true,
    local: true,
  },
  edge: {
    name: 'Edge TTS',
    description: 'Voz semilocal/online configurable. Requiere paquete Python edge-tts e internet.',
    available: true,
    local: false,
  },
  piper: {
    name: 'Voz premium futura',
    description: 'Piper local preparado para una fase futura. No descarga modelos automaticamente.',
    available: false,
    local: true,
  },
  silent: {
    name: 'Silencio',
    description: 'Desactiva la voz sin romper el chat.',
    available: true,
    local: true,
  },
  macos: {
    name: 'macOS Say',
    description: 'Motor local de macOS.',
    available: process.platform === 'darwin',
    local: true,
  },
};

let currentEngine = 'edge';
let macosVoice = 'Samantha';
let edgeVoice = 'es-UY-MateoNeural';
let edgeRate = '-5%';
let edgePitch = '-2Hz';
let maxChars = 500;

export function initTTS(config = {}) {
  const configured = process.env.AESTER_TTS_ENGINE || config.engine || 'edge';
  currentEngine = TTS_ENGINES[configured]?.available
    ? configured
    : (process.platform === 'darwin' ? 'macos' : 'browser');
  macosVoice = config.voice || 'Samantha';
  edgeVoice = process.env.AESTER_EDGE_TTS_VOICE || config.edgeVoice || 'es-UY-MateoNeural';
  edgeRate = process.env.AESTER_EDGE_TTS_RATE || config.edgeRate || '-5%';
  edgePitch = process.env.AESTER_EDGE_TTS_PITCH || config.edgePitch || '-2Hz';
  maxChars = Number(process.env.AESTER_TTS_MAX_CHARS || config.maxChars || 500);
}

export function stripMarkdown(str = '') {
  return String(str)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]+)\]\(.*?\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/^[\s]*[-*+]\s+/gm, '')
    .replace(/^[\s]*\d+\.\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/^---+$/gm, '')
    .replace(/\|/g, '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function stripEmoji(str = '') {
  return String(str).replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '').replace(/\s{2,}/g, ' ').trim();
}

export function getEngines() {
  return {
    current: currentEngine,
    voice: getCurrentVoice(),
    maxChars,
    engines: Object.entries(TTS_ENGINES).map(([id, engine]) => ({
      id,
      ...engine,
      selected: id === currentEngine,
    })),
  };
}

export function setEngine(engine) {
  if (!TTS_ENGINES[engine]) throw new Error('unknown engine');
  if (!TTS_ENGINES[engine].available) throw new Error('engine not available');
  currentEngine = engine;
  return currentEngine;
}

export function getCurrentVoice() {
  if (currentEngine === 'edge') return edgeVoice;
  if (currentEngine === 'macos') return macosVoice;
  return '';
}

export async function synthesizeToResponse(text, voice, res) {
  const cleanText = stripMarkdown(text).slice(0, maxChars);
  if (!cleanText) {
    res.status(400).json({ error: 'no speakable text' });
    return;
  }

  if (currentEngine === 'silent') {
    res.status(204).end();
    return;
  }

  if (currentEngine === 'browser') {
    res.status(409).json({ error: 'browser_tts_required', engine: 'browser' });
    return;
  }

  if (currentEngine === 'piper') {
    res.status(501).json({ error: 'piper_not_configured', engine: 'piper' });
    return;
  }

  const dir = await mkdtemp(path.join(os.tmpdir(), 'aester-tts-'));
  try {
    let audioPath;
    if (currentEngine === 'edge') {
      audioPath = path.join(dir, 'speech.mp3');
      await runEdgeTts(cleanText, voice || edgeVoice, audioPath);
      res.setHeader('Content-Type', 'audio/mpeg');
    } else {
      const aiff = path.join(dir, 'speech.aiff');
      audioPath = path.join(dir, 'speech.mp3');
      await execAsync('say', ['-v', voice || macosVoice, '-o', aiff, cleanText]);
      await execAsync('ffmpeg', ['-i', aiff, '-y', '-q:a', '4', audioPath]);
      try { await unlink(aiff); } catch {}
      res.setHeader('Content-Type', 'audio/mpeg');
    }

    const stream = createReadStream(audioPath);
    stream.pipe(res);
    stream.on('end', async () => {
      try { await unlink(audioPath); } catch {}
      try { await rmdir(dir); } catch {}
    });
  } catch (err) {
    try { await rmdir(dir); } catch {}
    res.status(500).json({
      error: err.message,
      engine: currentEngine,
      fallback: 'browser',
      hint: currentEngine === 'edge'
        ? 'Instala edge-tts o selecciona Voz basica.'
        : 'Selecciona Voz basica.',
    });
  }
}

export async function ttsSentence(text, voice) {
  const clean = stripMarkdown(text).slice(0, maxChars);
  if (!clean || currentEngine === 'silent' || currentEngine === 'browser' || currentEngine === 'piper') {
    return Buffer.alloc(0);
  }

  const dir = await mkdtemp(path.join(os.tmpdir(), 'aester-vtts-'));
  const aiff = path.join(dir, 'speech.aiff');
  const audioPath = path.join(dir, currentEngine === 'edge' ? 'speech.mp3' : 'speech.m4a');
  try {
    if (currentEngine === 'edge') {
      await runEdgeTts(clean, voice || edgeVoice, audioPath);
    } else {
      await execAsync('say', ['-v', voice || macosVoice, '-o', aiff, clean]);
      await execAsync('ffmpeg', ['-i', aiff, '-y', '-c:a', 'aac', '-b:a', '64k', audioPath]);
    }
    return await readFile(audioPath);
  } finally {
    try { await unlink(aiff); } catch {}
    try { await unlink(audioPath); } catch {}
    try { await rmdir(dir); } catch {}
  }
}

export function splitSentences(text) {
  return String(text || '').split(/(?<=[.!?\n])\s*/).filter((sentence) => sentence.trim().length > 0);
}

function execAsync(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 12000 }, (err) => (err ? reject(err) : resolve()));
  });
}

async function runEdgeTts(text, voice, outputPath) {
  const baseArgs = ['-m', 'edge_tts', '--text', text, '--voice', voice, `--rate=${edgeRate}`, `--pitch=${edgePitch}`, '--write-media', outputPath];
  const commands = process.platform === 'win32'
    ? [['py', baseArgs], ['python', baseArgs], ['python3', baseArgs]]
    : [['python3', baseArgs], ['python', baseArgs]];

  let lastError = null;
  for (const [cmd, args] of commands) {
    try {
      await execAsync(cmd, args);
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`edge-tts no disponible: ${lastError?.message || 'comando Python no encontrado'}`);
}

