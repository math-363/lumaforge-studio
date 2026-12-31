import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  EnhancementRecipe,
  ExportCodec,
  ExportProgressEvent,
  ExportRequest,
  LumaForgeApi,
  UpscaleTarget,
} from '../shared/types';

const api: LumaForgeApi = {
  getToolStatus: () => ipcRenderer.invoke('tools:status'),
  openVideoDialog: () => ipcRenderer.invoke('dialog:openVideo'),
  saveVideoDialog: (defaultPath: string, codec: ExportCodec) =>
    ipcRenderer.invoke('dialog:saveVideo', defaultPath, codec),
  analyzeVideo: (filePath: string) => ipcRenderer.invoke('video:analyze', filePath),
  renderPreview: (
    filePath: string,
    timestampSec: number,
    recipe: EnhancementRecipe,
    upscale?: UpscaleTarget,
  ) => ipcRenderer.invoke('video:preview', filePath, timestampSec, recipe, upscale),
  renderMotionPreview: (filePath: string, timestampSec: number, recipe: EnhancementRecipe) =>
    ipcRenderer.invoke('video:motionPreview', filePath, timestampSec, recipe),
  exportVideo: (request: ExportRequest) => ipcRenderer.invoke('video:export', request),
  cancelExport: () => ipcRenderer.invoke('video:cancelExport'),
  revealInFileManager: (filePath: string) => ipcRenderer.invoke('shell:revealFile', filePath),
  getPlatform: () => process.platform,
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return (file as File & { path?: string }).path ?? '';
    }
  },
  onExportProgress: (callback: (event: ExportProgressEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: ExportProgressEvent) =>
      callback(data);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
  onMenuOpenVideo: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('menu:open-video', listener);
    return () => ipcRenderer.removeListener('menu:open-video', listener);
  },
  onMenuExportVideo: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('menu:export-video', listener);
    return () => ipcRenderer.removeListener('menu:export-video', listener);
  },
};

contextBridge.exposeInMainWorld('lumaForge', api);
