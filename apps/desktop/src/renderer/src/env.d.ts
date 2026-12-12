/// <reference types="vite/client" />

import type { TatamiDesktopBridge } from '../../preload/index';

declare global {
  interface Window {
    tatamiDesktop?: TatamiDesktopBridge;
  }
}

export {};
