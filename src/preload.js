const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = async (channel, ...args) => {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (r.ok) return r.value;
  throw r.error;
};

contextBridge.exposeInMainWorld('api', {
  pathOf: (file) => webUtils.getPathForFile(file),
  engines: () => call('engines'),
  pick: () => call('pick'),
  register: (paths) => call('register', paths),
  registerImage: (bytes) => call('registerImage', bytes),
  convert: (id, options) => call('convert', id, options),
  exportMerged: (pages, name) => call('exportMerged', pages, name),
  exportEach: (groups) => call('exportEach', groups),
  reveal: (p) => call('reveal', p),
  open: (p) => call('open', p),
  setDirty: (v) => ipcRenderer.send('dirty', !!v),
});
