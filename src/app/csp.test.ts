import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import headers from '../../public/_headers?raw';

// The Content-Security-Policy (public/_headers) allows the one inline script of index.html by
// its hash: editing that script without updating the hash would break the theme on load.
const csp = /Content-Security-Policy:\s*(.+)/.exec(headers)?.[1] ?? '';

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

describe('content security policy', () => {
  it('allows every inline script of index.html by hash', async () => {
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(inline.length).toBeGreaterThan(0);
    for (const code of inline) expect(csp).toContain(`'sha256-${await sha256(code)}'`);
  });

  it('never allows inline or eval scripts', () => {
    const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] ?? '';
    expect(scriptSrc).not.toBe('');
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(scriptSrc).not.toContain('unsafe-eval');
  });
});
