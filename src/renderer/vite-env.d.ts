/// <reference types="vite/client" />
import type { LumaForgeApi } from '../shared/types';

declare global {
  interface Window {
    lumaForge: LumaForgeApi;
  }
}

export {};
