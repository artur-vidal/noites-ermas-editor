// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createSignedUrls = vi.fn();
let counter = 0;

vi.mock('./supabase', () => ({
  supabase: { storage: { from: () => ({ createSignedUrls }) } },
}));

const { cachedSignedUrl, setSignedUrlOwner, signedUrl } = await import('./signedUrls');

const signAll = async (paths: string[]) => ({
  data: paths.map((path) => ({
    path,
    error: null,
    signedUrl: `https://x/${path}?token=${++counter}`,
  })),
  error: null,
});

describe('signedUrl cache', () => {
  beforeEach(() => {
    createSignedUrls.mockReset();
    createSignedUrls.mockImplementation(signAll);
    localStorage.clear();
  });

  it('reuses the same URL for the same object, so the browser cache hits', async () => {
    const a = await signedUrl('b', 'reuse.webp');
    const b = await signedUrl('b', 'reuse.webp');
    expect(a).toBe(b);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(cachedSignedUrl('b', 'reuse.webp')).toBe(a);
  });

  it('shares one request between concurrent asks', async () => {
    const [a, b] = await Promise.all([signedUrl('b', 'once.webp'), signedUrl('b', 'once.webp')]);
    expect(a).toBe(b);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it('signs again once the URL is close to expiring', async () => {
    vi.useFakeTimers();
    try {
      const first = signedUrl('b', 'old.webp');
      await vi.runAllTimersAsync();
      const a = await first;
      vi.advanceTimersByTime((12 * 60 - 4) * 60 * 1000);
      const second = signedUrl('b', 'old.webp');
      await vi.runAllTimersAsync();
      const b = await second;
      expect(b).not.toBe(a);
      expect(createSignedUrls).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not cache failures', async () => {
    createSignedUrls.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    expect(await signedUrl('b', 'fail.webp')).toBeNull();
    expect(await signedUrl('b', 'fail.webp')).toMatch(/fail\.webp/);
  });

  it('signs the objects asked for together in one request', async () => {
    const [a, b, c] = await Promise.all([
      signedUrl('b', 'one.webp'),
      signedUrl('b', 'two.webp'),
      signedUrl('b', 'three.webp'),
    ]);
    expect([a, b, c]).toEqual([
      expect.stringMatching(/one/),
      expect.stringMatching(/two/),
      expect.stringMatching(/three/),
    ]);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls.mock.calls[0]![0]).toEqual(['one.webp', 'two.webp', 'three.webp']);
  });

  it('keeps the URLs for the same account across reloads, not for another one', async () => {
    vi.useFakeTimers();
    try {
      setSignedUrlOwner('user-a');
      const p = signedUrl('b', 'kept.webp');
      await vi.runAllTimersAsync();
      const url = await p;
      expect(localStorage.getItem('vg-signed-urls')).toContain('kept.webp');
      // A reload: the module's memory starts empty, the browser storage doesn't.
      vi.resetModules();
      const reloaded = await import('./signedUrls');
      reloaded.setSignedUrlOwner('user-a');
      expect(reloaded.cachedSignedUrl('b', 'kept.webp')).toBe(url);
      vi.resetModules();
      const other = await import('./signedUrls');
      other.setSignedUrlOwner('user-b');
      expect(other.cachedSignedUrl('b', 'kept.webp')).toBeNull();
      expect(localStorage.getItem('vg-signed-urls')).toBeNull();
    } finally {
      vi.useRealTimers();
      setSignedUrlOwner(null);
    }
  });
});
