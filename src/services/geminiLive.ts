import type { GeminiLiveConfig } from '@/types';
import { getGeminiApiKey } from './geminiExtractor';

// ─── WebSocket endpoint for Gemini Live API ─────────────────
const LIVE_API_ENDPOINT =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

// ─── Internal message types (server → client) ───────────────

interface ServerContent {
  modelTurn?: {
    parts?: Array<{
      text?: string;
      inlineData?: { mimeType: string; data: string };
    }>;
  };
  turnComplete?: boolean;
  interrupted?: boolean;
  inputTranscription?: { text: string };
  outputTranscription?: { text: string };
}

interface ServerMessage {
  setupComplete?: Record<string, never>;
  serverContent?: ServerContent;
  toolCall?: unknown;
  toolCallCancellation?: unknown;
  goAway?: { timeLeft: string };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
}

// ─── Callback types ─────────────────────────────────────────

type AudioResponseCallback = (audio: ArrayBuffer) => void;
type TranscriptCallback = (text: string, isFinal: boolean) => void;

// ─── Reconnection constants ─────────────────────────────────

const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_BASE_DELAY_MS = 2000;

/**
 * Converts a base64-encoded string to an ArrayBuffer.
 */
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Converts an ArrayBuffer to a base64-encoded string.
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * GeminiLiveSession implementation using raw WebSocket connection
 * to the Gemini Live API for bidirectional audio streaming.
 *
 * Supports:
 * - Bidirectional audio streaming (send mic audio, receive AI audio)
 * - Text transcription (input and output)
 * - Voice activity detection (VAD) via server-side automatic detection
 * - Barge-in (interrupting AI while it speaks)
 * - Session resumption via handles
 * - Automatic reconnection with exponential backoff
 */
export class GeminiLiveSessionImpl {
  private ws: WebSocket | null = null;
  private connected = false;
  private config: GeminiLiveConfig | null = null;
  private systemInstruction = '';

  // Callbacks
  private audioResponseCallbacks: AudioResponseCallback[] = [];
  private transcriptCallbacks: TranscriptCallback[] = [];

  // Reconnection state
  private reconnectAttempts = 0;
  private reconnecting = false;
  private sessionHandle: string | null = null;

  // Accumulated transcript for interim → final detection
  private lastOutputTranscript = '';

