import { Router } from 'express';
import multer from 'multer';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { unlink } from 'fs/promises';
import { gwRequest, isReady } from '../gateway.js';
import { addVoiceHandler, removeVoiceHandler } from '../sse.js';
import { getCurrentVoice, splitSentences, ttsSentence } from '../tts.js';
import { handleAesterChat } from '../aester/core.js';
import { localVoiceStatus } from '../aester/voice/voice_status.js';
import { classifyConversationIntent } from '../aester/conversation/intent_router.js';
import { isNaturalMemoryOrIdentityQuestion } from '../aester/memory/memory_commands.js';
import { detectSafeActionIntent } from '../aester/actions/chat_action_intent.js';

const router = Router();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 10 * 1024 * 1024 } });
const WHISPER_MODEL = path.join(os.homedir(), '.whisper-models', 'ggml-base.bin');

function shouldUseLocalVoiceAnswer(message = '') {
  const text = String(message || '').trim();
  if (!text) return false;
  const folded = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[Â¿?Â¡!.,;:]+$/g, '')
    .trim();
  if (/^(responde solo con listo|di listo|solo di listo|contesta listo)$/.test(folded)) return true;
  if (detectSafeActionIntent(text)) return true;
  if (isNaturalMemoryOrIdentityQuestion(text)) return true;

  try {
    const intent = classifyConversationIntent(text);
    return [
      'affection_question',
      'relationship_question',
      'user_meaning_question',
      'identity_question',
      'purpose_question',
      'project_meaning',
      'project_aester',
      'personal_identity',
      'existential_about_aester',
      'emotional_support',
      'technical_programming',
      'memory_command',
      'app_action',
      'file_action',
    ].includes(intent.kind);
  } catch {
    return false;
  }
}

function extractAesterText(data = {}) {
  for (const key of ['texto', 'text', 'response', 'reply', 'answer', 'message']) {
    const value = data[key];
    if (typeof value === 'string' || typeof value === 'number') {
      const clean = String(value).trim();
      if (clean) return clean;
    }
  }
  return '';
}

router.get('/voice/status', (req, res) => {
  res.json({
    ok: true,
    status: localVoiceStatus(),
  });
});

function whisperTranscribe(audioPath, lang = 'es') {
  return new Promise((resolve, reject) => {
    execFile(
      'whisper-cli',
      ['-m', WHISPER_MODEL, '-f', audioPath, '-l', lang, '--no-timestamps', '-nt'],
      { timeout: 15000 },
      (err, stdout) => {
        if (err) {
          err.publicMessage = err.code === 'ENOENT'
            ? 'Reconocimiento de voz local no disponible. Puedes seguir usando el texto.'
            : 'No pude transcribir el audio. Puedes intentar de nuevo o escribir.';
          return reject(err);
        }
        resolve(stdout.trim());
      }
    );
  });
}

async function sendTtsChunks(text, send, voice) {
  const sentences = splitSentences(String(text || '')).map((item) => item.trim()).filter(Boolean);
  for (const sentence of sentences) {
    try {
      const audioBuffer = await ttsSentence(sentence, voice);
      send({
        type: 'tts-chunk',
        audio: audioBuffer.toString('base64'),
        contentType: 'audio/mp4',
        text: sentence,
      });
    } catch (err) {
      console.error('[VOICE] TTS error:', err.message);
    }
  }
}

async function answerWithGateway(transcript, req, send, voice) {
  const idempotencyKey = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    let fullText = '';
    let sentenceBuffer = '';
    let currentRunId = null;
    let ttsQueue = [];
    let ttsRunning = false;

    const processTtsQueue = async () => {
      if (ttsRunning) return;
      ttsRunning = true;
      while (ttsQueue.length) {
        const sentence = ttsQueue.shift();
        await sendTtsChunks(sentence, send, voice);
      }
      ttsRunning = false;
      if (ttsQueue.length > 0) processTtsQueue();
    };

    const handler = (payload) => {
      const text = (() => {
        if (!payload.message?.content) return '';
        const content = payload.message.content;
        if (Array.isArray(content)) return content.filter((item) => item.type === 'text').map((item) => item.text).join('');
        return typeof content === 'string' ? content : '';
      })();

      if (!currentRunId && payload.runId) currentRunId = payload.runId;
      if (currentRunId && payload.runId !== currentRunId) return;

      if (payload.state === 'streaming' || payload.state === 'final') {
        const newChars = text.slice(fullText.length);
        fullText = text;
        if (newChars) {
          send({ type: 'text-chunk', text: newChars });
          sentenceBuffer += newChars;
          const sentences = splitSentences(sentenceBuffer);
          if (sentences.length > 1) {
            ttsQueue.push(...sentences.slice(0, -1));
            sentenceBuffer = sentences.at(-1);
            processTtsQueue();
          }
        }
      }

      if (payload.state === 'final' || payload.state === 'aborted') {
        if (sentenceBuffer.trim()) ttsQueue.push(sentenceBuffer.trim());
        processTtsQueue().then(() => {
          removeVoiceHandler(handler);
          resolve(fullText);
        });
      }
    };

    addVoiceHandler(handler);
    gwRequest('chat.send', {
      message: transcript,
      sessionKey: req.app.locals.sessionKey,
      idempotencyKey,
      deliver: false,
    }).catch((err) => {
      removeVoiceHandler(handler);
      reject(err);
    });

    setTimeout(() => {
      removeVoiceHandler(handler);
      if (sentenceBuffer.trim()) {
        ttsQueue.push(sentenceBuffer.trim());
        processTtsQueue().then(() => resolve(fullText));
      } else {
        resolve(fullText);
      }
    }, 60000);
  });
}

async function answerLocally(transcript, send, voice) {
  const result = await handleAesterChat(transcript, { voiceMode: true });
  const text = extractAesterText(result) || 'Listo.';
  send({ type: 'text-chunk', text });
  await sendTtsChunks(text, send, voice);
  return text;
}

router.post('/voice', upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'audio file required' });

  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson',
    'Cache-Control': 'no-cache',
    'Transfer-Encoding': 'chunked',
  });

  const send = (obj) => res.write(`${JSON.stringify(obj)}\n`);
  const audioPath = req.file.path;

  try {
    const transcript = await whisperTranscribe(audioPath);
    if (!transcript) {
      send({ type: 'error', message: 'No pude reconocer la voz. Puedes intentar de nuevo o escribir.' });
      send({ type: 'done' });
      return;
    }

    send({ type: 'transcript', text: transcript });
    console.log(`[VOICE] Transcript: "${transcript}"`);

    const voice = getCurrentVoice();
    const responseText = isReady() && !shouldUseLocalVoiceAnswer(transcript)
      ? await answerWithGateway(transcript, req, send, voice)
      : await answerLocally(transcript, send, voice);

    send({ type: 'done', fullText: responseText });
  } catch (err) {
    console.error('[VOICE] error:', err.message || err);
    send({ type: 'error', message: err.publicMessage || 'No pude procesar la voz. Puedes seguir escribiendo.' });
  } finally {
    try {
      await unlink(audioPath);
    } catch {}
    res.end();
  }
});

export default router;
