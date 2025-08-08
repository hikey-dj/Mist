const api = {
    openExternalUrl: (url: string) => ipcRenderer.invoke('open-external-url', url),
}

declare module '*.png' {
    const value: string;
    export default value;
  }