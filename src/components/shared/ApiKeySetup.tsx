import { useState, useCallback } from 'react';
import { getConfig, setConfig } from '@/services/firestore/config';

const CONFIG_KEY = 'gemini-api-key';

/** Validate Gemini API key format: starts with "AI" and 30-60 chars. */
export function isValidApiKeyFormat(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.startsWith('AI') && trimmed.length >= 30 && trimmed.length <= 60;
}

/** Fetch the stored API key from Firestore. Returns the key string or null. */
export async function getStoredApiKey(): Promise<string | null> {
  const doc = await getConfig(CONFIG_KEY);
  return doc?.value ?? null;
}

type SetupState = 'idle' | 'saving' | 'success' | 'error';

export default function ApiKeySetup({ onComplete }: { onComplete: () => void }) {
  const [key, setKey] = useState('');
  const [state, setState] = useState<SetupState>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSave = useCallback(async () => {
    const trimmed = key.trim();

    if (!isValidApiKeyFormat(trimmed)) {
      setState('error');
      setErrorMsg('Key should start with "AI" and be 30-60 characters long.');
      return;
    }

    setState('saving');
    setErrorMsg('');

    try {
      await setConfig(CONFIG_KEY, trimmed);
      setState('success');
      // Brief pause so the user sees the success state
      setTimeout(onComplete, 800);
    } catch {
      setState('error');
      setErrorMsg('Could not save the key. Please check your connection and try again.');
    }
  }, [key, onComplete]);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-dark-bg px-4">
      <div className="w-full max-w-md rounded-2xl bg-dark-card border border-dark-border p-6 shadow-lg">
        {/* Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary-600/20">
            <KeyIcon className="h-7 w-7 text-primary-400" />
          </div>
          <h2 className="font-heading text-xl font-semibold text-surface-100">
            Connect to Gemini
          </h2>
          <p className="mt-2 text-sm text-surface-400 leading-relaxed">
            Recallify uses Google's Gemini AI to extract content, generate questions, and
            power voice revision sessions. Paste your API key below to get started.
          </p>
        </div>

        {/* Input */}
        <label htmlFor="api-key-input" className="block text-xs font-medium text-surface-400 mb-1.5">
          Gemini API Key
        </label>
        <input
          id="api-key-input"
          type="password"
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            if (state === 'error') setState('idle');
          }}
          placeholder="AIza…"
          autoComplete="off"
          className="w-full rounded-lg border border-dark-border bg-dark-elevated px-4 py-3 text-sm text-surface-100 placeholder:text-surface-600 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500/50 transition-colors"
        />

        {/* Validation / error message */}
        {state === 'error' && errorMsg && (
          <p className="mt-2 text-xs text-accent-400">{errorMsg}</p>
        )}

        {/* Success message */}
        {state === 'success' && (
          <p className="mt-2 text-xs text-success-400">Key saved — you're all set!</p>
        )}

        {/* Save button — 48px min touch target */}
        <button
          type="button"
          onClick={handleSave}
          disabled={state === 'saving' || state === 'success'}
          className="mt-5 w-full min-h-[48px] rounded-lg bg-primary-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-500 active:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {state === 'saving' ? 'Saving…' : state === 'success' ? 'Saved ✓' : 'Save Key'}
        </button>

        {/* Help link */}
        <p className="mt-4 text-center text-xs text-surface-500">
          Don't have a key?{' '}
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-400 underline underline-offset-2 hover:text-primary-300"
          >
            Get one from Google AI Studio
          </a>
        </p>
      </div>
    </div>
  );
}

function KeyIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className={className}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z"
      />
    </svg>
  );
}
