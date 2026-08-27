import { useCallback, useEffect, useState } from 'react';
import TitleBar from './components/TitleBar';
import ActionBar from './components/ActionBar';
import EmptyState from './components/EmptyState';
import UpdateCard from './components/UpdateCard';
import SummaryPanel from './components/SummaryPanel';
import Toast from './components/Toast';
import ConfirmDialog from './components/ConfirmDialog';
import { useSession } from './state/useSession';
import { findImageInClipboard, readFileAsDataUrl } from './utils/clipboard';

const App = () => {
  const [pinned, setPinned] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [focusUpdateId, setFocusUpdateId] = useState<string | null>(null);
  const {
    session,
    restoredPreviousSession,
    addUpdate,
    removeUpdate,
    setNote,
    removeScreenshot,
    setSummary,
    clearSession,
  } = useSession();

  useEffect(() => {
    window.quickUpdate.getAlwaysOnTop().then(setPinned);
  }, []);

  useEffect(() => {
    if (restoredPreviousSession) setToast('Previous session restored.');
  }, [restoredPreviousSession]);

  const dismissToast = useCallback(() => setToast(null), []);
  const clearFocusRequest = useCallback(() => setFocusUpdateId(null), []);

  const handleTogglePin = async () => {
    setPinned(await window.quickUpdate.toggleAlwaysOnTop());
  };

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const image = findImageInClipboard(event.clipboardData);
      if (!image) return;

      event.preventDefault();
      readFileAsDataUrl(image).then((dataUrl) => {
        setFocusUpdateId(addUpdate(dataUrl));
      });
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [addUpdate]);

  const handlePasteScreenshot = useCallback(async () => {
    const dataUrl = await window.quickUpdate.readClipboardImage();
    if (!dataUrl) {
      setToast('No image in clipboard.');
      return;
    }
    setFocusUpdateId(addUpdate(dataUrl));
  }, [addUpdate]);

  const handleAddUpdate = useCallback(() => {
    setFocusUpdateId(addUpdate(null));
  }, [addUpdate]);

  const handleCopySummary = useCallback(async () => {
    if (!session.summary.trim()) {
      setToast('Nothing to copy yet.');
      return;
    }
    const copied = await window.quickUpdate.writeClipboardText(session.summary);
    setToast(copied ? 'Summary copied.' : 'Could not copy summary.');
  }, [session.summary]);

  const handleConfirmClear = useCallback(async () => {
    setConfirmingClear(false);
    await clearSession();
    setToast('Session cleared.');
  }, [clearSession]);

  return (
    <div className="app-shell">
      <TitleBar
        pinned={pinned}
        onTogglePin={handleTogglePin}
        onMinimize={() => window.quickUpdate.minimize()}
        onClose={() => window.quickUpdate.close()}
      />

      <ActionBar
        onPasteScreenshot={handlePasteScreenshot}
        onAddUpdate={handleAddUpdate}
      />

      <main className="workspace">
        {session.updates.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="update-list">
            {session.updates.map((update, index) => (
              <UpdateCard
                key={update.id}
                update={update}
                index={index}
                shouldFocus={update.id === focusUpdateId}
                onFocusHandled={clearFocusRequest}
                onNoteChange={(note) => setNote(update.id, note)}
                onRemove={() => removeUpdate(update.id)}
                onRemoveScreenshot={() => removeScreenshot(update.id)}
              />
            ))}
          </div>
        )}

        <SummaryPanel
          summary={session.summary}
          onChange={setSummary}
          onCopy={handleCopySummary}
          onClearAll={() => setConfirmingClear(true)}
        />
      </main>

      {toast && <Toast message={toast} onDismiss={dismissToast} />}

      {confirmingClear && (
        <ConfirmDialog
          message="Clear all updates, screenshots and the summary?"
          confirmLabel="Clear All"
          onConfirm={handleConfirmClear}
          onCancel={() => setConfirmingClear(false)}
        />
      )}
    </div>
  );
};

export default App;
