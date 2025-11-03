export interface ElectronAPI {
  claude: {
    query: (prompt: string, todoContext?: any) => Promise<string>;
    saveApiKey: (apiKey: string) => Promise<void>;
    hasApiKey: () => Promise<boolean>;
    removeApiKey: () => Promise<void>;
  };
  notifications: {
    show: (title: string, body: string) => Promise<void>;
  };
  window: {
    openSettings: () => Promise<void>;
    openChat: () => Promise<void>;
    openPopup: () => Promise<void>;
    closePopup: () => Promise<void>;
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
  };
  system: {
    getAutoLaunch: () => Promise<boolean>;
    setAutoLaunch: (enabled: boolean) => Promise<void>;
    quit: () => Promise<void>;
  };
  on: (channel: string, callback: Function) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
