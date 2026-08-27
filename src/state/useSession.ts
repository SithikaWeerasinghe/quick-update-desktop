import { useCallback, useState } from 'react';
import type { SessionState, Update } from '../types/session';

export const createEmptySession = (): SessionState => ({
  updates: [],
  summary: '',
});

export const useSession = () => {
  const [session, setSession] = useState<SessionState>(createEmptySession);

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

  const clearSession = useCallback(() => {
    setSession(createEmptySession());
  }, []);

  return {
    session,
    addUpdate,
    removeUpdate,
    setNote,
    removeScreenshot,
    setSummary,
    clearSession,
  };
};
