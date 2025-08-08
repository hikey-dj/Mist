interface Window {
  api: {
    openExternalUrl: (url: string) => void;
    onAuthSuccess: (callback: (data: any) => void) => () => void;
    onAuthError: (callback: (error: string) => void) => () => void;
    getAuthPort: () => Promise<number|null>;
    getAllStates: () => Promise<User|null>;
    deleteDeviceData: () => Promise<boolean>;
    logout: () => Promise<boolean>;
    fileSystem: {
      listFiles: (path: string) => Promise<Files[]>;
      downloadFile: (filePath: string) => Promise<{ success: boolean; error?: string }>;
      deleteFile: (filePath: string) => Promise<boolean>;
      uploadFile: (filePath: string) => Promise<{ success: boolean; error?: string }>;
    };
    refreshAccessToken: () => Promise<{ success: boolean; accessToken?: string; error?: string }>;
    webrtc: {
      createPeerConnection: (deviceID: string) => Promise<{ success: boolean; error?: string }> | null;
      closePeerConnection: () => Promise<{ success: boolean; error?: string }> | null;
    };
  };
}

interface User {
  accessToken: string;
  refreshToken: string;
  email: string;
  userName: string;
  lastName: string;
  deviceId: string;
}

interface Device {
  ID: string;
  Name: string;
  OS: string;
  UserID: string;
  Online: boolean;
  CreatedAt: string;
}

interface Files {
  Name: string;
  Path: string;
  Size: number;
  isDirectory: boolean;
  modifiedTime: string;
  modifiedDate?: string;
}
