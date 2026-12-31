import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import {
  DEFAULT_STRENGTH,
  createDefaultEnhancementSettings,
  solveEnhancementRecipe,
} from '../../shared/enhancementRecipe';
import {
  SUPPORTED_VIDEO_EXTENSIONS,
  suggestEnhancedOutputPath,
} from '../../shared/formats';
import type {
  AnalyzeVideoResult,
  EnhancementRecipe,
  ExportCodec,
  ExportRequest,
} from '../../shared/types';
import { renderMotionPreview, renderPreviewPair } from '../engines/previewRenderer';
import { getToolStatusReport } from '../engines/toolResolver';
import { analyzeVideo } from '../engines/videoAnalyzer';
import { cancelActiveExport, exportEnhancedVideo } from '../engines/videoExporter';
import { probeVideo } from '../engines/videoProbe';

const analyzedHdrByPath = new Map<string, boolean>();

export function registerIpcHandlers(): void {
  ipcMain.handle('tools:status', async () => getToolStatusReport());

  ipcMain.handle('dialog:openVideo', async () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose a Video to Enhance',
      properties: ['openFile'],
      filters: [
        {
          name: 'Video Files',
          extensions: [...SUPPORTED_VIDEO_EXTENSIONS],
        },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle(
    'dialog:saveVideo',
    async (_event, defaultPath: string, codec: ExportCodec) => {
      const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
      const label = codec === 'hevc' ? 'HEVC MP4 Video' : 'H.264 MP4 Video';
      const result = await dialog.showSaveDialog(win, {
        title: 'Save Enhanced Video',
        defaultPath,
        filters: [
          { name: label, extensions: ['mp4'] },
          { name: 'QuickTime Movie', extensions: ['mov'] },
          { name: 'All Video Files', extensions: ['mp4', 'mov', 'm4v', 'mkv'] },
        ],
      });
      if (result.canceled || !result.filePath) {
        return null;
      }
      return result.filePath;
    },
  );

  ipcMain.handle('video:analyze', async (_event, filePath: string): Promise<AnalyzeVideoResult> => {
    const probe = await probeVideo(filePath);
    analyzedHdrByPath.set(filePath, probe.isHdr);
    const metrics = await analyzeVideo(filePath, probe);
    const recipe = solveEnhancementRecipe(
      metrics,
      createDefaultEnhancementSettings(DEFAULT_STRENGTH),
    );
    const initialTimestamp =
      metrics.sampleTimestampsSec.length > 0
        ? metrics.sampleTimestampsSec[Math.floor(metrics.sampleTimestampsSec.length / 2)]
        : Math.max(0, probe.durationSec * 0.5);
    const preview = await renderPreviewPair(
      filePath,
      initialTimestamp,
      recipe,
      'original',
      probe.isHdr,
    );
    const suggestedOutputPath = suggestEnhancedOutputPath(filePath, 'h264');

    return {
      probe,
      metrics,
      recipe,
      preview,
      suggestedOutputPath,
    };
  });

  ipcMain.handle(
    'video:preview',
    async (
      _event,
      filePath: string,
      timestampSec: number,
      recipe: EnhancementRecipe,
      upscale?: 'original' | '1080p' | '4k',
    ) => {
      const isHdr = analyzedHdrByPath.get(filePath) ?? false;
      return renderPreviewPair(filePath, timestampSec, recipe, upscale ?? 'original', isHdr);
    },
  );

  ipcMain.handle(
    'video:motionPreview',
    async (_event, filePath: string, timestampSec: number, recipe: EnhancementRecipe) => {
      const isHdr = analyzedHdrByPath.get(filePath) ?? false;
      return renderMotionPreview(filePath, timestampSec, recipe, isHdr);
    },
  );

  ipcMain.handle('video:export', async (event, request: ExportRequest) => {
    return exportEnhancedVideo(request, (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('export:progress', progress);
      }
    });
  });

  ipcMain.handle('video:cancelExport', async () => cancelActiveExport());

  ipcMain.handle('shell:revealFile', async (_event, filePath: string) => {
    if (filePath) {
      shell.showItemInFolder(filePath);
    }
  });
}
