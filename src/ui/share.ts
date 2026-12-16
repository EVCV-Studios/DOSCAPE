// Sharing a picture made in the game (the printer's sheet). In the apps it goes to the phone's own
// share sheet: the PNG is written to the app's cache and handed over as a file. In a browser it uses
// the Web Share API when that takes files, and otherwise saves the PNG as a download.

import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** How it went: shared (or the sheet was shown), saved as a download, cancelled by the player, or failed. */
export type ShareOutcome = 'shared' | 'saved' | 'cancelled' | 'failed';

const pngOf = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));

/** The player closed the share sheet without picking anything: not an error. */
const isCancel = (e: unknown) => {
  const m = `${(e as { name?: string })?.name ?? ''} ${(e as { message?: string })?.message ?? e}`.toLowerCase();
  return m.includes('abort') || m.includes('cancel');
};

export async function shareImage(canvas: HTMLCanvasElement, fileName: string, title: string): Promise<ShareOutcome> {
  try {
    if (Capacitor.isNativePlatform()) {
      const data = canvas.toDataURL('image/png').split(',')[1];
      const { uri } = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
      await Share.share({ title, files: [uri], dialogTitle: title });
      return 'shared';
    }
    const blob = await pngOf(canvas);
    if (!blob) return 'failed';
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return 'shared';
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'saved';
  } catch (e) {
    return isCancel(e) ? 'cancelled' : 'failed';
  }
}
