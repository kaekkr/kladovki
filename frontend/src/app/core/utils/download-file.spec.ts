import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadFile, toCsv } from './csv';

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: vi.fn() },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));

const writeFile = vi.mocked(Filesystem.writeFile);
const share = vi.mocked(Share.share);
const csv = toCsv(['Дата', 'Сумма, ₸'], [['01.11.2026', 5000]]);

describe('downloadFile', () => {
  let click: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    writeFile.mockReset().mockResolvedValue({ uri: 'file:///cache/report.csv' });
    share.mockReset().mockResolvedValue({ activityType: '' });
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: () => 'blob:report',
        revokeObjectURL: () => undefined,
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('website: clicks a download link at once and leaves the phone plugins alone', () => {
    void downloadFile(csv, 'Мои платежи.csv');

    expect(click).toHaveBeenCalledOnce();
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect([link.download, link.href]).toEqual(['Мои платежи.csv', 'blob:report']);
    expect(writeFile).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  describe('in the app', () => {
    beforeEach(() => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    });

    it.each([
      ['text', csv],
      ['a server file', new Blob([csv], { type: 'text/csv' })],
    ])('saves %s byte for byte (BOM, Cyrillic) and opens the share sheet', async (_, data) => {
      await downloadFile(data, 'Мои платежи.csv');

      const saved = writeFile.mock.calls[0][0];
      expect(saved).toMatchObject({ path: 'Мои платежи.csv', directory: Directory.Cache });
      const bytes = [...atob(saved.data as string)].map((c) => c.charCodeAt(0));
      expect(bytes).toEqual([...new TextEncoder().encode(csv)]);
      expect(bytes.slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
      expect(share).toHaveBeenCalledWith(
        expect.objectContaining({ files: ['file:///cache/report.csv'] }),
      );
      expect(click).not.toHaveBeenCalled();
    });

    it('treats a closed share sheet as done', async () => {
      share.mockRejectedValue(new Error('Share canceled'));
      await expect(downloadFile(csv, 'a.csv')).resolves.toBeUndefined();
    });

    it('reports a real sharing or saving failure', async () => {
      share.mockRejectedValue(new Error('No app'));
      await expect(downloadFile(csv, 'a.csv')).rejects.toThrow('No app');

      writeFile.mockRejectedValue(new Error('No space'));
      await expect(downloadFile(csv, 'a.csv')).rejects.toThrow('No space');
    });
  });
});
