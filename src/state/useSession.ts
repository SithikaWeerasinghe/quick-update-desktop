import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionPayload, SessionState, Update } from '../types/session';

const SAVE_DEBOUNCE_MS = 500;

export const createEmptySession = (): SessionState => ({
  updates: [],
  summary: '',
});

/** Screenshots already on disk are sent as `screenshotStored` instead of re-sending the data URL. */
const buildPayload = (state: SessionState, stored: Set<string>): SessionPayload => ({
  summary: state.summary,
  updates: state.updates.map((update) => {
    const alreadyStored = update.screenshot !== null && stored.has(update.id);
    return {
      id: update.id,
      note: update.note,
      screenshot: alreadyStored ? null : update.screenshot,
      screenshotStored: alreadyStored,
    };
  }),
});

export const useSession = () => {
  const [session, setSession] = useState<SessionState>(createEmptySession);
  const [restoredPreviousSession, setRestoredPreviousSession] = useState(false);

  // Autosave stays parked until the initial load finishes, otherwise the empty
  // starting state would overwrite the session we are about to restore.
  const readyRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const storedShotsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef(session);

  const persist = useCallback(async (state: SessionState) => {
    const result = await window.quickUpdate.saveSession(
      buildPayload(state, storedShotsRef.current),
    );

    if (result.ok) {
      storedShotsRef.current = new Set(result.storedIds ?? []);
    } else {
      // The in-memory session stays untouched so the meeting can continue.
      console.warn('[quick-update] Session was not saved:', result.error);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    window.quickUpdate
      .loadSession()
      .then((loaded) => {
        if (cancelled) return;
        if (loaded.updates.length === 0 && loaded.summary.trim().length === 0) return;

        storedShotsRef.current = new Set(
          loaded.updates.filter((update) => update.screenshot !== null).map((update) => update.id),
        );
        setSession(loaded);
        setRestoredPreviousSession(true);
      })
      .catch((error) => {
        console.warn('[quick-update] Could not restore the previous session:', error);
      })
      .finally(() => {
        if (!cancelled) readyRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    sessionRef.current = session;
    if (!readyRef.current) return;

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persist(session);
    }, SAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [session, persist]);

  // Best-effort flush so closing the window mid-debounce does not lose the last edit.
  useEffect(() => {
    const flush = () => {
      if (timerRef.current === null) return;
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      void persist(sessionRef.current);
    };

    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, [persist]);

  const addUpdate = useCallback((screenshot: string | null): string => {
    const update: Update = { id: crypto.randomUUID(), screenshot, note: '' };
    setSession((prev) => ({ ...prev, updates: [...prev.updates, update] }));
    return update.id;
  }, []);

  const removeUpdate = useCallback((id: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.filter((update) => update.id !== id),
    }));
  }, []);

  const setNote = useCallback((id: string, note: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.map((update) =>
        update.id === id ? { ...update, note } : update,
      ),
    }));
  }, []);

  const removeScreenshot = useCallback((id: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.map((update) =>
        update.id === id ? { ...update, screenshot: null } : update,
      ),
    }));
  }, []);

  const setSummary = useCallback((summary: string) => {
    setSession((prev) => ({ ...prev, summary }));
  }, []);

  const clearSession = useCallback(async () => {
    // Drop the queued autosave first, then clear. Main serialises disk work, so
    // any save already in flight is applied before the delete, never after it.
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    storedShotsRef.current = new Set();

    const result = await window.quickUpdate.clearSession();
    if (!result.ok) {
      console.warn('[quick-update] Saved session was not cleared:', result.error);
    }

    setSession(createEmptySession());
  }, []);

  return {
    session,
    restoredPreviousSession,
    addUpdate,
    removeUpdate,
    setNote,
    removeScreenshot,
    setSummary,
    clearSession,
  };
};
