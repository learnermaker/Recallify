/**
 * Web Speech Synthesis service for Listen Mode TTS only.
 *
 * Revision sessions use Gemini Live API for bidirectional audio —
 * this module is the fallback that reads key points aloud when the
 * student activates Listen Mode.
 *
 * Requirements: 6.2, 6.5, 6.7
 */

// ─── Types ──────────────────────────────────────────────────

export interface SpeechSynthesisOptions {
  /** BCP-47 language tag, defaults to "en-IN" */
  lang?: string;
  /** Speaking rate (0.1 – 10), defaults to 0.85 */
  rate?: number;
  /** Pitch (0 – 2), defaults to 1.0 */
  pitch?: number;
  /** Preferred voice name substring (e.g. "Google हिन्दी") */
  voiceNameHint?: string;
}

export type PlaybackState = 'idle' | 'speaking' | 'paused';

export type PlaybackStateListener = (state: PlaybackState) => void;

const DEFAULTS: Required<SpeechSynthesisOptions> = {
  lang: 'en-IN',
  rate: 0.85,
  pitch: 1.0,
  voiceNameHint: '',
};

// ─── Service ────────────────────────────────────────────────

export class ListenModeTTS {
  private options: Required<SpeechSynthesisOptions>;
  private queue: string[] = [];
  private speaking = false;
  private paused = false;
  private gestureReceived = false;
  private resolvedVoice: SpeechSynthesisVoice | null = null;
  private stateListeners: Set<PlaybackStateListener> = new Set();
  private currentUtterance: SpeechSynthesisUtterance | null = null;

  constructor(options?: SpeechSynthesisOptions) {
    this.options = { ...DEFAULTS, ...options };
  }

  // ── Public API ──────────────────────────────────────────

  /**
   * Must be called from a user-gesture handler (e.g. button tap)
   * before any TTS will play. This satisfies browser autoplay policy.
   * Requirement 6.7
   */
  unlockAudio(): void {
    this.gestureReceived = true;
    // Warm up the synth engine with a silent utterance so subsequent
    // calls don't get blocked by the browser.
    const synth = this.getSynth();
    if (synth) {
      const silent = new SpeechSynthesisUtterance('');
      silent.volume = 0;
      synth.speak(silent);
    }
  }

  /** Whether `unlockAudio` has been called. */
  get isUnlocked(): boolean {
    return this.gestureReceived;
  }

  /**
   * Add one or more texts to the playback queue.
   * They will be spoken sequentially without overlap.
   * Requirement 6.5
   */
  enqueue(...texts: string[]): void {
    const valid = texts.filter((t) => t.trim().length > 0);
    if (valid.length === 0) return;
    this.queue.push(...valid);
    // If nothing is currently playing, kick off the queue.
    if (!this.speaking) {
      this.processQueue();
    }
  }

  /** Pause the current utterance (if any). */
  pause(): void {
    const synth = this.getSynth();
    if (synth && this.speaking) {
      synth.pause();
      this.paused = true;
      this.emitState('paused');
    }
  }

  /** Resume after a pause. */
  resume(): void {
    const synth = this.getSynth();
    if (synth && this.paused) {
      synth.resume();
      this.paused = false;
      this.emitState('speaking');
    }
  }

  /** Cancel current speech and clear the queue. */
  stop(): void {
    const synth = this.getSynth();
    if (synth) {
      synth.cancel();
    }
    this.queue = [];
    this.speaking = false;
    this.paused = false;
    this.currentUtterance = null;
    this.emitState('idle');
  }

  /** Skip the current utterance and move to the next in queue. */
  skip(): void {
    const synth = this.getSynth();
    if (synth) {
      // cancel() fires the 'end' event on the current utterance,
      // which triggers processQueue for the next item.
      synth.cancel();
    }
  }

