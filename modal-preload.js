const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_CHANNELS = new Set([
  'display-selected',
  'dialog-cancelled',
  'close-all-displays',
  'modal-closed',
  'close-app',
  'continue-single-display',
  'refresh-displays',
  'multi-screen-option-selected',
  'multi-screen-dialog-cancelled',
]);

contextBridge.exposeInMainWorld('modalAPI', {
  send: (channel, ...args) => {
    if (ALLOWED_CHANNELS.has(channel)) ipcRenderer.send(channel, ...args);
  },
});
