import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { E2E_USERS, resetPlayerSheet } from './global-setup';

const openContexts: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((c) => c.close()));
});
test.beforeEach(resetPlayerSheet);

async function login(browser: Browser, user: { username: string; password: string }) {
  const context = await browser.newContext();
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto('/entrar');
  await page.getByLabel('Usuário').fill(user.username);
  await page.getByLabel('Senha').fill(user.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Olá|Grupo/ })).toBeVisible();
  return page;
}

async function joinSession(page: Page) {
  await page.getByRole('button', { name: /Entrar na sessão/ }).click();
  await expect(page.getByRole('button', { name: /Som da sessão|♪/ })).toBeVisible();
}

/** A mono 16-bit WAV with a tone, generated in memory (no assets in the repo). */
function toneWav(seconds: number, freq = 440, rate = 22050): Buffer {
  const n = Math.floor(seconds * rate);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function upload(gm: Page, kind: string, name: string, mimeType: string, buffer: Buffer) {
  await gm.getByLabel('Tipo').selectOption(kind);
  await gm.getByLabel(/Arquivos/).setInputFiles({ name, mimeType, buffer });
  await gm.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(gm.getByText(/Enviado:/)).toBeVisible({ timeout: 30_000 });
}

type Debug = {
  serverNow: number;
  expected: number | null;
  actual: number | null;
  clockError: number;
  sync: { rate: number; drift: number | null; resyncs: number } | null;
};
const debug = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __media: { debugPosition(c: string): Debug } }).__media.debugPosition(
      'music',
    ),
  );

test('music starts in sync on every client after all of them loaded it', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);

  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'tema-de-teste.wav', 'audio/wav', toneWav(20));

  const music = gm.getByRole('region', { name: 'Canal: Música' });
  await music.getByRole('button', { name: 'Tocar tema de teste' }).click();
  // Everyone loads, then it starts by itself.
  await expect(music.getByText('Tocando')).toBeVisible({ timeout: 20_000 });
  await expect(ana.getByRole('button', { name: /♪ tema de teste/ })).toBeVisible();
  await gm.waitForTimeout(1500);

  // Same instant on the shared clock: both devices must be at the same position.
  const [a, b] = await Promise.all([debug(gm), debug(ana)]);
  expect(a.actual).not.toBeNull();
  expect(b.actual).not.toBeNull();
  // Each device matches the shared timeline…
  expect(Math.abs(a.actual! - a.expected!)).toBeLessThan(50);
  expect(Math.abs(b.actual! - b.expected!)).toBeLessThan(50);
  // …so they match each other (adjusting for the few ms between the two reads).
  const between = Math.abs(a.actual! - b.actual! - (a.serverNow - b.serverNow));
  expect(between).toBeLessThan(60);

  // A shared-clock correction of 80 ms on Ana's device (what a re-sync over a poor network
  // can do): she catches up by playing a hair faster — no re-start, no audible hiccup.
  await ana.evaluate(() => {
    (window as unknown as { __media: { clock: { offset: number } } }).__media.clock.offset += 80;
  });
  await ana.waitForTimeout(3000);
  const caught = await debug(ana);
  expect(caught.sync!.resyncs).toBe(0);
  expect(caught.sync!.rate).toBeGreaterThan(1);
  expect(caught.sync!.rate).toBeLessThanOrEqual(1.003);
  expect(Math.abs(caught.sync!.drift!)).toBeLessThan(85);

  // Pause / resume keep everyone together.
  await music.getByRole('button', { name: 'Pausar' }).click();
  await expect(music.getByText('Pausado')).toBeVisible();
  await music.getByRole('button', { name: 'Continuar' }).click();
  await expect(music.getByText('Tocando')).toBeVisible();
  await gm.waitForTimeout(1500);
  const [c, d] = await Promise.all([debug(gm), debug(ana)]);
  expect(Math.abs(c.actual! - d.actual! - (c.serverNow - d.serverNow))).toBeLessThan(60);

  await music.getByRole('button', { name: 'Parar' }).click();
  await expect(music.getByText('Parado')).toBeVisible();
});

test('the GM waits for a slow client, or starts anyway', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  // Ana's downloads are slowed down a lot.
  await ana.route('**/storage/v1/object/sign/media/**', async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue();
  });

  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'lento.wav', 'audio/wav', toneWav(10, 330));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  await music.getByRole('button', { name: 'Tocar lento' }).click();
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  await expect(music.getByRole('list', { name: 'Quem já carregou' })).toContainText('…');
  // Still waiting for Ana after 2 s.
  await gm.waitForTimeout(2000);
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  // Then she finishes and it starts.
  await expect(music.getByText('Tocando')).toBeVisible({ timeout: 20_000 });
});

