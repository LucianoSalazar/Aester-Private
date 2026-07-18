import { nativeVoiceConfig } from './voice_config.js';
import { spawnSync } from 'child_process';

function pythonModuleAvailable(moduleName) {
  try {
    const result = spawnSync(
      process.env.PYTHON || 'python',
      ['-c', `import importlib.util; raise SystemExit(0 if importlib.util.find_spec("${moduleName}") else 1)`],
      { timeout: 2500, windowsHide: true }
    );
    return result.status === 0;
  } catch {
    return false;
  }
}

export function localVoiceStatus() {
  const config = nativeVoiceConfig();
  const fasterWhisperInstalled = pythonModuleAvailable('faster_whisper');
  const voskInstalled = pythonModuleAvailable('vosk');
  return {
    browserSpeechRecognition: false,
    browserSpeechSynthesis: true,
    desktopNativeVoice: true,
    webSpeechDesktopReliable: false,
    windowsHPrimary: false,
    piperLocalTts: false,
    piperNote: 'Piper queda como integracion futura opcional; no se instala automaticamente.',
    native: {
      configuredInDesktopApp: true,
      sttProvider: config.sttProvider,
      activeSttProvider: fasterWhisperInstalled ? config.sttProvider : (voskInstalled ? 'vosk' : 'disabled'),
      fasterWhisperInstalled,
      whisperModel: config.whisperModel,
      whisperModelPath: config.whisperModelPath,
      whisperDevice: config.whisperDevice,
      whisperComputeType: config.whisperComputeType,
      whisperLanguage: config.whisperLanguage,
      whisperBeamSize: config.whisperBeamSize,
      whisperVad: config.whisperVad,
      streamingTranscriptEnabled: config.streamingTranscript,
      safeFinalMode: !config.streamingTranscript,
      partialChunkSeconds: config.partialChunkSeconds,
      voskFallbackAvailable: voskInstalled,
      sttModelPath: process.env.AESTER_VOSK_MODEL_PATH || 'desktop_app/models/vosk-es',
      ttsProvider: config.ttsProvider,
      elevenlabsConfigured: config.elevenlabs.configured,
      elevenlabsEnabled: config.elevenlabs.enabled,
      config,
    },
  };
}
