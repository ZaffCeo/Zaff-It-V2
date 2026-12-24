/**
 * Speech recognition is a browser API (`SpeechRecognition` /
 * `webkitSpeechRecognition`). The native app has no such API — the phone
 * keyboard's own mic does the voice typing there. Callers that get `null` focus
 * their TextInput so that mic opens, instead of asking for a permission the
 * app cannot use.
 */
export type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
  onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
};

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognition(): SpeechRecognitionCtor | null {
  const W = globalThis as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return W.SpeechRecognition ?? W.webkitSpeechRecognition ?? null;
}
