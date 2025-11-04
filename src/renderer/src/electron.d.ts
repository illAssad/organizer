export interface ElectronAPI {
  claude: {
    query: (prompt: string, todoContext?: any) => Promise<string>;
    executeTool: (toolName: string, toolInput: any) => Promise<any>;
    saveApiKey: (apiKey: string) => Promise<void>;
    hasApiKey: () => Promise<boolean>;
    removeApiKey: () => Promise<void>;
  };
  notifications: {
    show: (options: {
      title: string;
      body: string;
      silent?: boolean;
      urgency?: string;
    }) => Promise<void>;
    requestPermission: () => Promise<string>;
    getSettings: () => Promise<{
      enabled: boolean;
      sound: boolean;
      urgency: string;
    }>;
    saveSettings: (settings: {
      enabled: boolean;
      sound: boolean;
      urgency: string;
    }) => Promise<void>;
  };
  window: {
    openSettings: () => Promise<void>;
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
    electronAPI?: ElectronAPI;
  }
}
