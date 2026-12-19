/** English accent the candidate picks on the interview pre-check; the AI interviewer speaks with it. */
export type VoiceAccent = 'us' | 'eu' | 'asia';

export const DEFAULT_ACCENT: VoiceAccent = 'us';

export const ACCENT_OPTIONS: { value: VoiceAccent; label: string; locale: string }[] = [
  { value: 'us', label: 'USA English 🇺🇸', locale: 'en-US' },
  { value: 'eu', label: 'Europe English 🇬🇧', locale: 'en-GB' },
  { value: 'asia', label: 'Asian English 🌏', locale: 'en-SG' },
];

const STORAGE_KEY = 'talentai.voiceAccent';

const isAccent = (v: unknown): v is VoiceAccent => v === 'us' || v === 'eu' || v === 'asia';

export function getAccent(): VoiceAccent {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return isAccent(v) ? v : DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

export function setAccent(accent: VoiceAccent): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, accent);
  } catch {
    /* storage unavailable: the choice then only lasts for this page */
  }
}

export const accentLocale = (accent: VoiceAccent) => ACCENT_OPTIONS.find((o) => o.value === accent)!.locale;

/** Locales to try, best first. Asian English falls back to other Asian English voices, then any English. */
const FALLBACKS: Record<VoiceAccent, string[]> = {
  us: ['en-US'],
  eu: ['en-GB', 'en-IE'],
  asia: ['en-SG', 'en-IN', 'en-HK', 'en-PH'],
};

/** A speech-synthesis utterance in the chosen accent: sets the locale and the closest installed browser voice. */
export function accentUtterance(text: string, accent: VoiceAccent = getAccent()): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = accentLocale(accent);
  const voices = window.speechSynthesis.getVoices();
  for (const locale of FALLBACKS[accent]) {
    const match = voices.find((v) => v.lang.replace('_', '-').toLowerCase() === locale.toLowerCase());
    if (match) {
      u.voice = match;
      u.lang = match.lang;
      break;
    }
  }
  if (accent === 'asia') u.rate = 0.92; // moderate pace
  return u;
}
