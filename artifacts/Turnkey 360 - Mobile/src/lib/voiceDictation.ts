import { Capacitor, registerPlugin } from "@capacitor/core";
import { getTenantLocale } from "@/lib/currency";

interface KanakSpeechPlugin {
  startDictation(options?: {
    lang?: string;
    prompt?: string;
  }): Promise<{ transcript?: string; cancelled?: boolean }>;
}

const KanakSpeech = registerPlugin<KanakSpeechPlugin>("KanakSpeech");

export interface VoiceDictationController {
  stop: () => void;
}

export interface VoiceDictationOptions {
  lang?: string;
  prompt?: string;
  continuous?: boolean;
  onStart?: () => void;
  onResult: (transcript: string) => void;
  onEnd?: () => void;
  onError?: (friendlyMessage: string) => void;
}

/**
 * Starts speech-to-text dictation across both native Android APK (KanakSpeech
 * Capacitor plugin backed by Android RecognizerIntent) and desktop/mobile web
 * browsers (Web Speech API). Returns a stop controller for active web sessions.
 */
export function startVoiceDictation(
  options: VoiceDictationOptions,
): VoiceDictationController | null {
  const {
    lang = getTenantLocale(),
    prompt = "Speak your site update...",
    continuous = false,
    onStart,
    onResult,
    onEnd,
    onError,
  } = options;

  if (typeof window === "undefined") {
    onError?.("Voice input is unavailable in this environment.");
    return null;
  }

  if (Capacitor.isNativePlatform()) {
    let active = true;
    onStart?.();
    KanakSpeech.startDictation({ lang, prompt })
      .then((res) => {
        if (!active) return;
        const text = String(res?.transcript || "").trim();
        if (text) {
          onResult(text);
        } else if (!res?.cancelled) {
          onError?.("No speech detected. Please tap the mic and speak closer to your phone.");
        }
      })
      .catch((err: any) => {
        if (!active) return;
        const message =
          err?.message ||
          "Could not start voice dictation. Please allow Microphone permission in App Settings.";
        onError?.(message);
      })
      .finally(() => {
        if (active) onEnd?.();
      });

    return {
      stop: () => {
        active = false;
        onEnd?.();
      },
    };
  }

  const SpeechRecognition =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  if (!SpeechRecognition) {
    onError?.(
      "Voice dictation is not supported in this browser. Please use the Chrome browser or Android app.",
    );
    return null;
  }

  let ended = false;
  try {
    const recognition = new SpeechRecognition();
    recognition.continuous = continuous;
    recognition.interimResults = false;
    recognition.lang = lang;

    recognition.onstart = () => {
      onStart?.();
    };

    recognition.onresult = (event: any) => {
      let combined = "";
      const startIndex = typeof event.resultIndex === "number" ? event.resultIndex : 0;
      for (let i = startIndex; i < (event.results?.length || 0); i++) {
        const res = event.results[i];
        if (!continuous || res.isFinal) {
          combined += `${res[0]?.transcript || ""} `;
        }
      }
      const cleaned = combined.trim();
      if (cleaned) {
        onResult(cleaned);
      }
    };

    recognition.onerror = (event: any) => {
      if (ended) return;
      ended = true;
      const code = String(event?.error || "");
      let friendly = "Microphone capture failed. Please try again.";
      if (code === "not-allowed" || code === "service-not-allowed") {
        friendly = "Microphone permission blocked. Allow mic access in browser settings.";
      } else if (code === "no-speech") {
        friendly = "No speech detected. Please speak clearly after tapping the mic.";
      } else if (code === "audio-capture") {
        friendly = "No working microphone was detected on this device.";
      } else if (code === "network") {
        friendly = "Speech service requires an active internet connection.";
      }
      onError?.(friendly);
      onEnd?.();
    };

    recognition.onend = () => {
      if (ended) return;
      ended = true;
      onEnd?.();
    };

    recognition.start();
    return {
      stop: () => {
        if (!ended) {
          ended = true;
          try {
            recognition.stop();
          } catch {
            // ignore stop errors
          }
          onEnd?.();
        }
      },
    };
  } catch (err: any) {
    onError?.(err?.message || "Could not start microphone.");
    onEnd?.();
    return null;
  }
}
