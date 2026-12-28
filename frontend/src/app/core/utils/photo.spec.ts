import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fitPhoto, shrinkPhoto } from './photo';

describe('fitPhoto', () => {
  it('fits the long side into 1600 px and never enlarges', () => {
    expect(fitPhoto(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitPhoto(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitPhoto(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitPhoto(20000, 5)).toEqual({ width: 1600, height: 1 });
  });
});

describe('shrinkPhoto', () => {
  const qualities: number[] = [];
  let sizes: number[];

  beforeEach(() => {
    qualities.length = 0;
    URL.createObjectURL = vi.fn(() => 'blob:original');
    URL.revokeObjectURL = vi.fn();
    HTMLImageElement.prototype.decode = () => Promise.resolve();
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(4000);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(3000);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type, quality) => {
      qualities.push(quality as number);
      done(new Blob([new Uint8Array(sizes.shift()!)], { type }));
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('lowers the quality until the photo is small enough', async () => {
    sizes = [900_000, 400_000, 250_000, 100_000];
    const photo = await shrinkPhoto(new Blob(['x']));
    expect(photo.type).toBe('image/jpeg');
    expect(photo.size).toBe(250_000);
    expect(qualities).toEqual([0.8, 0.65, 0.5]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:original');
  });

  it('rejects a file the browser cannot open and releases it', async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('HEIC'));
    await expect(shrinkPhoto(new Blob(['x']))).rejects.toThrow();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:original');
  });
});
