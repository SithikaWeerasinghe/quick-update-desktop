export const IPC_CHANNELS = {
  MINIMIZE: 'window:minimize',
  CLOSE: 'window:close',
  TOGGLE_ALWAYS_ON_TOP: 'window:toggle-always-on-top',
  GET_ALWAYS_ON_TOP: 'window:get-always-on-top',
  READ_CLIPBOARD_IMAGE: 'clipboard:read-image',
  WRITE_CLIPBOARD_TEXT: 'clipboard:write-text',
} as const;