test('sound effects play immediately for everyone', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await ana.evaluate(() => {
    const w = window as unknown as {
      __sfxCount: number;
      __media: { engine: { playSfx: (b: unknown) => void } };
    };
    w.__sfxCount = 0;
    const orig = w.__media.engine.playSfx.bind(w.__media.engine);
    w.__media.engine.playSfx = (b) => {
      w.__sfxCount++;
      orig(b);
    };
  });

  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'sfx', 'porta.wav', 'audio/wav', toneWav(0.5, 880));
  await gm
    .getByRole('region', { name: 'Efeitos sonoros' })
    .getByRole('button', { name: 'porta', exact: true })
    .click();
  await expect
    .poll(() => ana.evaluate(() => (window as unknown as { __sfxCount: number }).__sfxCount))
    .toBe(1);
});

const CUTSCENE = 'private/media/cutscene.mp4';

test('cutscenes open full screen for everyone, in sync', async ({ browser }) => {
  test.skip(!existsSync(CUTSCENE), 'needs private/media/cutscene.mp4 (not in the repo)');
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  // Ana runs on a 4× slower CPU and must still play without a seek storm. (Slow seeks on real
  // phones are covered by the simulation in videoFollower.test.ts.)
  const cdp = await ana.context().newCDPSession(ana);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await ana.evaluate(() => {
    const w = window as unknown as { __seeks: number };
    w.__seeks = 0;
    document.addEventListener('seeking', () => w.__seeks++, true);
  });

  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'video', 'cutscene.mp4', 'video/mp4', readFileSync(CUTSCENE));
  await gm
    .getByRole('region', { name: 'Canal: Cutscenes' })
    .getByRole('button', { name: 'Exibir cutscene' })
    .click();

  for (const p of [gm, ana]) {
    await expect(p.getByRole('dialog', { name: /Cutscene/ }).locator('video')).toBeVisible({
      timeout: 20_000,
    });
  }
  await gm.waitForTimeout(5000);
  const time = (p: Page) =>
    p.evaluate(() => {
      const v = document.querySelector('.cutscene-video') as HTMLVideoElement;
      const m = (window as unknown as { __media: { clock: { now(): number } } }).__media;
      return { t: v.currentTime * 1000, now: m.clock.now(), paused: v.paused };
    });
  const [a, b] = await Promise.all([time(gm), time(ana)]);
  expect(a.paused).toBe(false);
  expect(b.paused).toBe(false);
  expect(Math.abs(a.t - b.t - (a.now - b.now))).toBeLessThan(120);
  expect(
    await ana.evaluate(() => (window as unknown as { __seeks: number }).__seeks),
  ).toBeLessThanOrEqual(2);

  // The picture fits the screen, whatever its shape (wide desktop, portrait and landscape phone).
  for (const size of [
    { width: 1280, height: 600 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await ana.setViewportSize(size);
    const box = await ana.evaluate(() => {
      const v = document.querySelector('.cutscene-video') as HTMLVideoElement;
      const r = v.getBoundingClientRect();
      // Rendered picture inside the element (object-fit: contain).
      const scale = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
      const w = v.videoWidth * scale;
      const h = v.videoHeight * scale;
      return {
        top: r.top + (r.height - h) / 2,
        left: r.left + (r.width - w) / 2,
        bottom: r.top + (r.height + h) / 2,
        right: r.left + (r.width + w) / 2,
      };
    });
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(size.height);
    expect(box.right).toBeLessThanOrEqual(size.width);
  }

  // Players can't close it; the GM stops it for everyone.
  await expect(ana.getByRole('button', { name: 'Parar cutscene' })).toHaveCount(0);
  await gm.getByRole('button', { name: 'Parar cutscene' }).click();
  await expect(ana.getByRole('dialog', { name: /Cutscene/ })).toHaveCount(0);
});

type Rows = Record<
  string,
  { status: string; started_at: number | null; start_with: string | null }
>;
const rowsOf = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __media: { getSnapshot(): { rows: Rows } } }).__media.getSnapshot()
        .rows,
  );

