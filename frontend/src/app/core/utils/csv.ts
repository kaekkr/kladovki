import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { isNativeApp } from '../auth/native-start.guard';

const BOM = '﻿';

function cell(v: string | number): string {
  const s = String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV that Excel (Russian locale) opens correctly: UTF-8 BOM, ";" separators, CRLF. */
export function toCsv(header: string[], rows: (string | number)[][]): string {
  return BOM + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}

/** Base64 of the exact bytes: `blob.text()` would drop the BOM Excel needs. */
function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** The Android WebView ignores download links, so the app offers the file in the share sheet. */
async function shareFile(blob: Blob, filename: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: await toBase64(blob),
    directory: Directory.Cache, // the only folder the stock Android template lets us share from
  });
  try {
    await Share.share({ files: [uri], dialogTitle: 'Сохранить или отправить файл' });
  } catch (err) {
    // The plugin has no error code for "the person closed the sheet", only this message.
    if ((err as Error).message !== 'Share canceled') throw err;
  }
}

/** Gives `data` to the user as `filename`: a browser download, or the share sheet in the app. */
export async function downloadFile(data: Blob | string, filename: string): Promise<void> {
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/csv;charset=utf-8' }) : data;
  if (isNativeApp()) return shareFile(blob, filename);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const KZ_OFFSET_MS = 5 * 3600 * 1000;

/** Is an ISO time within [from, to] (YYYY-MM-DD, inclusive, Kazakhstan days)? Empty bounds = open. */
export function inPeriod(iso: string, from: string, to: string): boolean {
  const day = new Date(new Date(iso).getTime() + KZ_OFFSET_MS).toISOString().slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
}