  /** Replay the current utterance from the beginning. */
  replay(): void {
    if (!this.currentUtterance) return;
    const text = this.currentUtterance.text;
    const synth = this.getSynth();
    if (synth) {
      synth.cancel();
    }
    // Re-insert at the front so processQueue picks it up.
    this.queue.unshift(text);
    this.speaking = false;
    this.processQueue();
  }

  /** Subscribe to playback state changes. Returns an unsubscribe fn. */
  onStateChange(listener: PlaybackStateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  /** Current playback state. */
  get state(): PlaybackState {
    if (this.paused) return 'paused';
    if (this.speaking) return 'speaking';
    return 'idle';
  }

  /** Number of texts remaining in the queue (excluding current). */
  get pendingCount(): number {
    return this.queue.length;
  }

  /** Resolve the best available "en-IN" voice. */
  getVoice(): SpeechSynthesisVoice | null {
    if (this.resolvedVoice) return this.resolvedVoice;
    this.resolvedVoice = this.pickVoice();
    return this.resolvedVoice;
  }

  // ── Internals ───────────────────────────────────────────

  private processQueue(): void {
    if (this.queue.length === 0) {
      this.speaking = false;
      this.currentUtterance = null;
      this.emitState('idle');
      return;
    }

    if (!this.gestureReceived) {
      // Can't play until user gesture — items stay queued.
      return;
    }

    const synth = this.getSynth();
    if (!synth) return;

    const text = this.queue.shift()!;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = this.options.lang;
    utterance.rate = this.options.rate;
    utterance.pitch = this.options.pitch;

    const voice = this.getVoice();
    if (voice) {
      utterance.voice = voice;
    }

    utterance.onstart = () => {
      this.speaking = true;
      this.paused = false;
      this.emitState('speaking');
    };

    utterance.onend = () => {
      this.speaking = false;
      this.currentUtterance = null;
      // Process next item in queue (sequential, no overlap).
      this.processQueue();
    };

    utterance.onerror = (event) => {
      // 'canceled' is expected when skip/stop is called.
      if (event.error === 'canceled') {
        // If queue still has items, keep going.
        if (this.queue.length > 0) {
          this.speaking = false;
          this.processQueue();
        } else {
          this.speaking = false;
          this.currentUtterance = null;
          this.emitState('idle');
        }
        return;
      }
      // For other errors, move on to the next utterance.
      this.speaking = false;
      this.currentUtterance = null;
      this.processQueue();
    };

    this.currentUtterance = utterance;
    synth.speak(utterance);
  }

  private pickVoice(): SpeechSynthesisVoice | null {
    const synth = this.getSynth();
    if (!synth) return null;

    const voices = synth.getVoices();
    if (voices.length === 0) return null;

    const { lang, voiceNameHint } = this.options;

    // 1. Exact name hint match
    if (voiceNameHint) {
      const byName = voices.find(
        (v) =>
          v.name.toLowerCase().includes(voiceNameHint.toLowerCase()) &&
          v.lang.startsWith(lang.split('-')[0]),
      );
      if (byName) return byName;
    }

    // 2. Exact lang match (e.g. "en-IN")
    const exact = voices.find((v) => v.lang === lang);
    if (exact) return exact;

    // 3. Language-family match (e.g. any "en-*")
    const prefix = lang.split('-')[0];
    const family = voices.find((v) => v.lang.startsWith(prefix));
    if (family) return family;

    // 4. Fall back to default voice
    return voices.find((v) => v.default) ?? null;
  }

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined') return null;
    return window.speechSynthesis ?? null;
  }

  private emitState(state: PlaybackState): void {
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }
}

// ─── Factory ────────────────────────────────────────────────

/** Create a pre-configured ListenModeTTS instance with project defaults. */
export function createListenModeTTS(
  overrides?: SpeechSynthesisOptions,
): ListenModeTTS {
  return new ListenModeTTS({
    lang: 'en-IN',
    rate: 0.85,
    pitch: 1.0,
    ...overrides,
  });
}
