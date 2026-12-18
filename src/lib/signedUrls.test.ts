import { beforeEach, describe, expect, it, vi } from 'vitest';

const createSignedUrl = vi.fn();
let counter = 0;

vi.mock('./supabase', () => ({
  supabase: { storage: { from: () => ({ createSignedUrl }) } },
}));

const { cachedSignedUrl, signedUrl } = await import('./signedUrls');

describe('signedUrl cache', () => {
  beforeEach(() => {
    createSignedUrl.mockReset();
    createSignedUrl.mockImplementation(async (path: string) => ({
      data: { signedUrl: `https://x/${path}?token=${++counter}` },
    }));
  });

  it('reuses the same URL for the same object, so the browser cache hits', async () => {
    const a = await signedUrl('b', 'reuse.webp');
    const b = await signedUrl('b', 'reuse.webp');
    expect(a).toBe(b);
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
    expect(cachedSignedUrl('b', 'reuse.webp')).toBe(a);
  });

  it('shares one request between concurrent asks', async () => {
    const [a, b] = await Promise.all([signedUrl('b', 'once.webp'), signedUrl('b', 'once.webp')]);
    expect(a).toBe(b);
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('signs again once the URL is close to expiring', async () => {
    vi.useFakeTimers();
    try {
      const a = await signedUrl('b', 'old.webp');
      vi.advanceTimersByTime(56 * 60 * 1000);
      const b = await signedUrl('b', 'old.webp');
      expect(b).not.toBe(a);
      expect(createSignedUrl).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not cache failures', async () => {
    createSignedUrl.mockResolvedValueOnce({ data: null });
    expect(await signedUrl('b', 'fail.webp')).toBeNull();
    expect(await signedUrl('b', 'fail.webp')).toMatch(/fail\.webp/);
  });
});
