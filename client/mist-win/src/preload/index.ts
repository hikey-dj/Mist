import { contextBridge } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { ipcRenderer } from 'electron'

// Custom APIs for renderer
const api = {
  // Function to open URLs in default browser
  openExternalUrl: (url: string) => ipcRenderer.invoke('open-external-url', url),
  // Function to listen for OAuth callback
  onAuthCallback: (callback: (code: string, state: string) => void) => {
    const listener = (_event, code, state) => callback(code, state)
    ipcRenderer.on('auth-callback', listener)
    return () => ipcRenderer.removeListener('auth-callback', listener)
  },
  // Function to listen for auth success
  onAuthSuccess: (callback: (data: any) => void) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('auth-success', listener)
    return () => ipcRenderer.removeListener('auth-success', listener)
  },
  // Function to listen for auth errors
  onAuthError: (callback: (error: string) => void) => {
    const listener = (_event, error) => callback(error)
    ipcRenderer.on('auth-error', listener)
    return () => ipcRenderer.removeListener('auth-error', listener)
  },
  // Function to get the auth port
  getAuthPort: () => ipcRenderer.invoke('get-auth-port'),
  // Get all states
  getAllStates: () => ipcRenderer.invoke('get-all-states'),
  // Delete device data
  deleteDeviceData: () => ipcRenderer.invoke('delete-device-data'),
  // Logout function
  logout: () => ipcRenderer.invoke('logout'),
  // Function to list files in a directory
  fileSystem: {
    listFiles: (path: string) => ipcRenderer.invoke('fetch-files', path),
    downloadFile: (filePath: string) => ipcRenderer.invoke('download-file', filePath),
    deleteFile: (filePath: string) => ipcRenderer.invoke('delete-file', filePath),
    uploadFile: (filePath: string) => ipcRenderer.invoke('upload-file', filePath),
  },
  refreshAccessToken: () => ipcRenderer.invoke('refresh-tokens'),
  // Function for handling WebRTC connections
  webrtc: {
    createPeerConnection: (deviceID: string) => ipcRenderer.invoke('create-peer-connection', deviceID),
    closePeerConnection: () => ipcRenderer.invoke('close-peer-connection'),
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
