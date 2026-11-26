export const IPC_CHANNELS = {
  MINIMIZE: 'window:minimize',
  CLOSE: 'window:close',
  PREPARE_CLOSE: 'window:prepare-close',
  TOGGLE_ALWAYS_ON_TOP: 'window:toggle-always-on-top',
  GET_ALWAYS_ON_TOP: 'window:get-always-on-top',
  READ_CLIPBOARD_IMAGE: 'clipboard:read-image',
  WRITE_CLIPBOARD_IMAGE: 'clipboard:write-image',
  WRITE_CLIPBOARD_TEXT: 'clipboard:write-text',
  LOAD_SESSION: 'session:load',
  SAVE_SESSION: 'session:save',
  CLEAR_SESSION: 'session:clear',
  OPEN_EXTERNAL_URL: 'shell:open-external-url',
} as const;
