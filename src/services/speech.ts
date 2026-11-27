import * as Speech from 'expo-speech';

/**
 * Speech-to-text behind a small interface, so a different provider (an AI service, for
 * example) can replace the device recogniser later without touching the screens.
 */
export interface SpeechProvider {
  isAvailable(): Promise<{ ok: boolean; reason?: string; offline: boolean }>;
  start(handlers: { onPartial: (text: string) => void; onFinal: (text: string) => void; onError: (msg: string) => void; onEnd: () => void }): Promise<void>;
  stop(): void;
}

type RecognitionModule = typeof import('expo-speech-recognition');

/** Loads the native module lazily: in Expo Go (or if it is missing) voice falls back to typing. */
function loadModule(): RecognitionModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech-recognition') as RecognitionModule;
  } catch {
    return null;
  }
}

export function createDeviceSpeechProvider(): SpeechProvider {
  const mod = loadModule();
  let subs: { remove: () => void }[] = [];
  const clear = () => {
    subs.forEach((s) => s.remove());
    subs = [];
  };
  return {
    async isAvailable() {
      if (!mod) return { ok: false, offline: false, reason: 'O reconhecimento de voz precisa da versão instalada do app (APK). Use o campo de texto.' };
      try {
        const ok = mod.ExpoSpeechRecognitionModule.isRecognitionAvailable();
        const offline = mod.ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
        return ok ? { ok, offline } : { ok, offline, reason: 'Este celular não tem um serviço de reconhecimento de voz ativo. Use o campo de texto.' };
      } catch {
        return { ok: false, offline: false, reason: 'Não foi possível verificar o reconhecimento de voz neste celular.' };
      }
    },
    async start(h) {
      if (!mod) return h.onError('Reconhecimento de voz indisponível');
      const perm = await mod.ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) return h.onError('Permita o uso do microfone nas configurações do Android');
      clear();
      const M = mod.ExpoSpeechRecognitionModule;
      subs.push(
        M.addListener('result', (e) => {
          const text = e.results[0]?.transcript ?? '';
          if (e.isFinal) h.onFinal(text);
          else h.onPartial(text);
        }),
        M.addListener('error', (e) => {
          const msg =
            e.error === 'no-speech' || e.error === 'speech-timeout'
              ? 'Não ouvi nada. Toque no microfone e fale de novo.'
              : e.error === 'network'
                ? 'Sem internet para reconhecer a voz neste celular. Use o campo de texto.'
                : e.error === 'not-allowed'
                  ? 'Permita o uso do microfone nas configurações do Android'
                  : 'Não consegui entender. Tente de novo ou digite o comando.';
          h.onError(msg);
        }),
        M.addListener('end', () => {
          clear();
          h.onEnd();
        }),
      );
      // Recordings are never saved; the microphone stops after one sentence.
      M.start({ lang: 'pt-BR', interimResults: true, continuous: false, maxAlternatives: 1, addsPunctuation: false });
    },
    stop() {
      try {
        mod?.ExpoSpeechRecognitionModule.stop();
      } catch {
        // already stopped
      }
    },
  };
}

export function speak(text: string) {
  Speech.stop();
  Speech.speak(text, { language: 'pt-BR', rate: 1.0 });
}
