const { contextBridge, ipcRenderer } = require('electron');

console.log('Preload script is running');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Claude API
  claude: {
    query: (prompt, todoContext) => ipcRenderer.invoke('claude:query', prompt, todoContext),
    executeTool: (toolName, toolInput) => ipcRenderer.invoke('claude:executeTool', toolName, toolInput),
    saveApiKey: (apiKey) => ipcRenderer.invoke('claude:saveApiKey', apiKey),
    hasApiKey: () => ipcRenderer.invoke('claude:hasApiKey'),
    removeApiKey: () => ipcRenderer.invoke('claude:removeApiKey')
  },

  // Google Calendar Integration
  google: {
    getAuthUrl: () => ipcRenderer.invoke('google:getAuthUrl'),
    completeAuth: (code) => ipcRenderer.invoke('google:completeAuth', code),
    disconnect: () => ipcRenderer.invoke('google:disconnect'),
    getAuthStatus: () => ipcRenderer.invoke('google:getAuthStatus')
  },

  // Notifications
  notifications: {
    show: (options) => ipcRenderer.invoke('notification:show', options),
    requestPermission: () => ipcRenderer.invoke('notification:requestPermission'),
    getSettings: () => ipcRenderer.invoke('notification:getSettings'),
    saveSettings: (settings) => ipcRenderer.invoke('notification:saveSettings', settings)
  },

  // Window management
  window: {
    openSettings: () => ipcRenderer.invoke('window:openSettings'),
    openPopup: () => ipcRenderer.invoke('window:openPopup'),
    closePopup: () => ipcRenderer.invoke('window:closePopup'),
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close')
  },

  // System
  system: {
    getAutoLaunch: () => ipcRenderer.invoke('system:getAutoLaunch'),
    setAutoLaunch: (enabled) => ipcRenderer.invoke('system:setAutoLaunch', enabled),
    quit: () => ipcRenderer.invoke('system:quit')
  },

  // Event listeners
  on: (channel, callback) => {
    const subscription = (_event, ...args) => callback(...args);
    ipcRenderer.on(channel, subscription);

    // Return unsubscribe function
    return () => {
      ipcRenderer.removeListener(channel, subscription);
    };
  }
});

console.log('electronAPI exposed to window');
