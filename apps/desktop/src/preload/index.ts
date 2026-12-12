import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

const bridge = {
  openDisplay: (): Promise<{ open: boolean; secondary?: boolean }> =>
    ipcRenderer.invoke('display:open'),
  closeDisplay: (): Promise<{ open: boolean }> => ipcRenderer.invoke('display:close'),
  displayStatus: (): Promise<{ open: boolean }> => ipcRenderer.invoke('display:status'),
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  sendScoreboard: (data: unknown): void => {
    ipcRenderer.send('scoreboard:publish', data);
  },
  onScoreboard: (callback: (data: unknown) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on('scoreboard:state', listener);
    return () => ipcRenderer.removeListener('scoreboard:state', listener);
  },
  onDisplayClosed: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('display:closed', listener);
    return () => ipcRenderer.removeListener('display:closed', listener);
  },
};

contextBridge.exposeInMainWorld('tatamiDesktop', bridge);

export type TatamiDesktopBridge = typeof bridge;