test('music and ambience never play together; controls respond at once', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'tema-a.wav', 'audio/wav', toneWav(20, 440));
  await upload(gm, 'ambience', 'chuva.wav', 'audio/wav', toneWav(20, 220));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  const ambience = gm.getByRole('region', { name: 'Canal: Ambiente' });

  await ambience.getByRole('button', { name: 'Tocar chuva' }).click();
  await expect(ambience.getByText('Tocando')).toBeVisible();
  await music.getByRole('button', { name: 'Tocar tema a' }).click();
  await expect(music.getByText('Tocando')).toBeVisible({ timeout: 20_000 });
  await expect(ambience.getByText('Parado')).toBeVisible();
  await expect.poll(async () => (await rowsOf(ana)).ambience?.status).toBe('idle');

  await ambience.getByRole('button', { name: 'Tocar chuva' }).click();
  await expect(music.getByText('Parado')).toBeVisible();
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('idle');

  // Optimistic controls: the checkbox flips before any server round trip…
  await gm.route('**/rest/v1/rpc/set_playback', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  const loop = ambience.getByRole('checkbox', { name: 'Loop' });
  const wasLooping = await loop.isChecked();
  await loop.click();
  await expect(loop).toBeChecked({ checked: !wasLooping, timeout: 300 });
  // …and so does a fade slider, which is saved for everyone.
  await music.getByText(/^Fades:/).click();
  const fadeIn = music.getByRole('slider', { name: 'Fade de entrada: Música' });
  await fadeIn.fill('4000');
  await expect(music.getByText('Fade de entrada: 4 s')).toBeVisible({ timeout: 300 });
  await gm.unroute('**/rest/v1/rpc/set_playback');
  await expect
    .poll(async () =>
      ana.evaluate(
        () =>
          (
            window as unknown as {
              __media: { getSnapshot(): { rows: Record<string, { fade_in_ms: number }> } };
            }
          ).__media.getSnapshot().rows.music?.fade_in_ms,
      ),
    )
    .toBe(4000);
});

test('a cutscene pauses the music, or starts its own music that outlives it', async ({
  browser,
}) => {
  test.skip(!existsSync(CUTSCENE), 'needs private/media/cutscene.mp4 (not in the repo)');
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'tema-b.wav', 'audio/wav', toneWav(30, 500));
  await upload(gm, 'music', 'final.wav', 'audio/wav', toneWav(30, 600));
  await upload(gm, 'video', 'cena.mp4', 'video/mp4', readFileSync(CUTSCENE));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  const video = gm.getByRole('region', { name: 'Canal: Cutscenes' });

  await music.getByRole('button', { name: 'Tocar tema b' }).click();
  await expect(music.getByText('Tocando')).toBeVisible({ timeout: 20_000 });

  // A plain cutscene pauses the music.
  await video.getByRole('button', { name: 'Exibir cena' }).click();
  await expect(video.getByText('Tocando')).toBeVisible({ timeout: 20_000 });
  await expect(music.getByText('Pausado')).toBeVisible();
  await gm.getByRole('button', { name: 'Parar cutscene' }).click();
  await expect(ana.getByRole('dialog', { name: /Cutscene/ })).toHaveCount(0);

  // "Parar música": the music stops instead of pausing.
  await music.getByRole('button', { name: 'Continuar' }).click();
  await expect(music.getByText('Tocando')).toBeVisible();
  await video.getByLabel(/Parar música/).check();
  await video.getByRole('button', { name: 'Exibir cena' }).click();
  await expect(video.getByText('Tocando')).toBeVisible({ timeout: 20_000 });
  await expect(music.getByText('Parado')).toBeVisible();
  await gm.getByRole('button', { name: 'Parar cutscene' }).click();
  await expect(ana.getByRole('dialog', { name: /Cutscene/ })).toHaveCount(0);

  // With a music: both load, then start on the same instant.
  await video.getByLabel(/Música junto/).selectOption({ label: 'final' });
  await video.getByRole('button', { name: 'Exibir cena' }).click();
  await expect(video.getByText('Tocando')).toBeVisible({ timeout: 20_000 });
  await expect(music.getByText('Tocando')).toBeVisible();
  await expect(music.locator('.now-playing')).toContainText('final');
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('playing');
  const rows = await rowsOf(ana);
  expect(rows.music!.started_at).toBe(rows.video!.started_at);
  expect(rows.music!.start_with).toBe('video');

  // The cutscene ends; its music carries on, controllable as usual.
  await gm.getByRole('button', { name: 'Parar cutscene' }).click();
  await expect(ana.getByRole('dialog', { name: /Cutscene/ })).toHaveCount(0);
  await expect(music.getByText('Tocando')).toBeVisible();
  await gm.waitForTimeout(800);
  expect((await debug(ana)).actual).not.toBeNull();
  await music.getByRole('button', { name: 'Pausar' }).click();
  await expect(music.getByText('Pausado')).toBeVisible();
});
