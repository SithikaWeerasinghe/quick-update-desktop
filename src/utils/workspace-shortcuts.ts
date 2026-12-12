import type { WorkspaceView } from '../types/session';

type ShortcutEvent = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'isComposing' | 'defaultPrevented'
>;

type WorkspaceShortcut = 'add-update' | 'open-reference-url' | 'generate-prompt' | 'copy-prompt' | 'paste-reference';

export const getWorkspaceShortcut = (
  event: ShortcutEvent,
  workspace: WorkspaceView,
): WorkspaceShortcut | undefined => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey === event.metaKey) {
    return;
  }

  const key = event.key.toLowerCase();
  if (workspace === 'prompt') {
    if (event.ctrlKey && event.shiftKey && key === 'c') return 'copy-prompt';
    return;
  }

  if (event.shiftKey) {
    if (key === 'v') return 'paste-reference';
    return;
  }

  if (key === 'enter') return 'add-update';
  if (!event.ctrlKey) return;
  if (key === 't') return 'add-update';
  if (key === 'l') return 'open-reference-url';
  if (key === 'g') return 'generate-prompt';
};

export const isPlainEnter = (event: ShortcutEvent): boolean =>
  event.key === 'Enter' && !event.isComposing &&
  !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