  /**
   * Establish a bidirectional WebSocket connection with the Gemini Live API.
   */
  async connect(config: GeminiLiveConfig): Promise<void> {
    this.config = config;

    const apiKey = config.apiKey || (await getGeminiApiKey());
    const url = `${LIVE_API_ENDPOINT}?key=${encodeURIComponent(apiKey)}`;

    return new Promise<void>((resolve, reject) => {
      try {
        this.ws = new WebSocket(url);
      } catch (err) {
        reject(new Error(`Failed to create WebSocket: ${err}`));
        return;
      }

      this.ws.onopen = () => {
        this.sendSetupMessage();
      };

      this.ws.onmessage = (event: MessageEvent) => {
        this.handleMessage(event, resolve);
      };

      this.ws.onerror = (event: Event) => {
        console.error('[GeminiLive] WebSocket error:', event);
        if (!this.connected) {
          reject(new Error('WebSocket connection failed'));
        }
      };

      this.ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        console.log('[GeminiLive] WebSocket closed');

        if (!wasConnected) {
          // Connection closed before setup completed — reject the promise
          reject(new Error('WebSocket closed before connection was established'));
          return;
        }

        if (!this.reconnecting) {
          this.attemptReconnect();
        }
      };
    });
  }

  /**
   * Send the initial setup message after WebSocket opens.
   * Configures model, system instruction, voice, and transcription.
   */
  private sendSetupMessage(): void {
    if (!this.ws || !this.config) return;

    const voiceName = this.config.voiceConfig.voiceName;
    const languageCode = this.config.voiceConfig.languageCode || 'en-IN';
    const speakingRate = this.config.voiceConfig.speakingRate ?? 0.85;

    // Build system instruction incorporating language and speaking rate guidance
    const fullSystemInstruction = [
      this.systemInstruction || this.config.systemInstruction,
      `Speak in ${languageCode} (Indian English).`,
      `Use a calm, measured pace (target speaking rate: ${speakingRate}).`,
    ]
      .filter(Boolean)
      .join('\n');

    const setup: Record<string, unknown> = {
      model: `models/${this.config.model}`,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: voiceName
          ? { voiceConfig: { presetVoiceConfig: { voiceName } } }
          : undefined,
      },
      systemInstruction: {
        parts: [{ text: fullSystemInstruction }],
      },
      // Enable input and output transcription
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // Session resumption support
      ...(this.sessionHandle
        ? { sessionResumption: { handle: this.sessionHandle } }
        : { sessionResumption: {} }),
    };

    // Include tools if provided
    if (this.config.tools && this.config.tools.length > 0) {
      setup.tools = this.config.tools.map((tool) => ({
        functionDeclarations: [
          {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        ],
      }));
    }

    this.ws.send(JSON.stringify({ setup }));
  }

  /**
   * Handle incoming WebSocket messages from the server.
   */
  private handleMessage(event: MessageEvent, onSetupComplete?: (value: void) => void): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(typeof event.data === 'string' ? event.data : '{}');
    } catch {
      console.warn('[GeminiLive] Failed to parse server message');
      return;
    }

    // Setup complete — session is ready
    if (msg.setupComplete) {
      this.connected = true;
      this.reconnectAttempts = 0;
      console.log('[GeminiLive] Session setup complete');
      onSetupComplete?.();
      return;
    }

    // Session resumption update — store handle for reconnection
    if (msg.sessionResumptionUpdate) {
      if (msg.sessionResumptionUpdate.newHandle) {
        this.sessionHandle = msg.sessionResumptionUpdate.newHandle;
      }
    }

    // Server content (audio, text, transcription)
    if (msg.serverContent) {
      this.handleServerContent(msg.serverContent);
    }

    // GoAway — server is about to disconnect
    if (msg.goAway) {
      console.warn('[GeminiLive] Server sent GoAway, will disconnect soon');
    }
  }

  /**
   * Process server content: extract audio chunks and transcripts.
   */
  private handleServerContent(content: ServerContent): void {
    // Handle barge-in / interruption
    if (content.interrupted) {
      console.log('[GeminiLive] Model response interrupted (barge-in)');
    }

    // Process model turn parts (audio and text)
    if (content.modelTurn?.parts) {
      for (const part of content.modelTurn.parts) {
        // Audio response
        if (part.inlineData?.mimeType?.startsWith('audio/') && part.inlineData.data) {
          const audioBuffer = base64ToArrayBuffer(part.inlineData.data);
          for (const cb of this.audioResponseCallbacks) {
            cb(audioBuffer);
          }
        }

        // Text part (model-generated text alongside audio)
        if (part.text) {
          for (const cb of this.transcriptCallbacks) {
            cb(part.text, !!content.turnComplete);
          }
        }
      }
    }

    // Input transcription (what the student said)
    if (content.inputTranscription?.text) {
      for (const cb of this.transcriptCallbacks) {
        cb(content.inputTranscription.text, true);
      }
    }

    // Output transcription (what the AI said, as text)
    if (content.outputTranscription?.text) {
      this.lastOutputTranscript = content.outputTranscription.text;
      for (const cb of this.transcriptCallbacks) {
        cb(content.outputTranscription.text, !!content.turnComplete);
      }
    }

    // Turn complete — mark final transcript
    if (content.turnComplete && this.lastOutputTranscript) {
      this.lastOutputTranscript = '';
    }
  }

  /**
   * Attempt automatic reconnection with exponential backoff.
   */
  private async attemptReconnect(): Promise<void> {
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS || !this.config) {
      console.error('[GeminiLive] Max reconnection attempts reached');
      return;
    }

    this.reconnecting = true;
    this.reconnectAttempts++;
    const delay = RECONNECT_BASE_DELAY_MS * Math.pow(2, this.reconnectAttempts - 1);

    console.log(
      `[GeminiLive] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`
    );

    await new Promise((r) => setTimeout(r, delay));

    try {
      await this.connect(this.config);
      console.log('[GeminiLive] Reconnected successfully');
    } catch (err) {
      console.error('[GeminiLive] Reconnection failed:', err);
      this.attemptReconnect();
    } finally {
      this.reconnecting = false;
    }
  }

  /**
   * Clean session teardown. Closes the WebSocket and resets state.
   */
  async disconnect(): Promise<void> {
    this.reconnectAttempts = MAX_RECONNECT_ATTEMPTS; // prevent auto-reconnect
    if (this.ws) {
      this.ws.onclose = null; // prevent reconnect trigger
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.sessionHandle = null;
    this.lastOutputTranscript = '';
    console.log('[GeminiLive] Disconnected');
  }

  /**
   * Stream a chunk of student audio to the Gemini Live API.
   * Audio should be PCM 16-bit mono at 16kHz.
   */
  sendAudioChunk(chunk: ArrayBuffer): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('[GeminiLive] Cannot send audio: WebSocket not open');
      return;
    }

    const base64Audio = arrayBufferToBase64(chunk);

    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            mimeType: 'audio/pcm;rate=16000',
            data: base64Audio,
          },
        },
      })
    );
  }

  /**
   * Register a callback for receiving AI audio responses.
   */
  onAudioResponse(callback: AudioResponseCallback): void {
    this.audioResponseCallbacks.push(callback);
  }

  /**
   * Register a callback for receiving text transcripts (interim and final).
   */
  onTranscript(callback: TranscriptCallback): void {
    this.transcriptCallbacks.push(callback);
  }

  /**
   * Set the system instruction for the tutor persona and session context.
   * Must be called before connect() to take effect, or will apply on reconnect.
   */
  setSystemInstruction(instruction: string): void {
    this.systemInstruction = instruction;
  }

  /**
   * Check if the session is currently connected.
   */
  isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }
}

/**
 * Factory function to create a new GeminiLiveSession instance.
 */
export function createGeminiLiveSession(): GeminiLiveSessionImpl {
  return new GeminiLiveSessionImpl();
}
