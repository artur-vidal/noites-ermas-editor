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

const TAB = { music: /^Música/, ambience: /^Ambiente/, sfx: /^Efeitos/, video: /^Cutscenes/ };
const WHAT = { music: 'músicas', ambience: 'ambientes', sfx: 'efeitos', video: 'cutscenes' };
type Kind = keyof typeof TAB;

async function tab(gm: Page, kind: Kind) {
  await gm.getByRole('tab', { name: TAB[kind] }).click();
}

async function upload(gm: Page, kind: Kind, name: string, mimeType: string, buffer: Buffer) {
  await tab(gm, kind);
  const strip = gm.getByRole('form', { name: `Enviar ${WHAT[kind]}` });
  await strip.getByLabel(/^Arquivos de/).setInputFiles({ name, mimeType, buffer });
  await strip.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(strip.getByText(/Enviado:/)).toBeVisible({ timeout: 30_000 });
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

test('music starts in sync on every client after all of them loaded it', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);

  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'tema-de-teste.wav', 'audio/wav', toneWav(20));

  const music = gm.getByRole('region', { name: 'Canal: Música' });
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await library.getByRole('button', { name: 'Tocar tema de teste' }).click();
  // Everyone loads; nothing starts until the GM presses "Começar".
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  await expect(music.getByRole('button', { name: 'Começar' })).toBeEnabled({ timeout: 20_000 });
  await gm.waitForTimeout(800);
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  await music.getByRole('button', { name: 'Começar' }).click();
  await expect(music.getByText('Tocando')).toBeVisible();
  await expect(ana.getByRole('button', { name: /tema de teste/ })).toBeVisible();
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

test('"Começar" waits for a slow client; "Cancelar" cancels the loading', async ({ browser }) => {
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
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  const start = music.getByRole('button', { name: 'Começar' });
  await library.getByRole('button', { name: 'Tocar lento' }).click();
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  await expect(music.getByRole('list', { name: 'Quem já carregou' })).toContainText('…');
  // Still waiting for Ana after 2 s: "Começar" stays off.
  await gm.waitForTimeout(2000);
  await expect(start).toBeDisabled();
  // Then she finishes and the GM can start.
  await expect(start).toBeEnabled({ timeout: 20_000 });
  await start.click();
  await expect(music.getByText('Tocando')).toBeVisible();

  // "Cancelar" while loading (nothing on before) cancels it for everyone.
  await music.getByRole('button', { name: 'Parar' }).click();
  await library.getByRole('button', { name: 'Tocar lento' }).click();
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  await music.getByRole('button', { name: 'Cancelar' }).click();
  await expect(music.getByText('Parado')).toBeVisible();
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('idle');
});

test('loading another music while one plays: nothing shows on players; "Cancelar" keeps the one playing', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'atual.wav', 'audio/wav', toneWav(30, 300));
  await upload(gm, 'music', 'seguinte.wav', 'audio/wav', toneWav(10, 500));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await gm.evaluate(() =>
    (window as unknown as { __media: { clearQueue(): Promise<void> } }).__media.clearQueue(),
  );
  await library.getByRole('button', { name: 'Tocar atual' }).click();
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
  await expect(music.getByText('Tocando')).toBeVisible();
  type Row = { asset_id: string; status: string; token: string; started_at: number };
  const anaRow = async () => (await rowsOf(ana)).music as unknown as Row;
  await expect.poll(async () => (await anaRow()).status).toBe('playing');
  const before = await anaRow();

  // Ana is slow to get the next one: it stays loading for a while.
  await ana.route('**/storage/v1/object/sign/media/**', async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue();
  });
  await library.getByRole('button', { name: 'Tocar seguinte' }).click();
  await expect(music.getByText('Carregando em todos…')).toBeVisible();
  await expect.poll(async () => (await anaRow()).status).toBe('preparing');
  // Ana's dock still shows what she hears, and nothing about a loading.
  const dock = ana.locator('.media-dock');
  await expect(dock).toContainText('atual');
  await expect(dock).not.toContainText('carregando');
  expect((await debug(ana)).actual).not.toBeNull(); // still sounding

  await music.getByRole('button', { name: 'Cancelar' }).click();
  await expect(music.getByText('Tocando')).toBeVisible();
  await expect(music).toContainText('atual');
  await expect.poll(async () => (await anaRow()).status).toBe('playing');
  // The same item on the same timeline: nobody hears a cut.
  expect(await anaRow()).toMatchObject({
    asset_id: before.asset_id,
    token: before.token,
    started_at: before.started_at,
  });
  await gm.evaluate(() =>
    (window as unknown as { __media: { stop(c: string): Promise<void> } }).__media.stop('music'),
  );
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
  const board = gm.getByRole('region', { name: 'Efeitos sonoros' });
  await board.getByRole('button', { name: 'Tocar porta', exact: true }).click();
  await expect
    .poll(() => ana.evaluate(() => (window as unknown as { __sfxCount: number }).__sfxCount))
    .toBe(1);
  // The eye: only the GM hears it.
  await board.getByRole('button', { name: 'Tocar porta', exact: true }).hover();
  await board.getByRole('button', { name: 'Ouvir porta só para você' }).click();
  await gm.waitForTimeout(800);
  expect(await ana.evaluate(() => (window as unknown as { __sfxCount: number }).__sfxCount)).toBe(
    1,
  );

  // "Parar efeitos" silences a long effect for everyone; the dock shows it while it sounds.
  await upload(gm, 'sfx', 'trovao.wav', 'audio/wav', toneWav(6, 120));
  await ana.getByRole('button', { name: /Som da sessão/ }).click();
  const sfxLabel = ana.locator('.media-dock-label', { hasText: 'Efeitos' });
  const sfxPlaying = () =>
    ana.evaluate(
      () =>
        (
          window as unknown as { __media: { getSnapshot(): { sfxPlaying: number } } }
        ).__media.getSnapshot().sfxPlaying,
    );
  await board.getByRole('button', { name: 'Tocar trovao', exact: true }).click();
  await expect.poll(sfxPlaying).toBe(1);
  await expect(sfxLabel.getByRole('img', { name: 'tocando' })).toBeVisible();
  await gm.getByRole('button', { name: 'Parar efeitos' }).click();
  await expect.poll(sfxPlaying).toBe(0);
  await expect(sfxLabel.getByRole('img', { name: 'tocando' })).toHaveCount(0);
});

test('the GM moves the music: the line previews, the release jumps for everyone', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'longa.wav', 'audio/wav', toneWav(20, 330));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await library.getByRole('button', { name: 'Tocar longa' }).click();
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
  await expect(music.getByText('Tocando')).toBeVisible();
  await expect.poll(async () => (await debug(ana)).actual ?? -1).toBeGreaterThan(0);

  const seek = music.getByRole('slider', { name: 'Posição: Ondas de longa' });
  const box = (await seek.boundingBox())!;
  const y = box.y + box.height / 2;
  // Hover: the line and its time (half of 20 s).
  await gm.mouse.move(box.x + box.width / 2, y);
  await expect(seek.locator('.wave-tip')).toHaveText('0:10');
  // Pressed: nothing jumps yet for anyone.
  await gm.mouse.down();
  await gm.waitForTimeout(800);
  expect((await debug(ana)).actual!).toBeLessThan(6_000);
  // Released: everyone jumps there.
  await gm.mouse.up();
  await expect
    .poll(async () => (await debug(ana)).actual ?? 0, { timeout: 5_000 })
    .toBeGreaterThan(9_500);
  expect((await debug(ana)).actual!).toBeLessThan(13_000);

  // Keyboard: Home goes back to the start.
  await seek.focus();
  await seek.press('Home');
  await expect
    .poll(async () => (await debug(ana)).actual ?? 99_999, { timeout: 5_000 })
    .toBeLessThan(3_000);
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
    .getByRole('region', { name: 'Lista de cutscenes' })
    .getByRole('button', { name: 'Exibir cutscene' })
    .click();
  const start = gm.getByRole('region', { name: 'Canal: Cutscenes' }).getByRole('button', {
    name: 'Começar',
  });
  await expect(start).toBeEnabled({ timeout: 20_000 });
  await start.click();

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

  await gm
    .getByRole('region', { name: 'Lista de ambientes' })
    .getByRole('button', { name: 'Tocar chuva' })
    .click();
  await expect(ambience.getByText('Tocando')).toBeVisible();
  await tab(gm, 'music');
  await gm
    .getByRole('region', { name: 'Biblioteca de músicas' })
    .getByRole('button', { name: 'Tocar tema a' })
    .click();
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
  await expect(music.getByText('Tocando')).toBeVisible();
  // The playing channel's tab shows it.
  await expect(gm.getByRole('tab', { name: 'Música tocando' })).toBeVisible();
  await tab(gm, 'ambience');
  await expect(ambience.getByText('Parado')).toBeVisible();
  await expect.poll(async () => (await rowsOf(ana)).ambience?.status).toBe('idle');

  await gm
    .getByRole('region', { name: 'Lista de ambientes' })
    .getByRole('button', { name: 'Tocar chuva' })
    .click();
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('idle');
  await tab(gm, 'ambience');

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
  await tab(gm, 'music');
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

test('a cutscene stops the music (or pauses it), or starts its own music that outlives it', async ({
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
  const videos = gm.getByRole('region', { name: 'Lista de cutscenes' });

  const playMusic = async (title: string) => {
    await tab(gm, 'music');
    await gm
      .getByRole('region', { name: 'Biblioteca de músicas' })
      .getByRole('button', { name: `Tocar ${title}` })
      .click();
    await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
    await expect(music.getByText('Tocando')).toBeVisible();
  };
  const showCutscene = async () => {
    await tab(gm, 'video');
    await videos.getByRole('button', { name: 'Exibir cena' }).click();
    await video.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
    await expect(video.getByText('Tocando')).toBeVisible();
  };
  const closeCutscene = async () => {
    await gm.getByRole('button', { name: 'Parar cutscene' }).click();
    await expect(ana.getByRole('dialog', { name: /Cutscene/ })).toHaveCount(0);
  };

  // By default the cutscene stops the music.
  await playMusic('tema b');
  await showCutscene();
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('idle');
  await closeCutscene();

  // "Pausar música e ambiente": the music pauses instead, and resumes later.
  await playMusic('tema b');
  await tab(gm, 'video');
  await video.getByLabel(/Pausar música e ambiente/).check();
  await showCutscene();
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('paused');
  await closeCutscene();
  await tab(gm, 'music');
  await music.getByRole('button', { name: 'Continuar' }).click();
  await expect(music.getByText('Tocando')).toBeVisible();

  // With a music: both load, then start on the same instant.
  await tab(gm, 'video');
  await video.getByLabel(/Música junto/).selectOption({ label: 'final' });
  await showCutscene();
  await expect.poll(async () => (await rowsOf(ana)).music?.status).toBe('playing');
  const rows = await rowsOf(ana);
  expect(rows.music!.started_at).toBe(rows.video!.started_at);
  expect(rows.music!.start_with).toBe('video');

  // The cutscene ends; its music carries on, controllable as usual.
  await closeCutscene();
  await tab(gm, 'music');
  await expect(music.getByText('Tocando')).toBeVisible();
  await expect(music.locator('.np-title')).toContainText('final');
  await gm.waitForTimeout(800);
  expect((await debug(ana)).actual).not.toBeNull();
  await music.getByRole('button', { name: 'Pausar' }).click();
  await expect(music.getByText('Pausado')).toBeVisible();
});

test('the queue plays on by itself; areas repeat with "repeat this item"', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'curta-a.wav', 'audio/wav', toneWav(4, 400));
  await upload(gm, 'music', 'curta-b.wav', 'audio/wav', toneWav(4, 700));
  await upload(gm, 'music', 'curta-c.wav', 'audio/wav', toneWav(4, 900));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  const queue = gm.getByRole('region', { name: 'Fila de reprodução' });

  // Loop off, so the queue simply runs out.
  const loopButton = music.getByRole('button', { name: /^Loop:/ });
  for (let i = 0; i < 3 && (await loopButton.getAttribute('aria-label')) !== 'Loop: desligado'; i++)
    await loopButton.click();

  // Start from an empty queue (earlier runs may have left items in it).
  await gm.evaluate(() =>
    (window as unknown as { __media: { clearQueue(): Promise<void> } }).__media.clearQueue(),
  );
  await library.getByRole('button', { name: 'Pôr curta b na fila' }).click();
  await library.getByRole('button', { name: 'Pôr curta c na fila' }).click();
  await expect(queue.getByRole('listitem')).toHaveCount(2);
  // Keyboard reorder on the grip: c goes first.
  await queue.getByRole('button', { name: /^Arrastar curta c/ }).press('ArrowUp');
  await expect(queue.getByRole('listitem').first()).toContainText('curta c');

  await library.getByRole('button', { name: 'Tocar curta a' }).click();
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
  const titleOf = async () => {
    const snap = await ana.evaluate(() =>
      (
        window as unknown as {
          __media: {
            getSnapshot(): {
              rows: Record<string, { asset_id: string | null; status: string }>;
              assets: { id: string; title: string }[];
            };
          };
        }
      ).__media.getSnapshot(),
    );
    return snap.assets.find((a) => a.id === snap.rows.music?.asset_id)?.title ?? null;
  };
  // a (4 s) → c → b, each starting by itself.
  await expect.poll(titleOf, { timeout: 15_000 }).toBe('curta c');
  // The queue is a playlist: the item playing stays in it, marked.
  await expect(queue.locator('li[aria-current="true"]')).toContainText('curta c', {
    timeout: 6_000,
  });
  await expect(queue.getByRole('listitem')).toHaveCount(2);
  await expect.poll(titleOf, { timeout: 15_000 }).toBe('curta b');
  await expect
    .poll(async () => (await rowsOf(ana)).music?.status, { timeout: 15_000 })
    .toBe('idle');
  await expect(queue.getByRole('listitem')).toHaveCount(2);
  await expect(queue.locator('li[aria-current="true"]')).toHaveCount(0);

  // An area of a track, repeating: playback stays inside it.
  const id = await gm.evaluate(() => {
    const m = (
      window as unknown as {
        __media: { getSnapshot(): { assets: { id: string; title: string }[] } };
      }
    ).__media;
    return m.getSnapshot().assets.find((a) => a.title === 'curta a')!.id;
  });
  await gm.evaluate(
    ([assetId]) =>
      (
        window as unknown as { __media: { setPoints(id: string, p: unknown[]): Promise<void> } }
      ).__media.setPoints(assetId!, [
        { id: 'p1', name: 'Início', ms: 1000 },
        { id: 'p2', name: 'Fim', ms: 2000 },
      ]),
    [id],
  );
  while ((await loopButton.getAttribute('aria-label')) !== 'Loop: repetir esta música')
    await loopButton.click();
  await library.getByRole('button', { name: 'curta a', exact: true }).click();
  await library.getByRole('button', { name: 'Tocar a área Início → Fim de curta a' }).click();
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
  await expect(music.getByText('Tocando')).toBeVisible();
  await expect(music).toContainText('área Início → Fim');
  for (let i = 0; i < 4; i++) {
    await gm.waitForTimeout(700);
    const pos = (await debug(ana)).actual;
    expect(pos).not.toBeNull();
    expect(pos!).toBeGreaterThanOrEqual(990);
    expect(pos!).toBeLessThan(2010);
  }
});

test('consecutive areas play on without a jump; the queue repeats them; any item can be played now', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'degraus.wav', 'audio/wav', toneWav(24, 300));
  type Api = {
    __media: {
      getSnapshot(): {
        assets: { id: string; title: string }[];
        rows: Record<string, { status: string; from_ms: number | null }>;
      };
      stop(c: string): Promise<void>;
      clearQueue(): Promise<void>;
      setSettings(c: string, v: unknown): Promise<void>;
      setLoopMode(m: string): Promise<void>;
      setPoints(id: string, p: unknown[]): Promise<void>;
      enqueue(id: string, item: unknown): Promise<void>;
      playQueue(): Promise<void>;
    };
  };
  await gm.evaluate(async () => {
    const m = (window as unknown as Api).__media;
    const id = m.getSnapshot().assets.find((a) => a.title === 'degraus')!.id;
    await m.stop('music');
    await m.clearQueue();
    // A crossfade must not cut a consecutive area short.
    await m.setSettings('music', { fade_in_ms: 1500, fade_out_ms: 1500, transition: 'crossfade' });
    await m.setPoints(id, [
      { id: 'a', name: 'A', ms: 2000 },
      { id: 'b', name: 'B', ms: 6000 },
      { id: 'c', name: 'C', ms: 10000 },
    ]);
    await m.setLoopMode('queue');
    await m.enqueue(id, { from_ms: 2000, to_ms: 6000 });
    await m.enqueue(id, { from_ms: 6000, to_ms: 10000 });
    await m.playQueue();
  });
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });

  // Across the A → B boundary (6 s) the position only moves forward.
  const fromOf = async () => (await rowsOf(ana)).music as unknown as { from_ms: number | null };
  /** B is committed a few seconds early: until it takes over, A is what the GM sees playing. */
  const shownOf = () =>
    gm.evaluate(() => {
      const m = (
        window as unknown as {
          __media: {
            clock: { now(): number };
            getSnapshot(): {
              rows: Record<string, { from_ms: number | null; started_at: number | null }>;
              musicHeard?: { from_ms: number | null };
            };
          };
        }
      ).__media;
      const snap = m.getSnapshot();
      return {
        row: snap.rows.music!.from_ms,
        startsIn: (snap.rows.music!.started_at ?? 0) - m.clock.now(),
        heard: snap.musicHeard?.from_ms ?? null,
      };
    });
  let last = -1;
  const t0 = Date.now();
  let crossed = false;
  let sawEarly = false;
  while (Date.now() - t0 < 9_000 && !crossed) {
    const pos = (await debug(ana)).actual;
    if (pos !== null && last >= 0) expect(pos).toBeGreaterThanOrEqual(last - 50);
    if (pos !== null) last = pos;
    const shown = await shownOf();
    if (shown.row === 6000 && shown.startsIn > 150) {
      sawEarly = true;
      expect(shown.heard).toBe(2000);
      await expect(music).toContainText('área A → B');
    }
    // Only B (6–10 s) reaches past 6.5 s: the position went from A into B without a jump.
    crossed = last > 6500;
    await ana.waitForTimeout(200);
  }
  expect(crossed).toBe(true);
  expect(sawEarly).toBe(true);
  await expect(music).toContainText('área B → C');
  // Repeating the queue: back to A after B.
  await expect.poll(async () => (await fromOf()).from_ms, { timeout: 10_000 }).toBe(2000);

  // "Tocar agora" on the queued B: it starts at once (everyone has the track).
  const queue = gm.getByRole('region', { name: 'Fila de reprodução' });
  await queue.getByRole('button', { name: 'Tocar agora: degraus, área B → C' }).click();
  await expect.poll(async () => (await fromOf()).from_ms, { timeout: 3_000 }).toBe(6000);
  expect((await rowsOf(ana)).music?.status).toBe('playing');
  // Nothing left the queue; the item playing is the one marked.
  await expect(queue.getByRole('listitem')).toHaveCount(2);
  await expect(queue.locator('li[aria-current="true"]')).toContainText('área B → C');
});

/** Counts the audio buffer sources sounding on a page (installed before the app loads). */
async function countSources(page: Page) {
  await page.addInitScript(() => {
    type Rec = { node: AudioBufferSourceNode; at: number; stopAt: number; ended: boolean };
    const recs: Rec[] = [];
    (window as unknown as { __sources: Rec[] }).__sources = recs;
    const P = AudioBufferSourceNode.prototype;
    const start = P.start;
    const stop = P.stop;
    P.start = function (this: AudioBufferSourceNode, when = 0, ...rest: number[]) {
      const rec = { node: this, at: when, stopAt: Infinity, ended: false };
      recs.push(rec);
      this.addEventListener('ended', () => (rec.ended = true));
      return start.call(this, when, ...rest);
    } as typeof P.start;
    P.stop = function (this: AudioBufferSourceNode, when = 0) {
      const rec = recs.find((r) => r.node === this);
      if (rec) rec.stopAt = Math.max(when, this.context.currentTime);
      return stop.call(this, when);
    } as typeof P.stop;
  });
}
const soundingSources = (page: Page) =>
  page.evaluate(() => {
    type Rec = { node: AudioBufferSourceNode; at: number; stopAt: number; ended: boolean };
    const recs = (window as unknown as { __sources: Rec[] }).__sources;
    return recs.filter((r) => {
      const now = r.node.context.currentTime;
      // Playing now and not about to be cut by a quick swap.
      return !r.ended && r.at <= now && r.stopAt > now + 0.2;
    }).length;
  });

for (const next of [
  { kind: 'the next area', from: 6000, to: 9000 },
  { kind: 'a later area (crossfaded)', from: 9000, to: 12000 },
])
  test(`"repeat this item" while ${next.kind} waits to begin repeats the one heard, without a jump`, async ({
    browser,
  }) => {
    const gm = await login(browser, E2E_USERS.gm);
    const ana = await login(browser, E2E_USERS.player);
    await countSources(ana);
    await ana.reload();
    await joinSession(gm);
    await joinSession(ana);
    await gm.getByRole('link', { name: 'Mídia' }).click();
    await upload(gm, 'music', 'patamar.wav', 'audio/wav', toneWav(20, 350));
    type Row = {
      from_ms: number | null;
      token: string | null;
      started_at: number | null;
      loop: boolean;
    };
    type Api = {
      __media: {
        clock: { now(): number };
        getSnapshot(): { assets: { id: string; title: string }[]; rows: Record<string, Row> };
        stop(c: string): Promise<void>;
        clearQueue(): Promise<void>;
        setSettings(c: string, v: unknown): Promise<void>;
        setLoopMode(m: string): Promise<void>;
        setPoints(id: string, p: unknown[]): Promise<void>;
        enqueue(id: string, item: unknown): Promise<void>;
        playQueue(): Promise<void>;
      };
    };
    await gm.evaluate(async (next) => {
      const m = (window as unknown as Api).__media;
      const id = m.getSnapshot().assets.find((a) => a.title === 'patamar')!.id;
      await m.stop('music');
      await m.clearQueue();
      // A crossfade: bringing back the area heard must swap, never overlap the same sound.
      await m.setSettings('music', { fade_in_ms: 0, fade_out_ms: 1500, transition: 'crossfade' });
      await m.setPoints(id, [
        { id: 'a', name: 'A', ms: 2000 },
        { id: 'b', name: 'B', ms: 6000 },
        { id: 'c', name: 'C', ms: 9000 },
        { id: 'd', name: 'D', ms: 12000 },
      ]);
      await m.setLoopMode('queue');
      await m.enqueue(id, { from_ms: 2000, to_ms: 6000 });
      await m.enqueue(id, { from_ms: next.from, to_ms: next.to });
      await m.playQueue();
    }, next);
    const music = gm.getByRole('region', { name: 'Canal: Música' });
    await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });

    const pending = () =>
      gm.evaluate(() => {
        const m = (window as unknown as Api).__media;
        const row = m.getSnapshot().rows.music!;
        return { row, startsIn: (row.started_at ?? 0) - m.clock.now() };
      });
    // B gets committed ahead of its start; well before it begins, ask to repeat "this item".
    await expect
      .poll(
        async () => {
          const p = await pending();
          return p.row.from_ms === next.from && p.startsIn > 1300;
        },
        { timeout: 15_000, intervals: [100] },
      )
      .toBe(true);
    await gm.evaluate(() => (window as unknown as Api).__media.setLoopMode('one'));
    // A, the area heard, is the item again, and it repeats; B was called off.
    await expect
      .poll(async () => (await rowsOf(ana)).music as unknown as Row)
      .toMatchObject({
        from_ms: 2000,
        loop: true,
      });
    await expect(music).toContainText('área A → B');

    // What the player hears moves with the clock, wraps from A's end (6 s) back to its start
    // (2 s), never reaches B, and only one voice sounds.
    let last: { pos: number; at: number } | null = null;
    let wrapped = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 7_000) {
      const pos = (await debug(ana)).actual;
      const at = Date.now();
      if (pos !== null) {
        expect(pos).toBeLessThan(6050);
        if (last && pos < last.pos - 50) {
          // The wrap: from near A's end to near its start.
          expect(last.pos).toBeGreaterThan(5000);
          expect(pos).toBeLessThan(3200);
          wrapped = true;
        } else if (last) {
          expect(pos - last.pos).toBeLessThan(at - last.at + 300);
        }
        last = { pos, at };
      }
      expect(await soundingSources(ana)).toBeLessThanOrEqual(1);
      await ana.waitForTimeout(150);
    }
    expect(wrapped).toBe(true);
    expect(((await rowsOf(ana)).music as unknown as Row).from_ms).toBe(2000);

    // Turning the loop off again lets the queue go on from A to B.
    await gm.evaluate(() => (window as unknown as Api).__media.setLoopMode('queue'));
    await expect
      .poll(async () => ((await rowsOf(ana)).music as unknown as Row).from_ms, { timeout: 8_000 })
      .toBe(next.from);
  });

test('points editor: the view can leave the needle while previewing; the ruler moves the needle', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'longa.wav', 'audio/wav', toneWav(40, 500));
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await library.getByRole('button', { name: 'longa', exact: true }).click();
  await library.getByRole('link', { name: /^(Marcar|Editar) pontos$/ }).click();
  const wave = gm.getByRole('slider', { name: 'Onda de longa' });
  await expect(wave).toBeVisible({ timeout: 20_000 });
  const viewBox = gm.locator('.pe-mini-view');
  const viewLeft = () => viewBox.evaluate((el) => (el as HTMLElement).style.left);

  // Zoom in, listen from the start, then drag the view far ahead of the needle.
  await gm.getByRole('button', { name: 'Mais zoom' }).click();
  await gm.getByRole('button', { name: 'Mais zoom' }).click();
  await gm.getByRole('button', { name: 'Ouvir (só você)' }).click();
  const box = (await wave.boundingBox())!;
  const y = box.y + box.height * 0.7;
  await gm.mouse.move(box.x + box.width * 0.9, y);
  await gm.mouse.down();
  await gm.mouse.move(box.x + box.width * 0.1, y, { steps: 8 });
  await gm.mouse.up();
  const away = await viewLeft();
  expect(parseFloat(away)).toBeGreaterThan(10);
  // The preview keeps playing and the view stays where the GM left it.
  await gm.waitForTimeout(1500);
  expect(await viewLeft()).toBe(away);
  await expect(gm.getByText('ouvindo só você')).toHaveCount(0);
  await gm.getByRole('button', { name: 'Parar de ouvir' }).click();

  // Dragging along the ruler moves the needle, not the view.
  const before = await viewLeft();
  const ruler = gm.locator('.pe-ruler');
  const r = (await ruler.boundingBox())!;
  await gm.mouse.move(r.x + r.width * 0.2, r.y + r.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(r.x + r.width * 0.6, r.y + r.height / 2, { steps: 6 });
  await gm.mouse.up();
  expect(await viewLeft()).toBe(before);
  const view = await viewBox.evaluate((el) => ({
    left: parseFloat((el as HTMLElement).style.left),
    width: parseFloat((el as HTMLElement).style.width),
  }));
  const expected = ((view.left + view.width * 0.6) / 100) * 40_000;
  const now = Number(await wave.getAttribute('aria-valuenow'));
  expect(Math.abs(now - expected)).toBeLessThan(400);

  // Start clean, then one point: the track splits into "Início → P" and "P → Fim".
  const areas = gm.getByRole('region', { name: 'Áreas' });
  const pointsList = gm.getByRole('region', { name: 'Pontos' });
  const deleteAllPoints = async () => {
    const dels = pointsList.getByRole('button', { name: /^Apagar o ponto/ });
    for (let n = await dels.count(); n > 0; n--) {
      await dels.first().click();
      await expect(dels).toHaveCount(n - 1);
    }
  };
  await deleteAllPoints();
  await expect(areas).toContainText('Marque um ponto');
  await gm.getByRole('button', { name: 'Marcar ponto' }).click();
  await expect(areas.locator('.pe-area-name')).toHaveText(['Início → Ponto 1', 'Ponto 1 → Fim']);
  // A second point after it: three areas.
  await gm.getByRole('button', { name: 'Ouvir (só você)' }).click();
  await gm.waitForTimeout(800);
  await gm.getByRole('button', { name: 'Parar de ouvir' }).click();
  await gm.getByRole('button', { name: 'Marcar ponto' }).click();
  await expect(areas.locator('.pe-area-name')).toHaveText([
    'Início → Ponto 1',
    'Ponto 1 → Ponto 2',
    'Ponto 2 → Fim',
  ]);
  // All points gone: the areas go too.
  await deleteAllPoints();
  await expect(areas.locator('.pe-area-name')).toHaveCount(0);

  // The track's "Início" (to skip a silence): whatever plays from the start begins there.
  const startTime = pointsList.getByRole('textbox', { name: 'Tempo do Início' });
  await startTime.fill('0:00.500');
  await startTime.press('Enter');
  await expect(pointsList.getByRole('textbox', { name: 'Tempo do Início' })).toHaveValue(
    /0:00[.,]500/,
  );
  await gm.getByRole('button', { name: 'Marcar ponto' }).click();
  await expect(areas.locator('.pe-area-name').first()).toHaveText('Início → Ponto 1');
  type Api = {
    __media: {
      prepareMusic(
        id: string,
        item?: { from_ms: number | null; to_ms: number | null },
      ): Promise<void>;
      stop(c: string): Promise<void>;
      getSnapshot(): {
        assets: { id: string; title: string; points: { ms: number }[] }[];
        rows: Record<string, { status: string; from_ms: number | null; offset_ms: number }>;
      };
    };
  };
  const musicRow = () =>
    gm.evaluate(() => (window as unknown as Api).__media.getSnapshot().rows.music!);
  /** Plays for everyone (as the library or the queue do): the editor's buttons only preview. */
  const playForAll = (item?: 'area') =>
    gm.evaluate(async (kind) => {
      const m = (window as unknown as Api).__media;
      const a = m.getSnapshot().assets.find((x) => x.title === 'longa')!;
      await m.prepareMusic(
        a.id,
        kind === 'area' ? { from_ms: null, to_ms: a.points[0]!.ms } : undefined,
      );
    }, item);

  // The editor's "Ouvir daqui" / "Ouvir área" preview for the GM alone: the session is untouched.
  await pointsList.getByRole('button', { name: 'Ouvir longa do Início (só você)' }).click();
  await expect(gm.getByRole('button', { name: 'Parar de ouvir' })).toBeVisible();
  await areas.getByRole('button', { name: 'Ouvir a área Início → Ponto 1 (só você)' }).click();
  await expect(gm.getByRole('button', { name: 'Parar de ouvir' })).toBeVisible();
  expect((await musicRow()).status).toBe('idle');
  // The area preview stops by itself at the area's end, the needle on Ponto 1.
  await expect(gm.getByRole('button', { name: 'Ouvir (só você)' })).toBeVisible({
    timeout: 30_000,
  });
  const p1 = await gm.evaluate(
    () =>
      (window as unknown as Api).__media.getSnapshot().assets.find((x) => x.title === 'longa')!
        .points[0]!.ms,
  );
  expect(Math.abs(Number(await wave.getAttribute('aria-valuenow')) - p1)).toBeLessThan(5);

  await playForAll();
  await expect.poll(musicRow).toMatchObject({ from_ms: 500, offset_ms: 500 });
  // An area from "Início" too.
  await playForAll('area');
  await expect.poll(async () => (await musicRow()).from_ms).toBe(500);

  // The track's "Fim": whatever plays "to the end" stops there.
  const endTime = () => pointsList.getByRole('textbox', { name: 'Tempo do Fim' });
  await endTime().fill('0:30.000');
  await endTime().press('Enter');
  await expect(endTime()).toHaveValue(/0:30[.,]000/);
  await playForAll();
  await expect.poll(musicRow).toMatchObject({ from_ms: 500, to_ms: 30_000 });
  await gm.evaluate(() =>
    (window as unknown as { __media: { stop(c: string): Promise<void> } }).__media.stop('music'),
  );

  // Points only between the Início and the Fim: with the needle after the Fim, no marking.
  await gm.getByRole('button', { name: 'Ver a música inteira' }).click();
  const rb = (await gm.locator('.pe-ruler').boundingBox())!;
  await gm.mouse.click(rb.x + rb.width * 0.9, rb.y + rb.height / 2);
  await expect(gm.getByRole('button', { name: 'Marcar ponto' })).toBeDisabled();

  // The Início moved past a point: the track can't play, and a warning says what to do.
  await startTime.fill('0:29.000');
  await startTime.press('Enter');
  const warning = gm.getByRole('alert').filter({ hasText: 'fora do trecho entre Início e Fim' });
  await expect(warning).toContainText('Ponto 1');
  await expect(
    pointsList.getByRole('button', { name: 'Pôr longa na fila (música inteira)' }),
  ).toBeDisabled();
  const blocked = await gm.evaluate(async () => {
    const m = (
      window as unknown as {
        __media: {
          prepareMusic(id: string): Promise<void>;
          getSnapshot(): {
            assets: { id: string; title: string }[];
            rows: Record<string, { status: string }>;
          };
        };
      }
    ).__media;
    const id = m.getSnapshot().assets.find((a) => a.title === 'longa')!.id;
    await m.prepareMusic(id);
    return m.getSnapshot().rows.music!.status;
  });
  expect(blocked).toBe('idle'); // refused, not even by other means
  // Deleting the point clears it.
  await deleteAllPoints();
  await expect(warning).toHaveCount(0);
  await expect(
    pointsList.getByRole('button', { name: 'Pôr longa na fila (música inteira)' }),
  ).toBeEnabled();

  await startTime.fill('0:00.000');
  await startTime.press('Enter');
  await endTime().fill('0:40.000');
  await endTime().press('Enter');
});

test('uploads go by the extension when the system names the type oddly', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  // Windows may call .ogg "application/ogg": the bucket only takes audio/ogg.
  await upload(gm, 'music', 'estranho.ogg', 'application/ogg', toneWav(1, 600));
  await expect(
    gm.getByRole('region', { name: 'Biblioteca de músicas' }).getByText('estranho'),
  ).toBeVisible();
  // A format the app doesn't take says so before uploading anything.
  const strip = gm.getByRole('form', { name: 'Enviar músicas' });
  await strip
    .getByLabel(/^Arquivos de/)
    .setInputFiles({ name: 'faixa.flac', mimeType: 'audio/flac', buffer: Buffer.from('x') });
  await strip.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(strip).toContainText('formato não suportado');
});

test('the output stays awake in the session; "Sair" leaves it; a suspended audio comes back in time', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await joinSession(gm);
  await joinSession(ana);
  type Api = {
    __media: {
      engine: { keepingAwake: boolean; ctx: AudioContext | null };
      getSnapshot(): { joined: boolean; clients: { username: string; joined: boolean }[] };
    };
  };
  const audioOf = (p: Page) =>
    p.evaluate(() => {
      const m = (window as unknown as Api).__media;
      return { awake: m.engine.keepingAwake, state: m.engine.ctx?.state ?? null };
    });
  await expect.poll(() => audioOf(ana)).toEqual({ awake: true, state: 'running' });

  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'vigilia.wav', 'audio/wav', toneWav(40, 350));
  const music = gm.getByRole('region', { name: 'Canal: Música' });
  await gm.evaluate(() =>
    (window as unknown as { __media: { clearQueue(): Promise<void> } }).__media.clearQueue(),
  );
  await gm
    .getByRole('region', { name: 'Biblioteca de músicas' })
    .getByRole('button', { name: 'Tocar vigilia' })
    .click();
  await music.getByRole('button', { name: 'Começar' }).click({ timeout: 20_000 });
  await expect.poll(async () => (await debug(ana)).actual).not.toBeNull();

  // The audio is suspended for 1.5 s and a resume is refused meanwhile (a dozing phone); then
  // the page is shown again: the audio comes back and is re-scheduled at once (not left late
  // for the slow drift correction to catch up).
  await ana.evaluate(() => {
    const ctx = (window as unknown as Api).__media.engine.ctx!;
    const resume = ctx.resume.bind(ctx);
    ctx.resume = () => Promise.resolve();
    void ctx.suspend();
    setTimeout(() => {
      ctx.resume = resume;
      document.dispatchEvent(new Event('visibilitychange'));
    }, 1500);
  });
  await ana.waitForTimeout(1200);
  expect((await audioOf(ana)).state).toBe('suspended');
  await expect.poll(async () => (await audioOf(ana)).state, { timeout: 2_000 }).toBe('running');
  await expect
    .poll(
      async () => {
        const d = await debug(ana);
        return d.actual === null || d.expected === null
          ? Infinity
          : Math.abs(d.actual - d.expected);
      },
      { timeout: 900, intervals: [100] },
    )
    .toBeLessThan(120);
  expect((await debug(ana)).sync?.resyncs ?? 0).toBe(0); // re-scheduled, not jumped

  // "Sair": the sound stops here, the audio is suspended, and Ana no longer counts as joined.
  await ana.locator('.media-dock-toggle').click();
  await ana.getByRole('button', { name: 'Sair da sessão de som' }).click();
  await expect(ana.getByRole('button', { name: 'Entrar na sessão' })).toBeVisible();
  await expect.poll(() => audioOf(ana)).toEqual({ awake: false, state: 'suspended' });
  expect((await debug(ana)).actual).toBeNull();
  await expect
    .poll(() =>
      gm.evaluate(
        () =>
          (window as unknown as Api).__media
            .getSnapshot()
            .clients.find((c) => c.username === 'e2e-ana')?.joined ?? false,
      ),
    )
    .toBe(false);

  // Joining again picks up where everyone is.
  await joinSession(ana);
  await expect.poll(() => audioOf(ana)).toEqual({ awake: true, state: 'running' });
  await expect.poll(async () => (await debug(ana)).actual).not.toBeNull();
  await gm.evaluate(() =>
    (window as unknown as { __media: { stop(c: string): Promise<void> } }).__media.stop('music'),
  );
});

test('points editor: the Fim shows at the end of the wave, like the Início at its start', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'bordas.wav', 'audio/wav', toneWav(20, 450));
  // The length read from a file's metadata can be a little longer than its decoded audio.
  await gm.evaluate(() => {
    const m = window as unknown as {
      __media: { assets: Map<string, { title: string; duration_ms: number | null }> };
    };
    for (const a of m.__media.assets.values()) if (a.title === 'bordas') a.duration_ms = 20_250;
  });
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await library.getByRole('button', { name: 'bordas', exact: true }).click();
  await library.getByRole('link', { name: /^(Marcar|Editar) pontos$/ }).click();
  const wave = gm.getByRole('slider', { name: 'Onda de bordas' });
  await expect(wave).toBeVisible({ timeout: 20_000 });
  const w = (await wave.boundingBox())!;
  for (const [mark, name] of [
    ['.pe-pt.is-start', 'Início'],
    ['.pe-pt.is-end', 'Fim'],
  ] as const) {
    const line = (await gm.locator(mark).boundingBox())!;
    const flag = (await gm.locator(`${mark} .pe-flag`).boundingBox())!;
    await expect(gm.locator(`${mark} .pe-flag`)).toHaveText(name);
    // Line and flag fully inside the wave (not cut by its edges).
    expect(line.x).toBeGreaterThanOrEqual(w.x);
    expect(line.x + line.width).toBeLessThanOrEqual(w.x + w.width);
    expect(flag.x).toBeGreaterThanOrEqual(w.x);
    expect(flag.x + flag.width).toBeLessThanOrEqual(w.x + w.width);
  }
  await expect(
    gm.getByRole('region', { name: 'Pontos' }).getByRole('textbox', { name: 'Tempo do Fim' }),
  ).toHaveValue(/0:20[.,]000/);
});

test('points editor: dragging a mark to the very end (or out of view) keeps it and saves it', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  // 20.000 68 s: a length that isn't a whole ms, like real files.
  await upload(gm, 'music', 'quebrada.wav', 'audio/wav', toneWav(20.000725, 450));
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await library.getByRole('button', { name: 'quebrada', exact: true }).click();
  await library.getByRole('link', { name: /^(Marcar|Editar) pontos$/ }).click();
  const wave = gm.getByRole('slider', { name: 'Onda de quebrada' });
  await expect(wave).toBeVisible({ timeout: 20_000 });
  const endFlag = gm.locator('.pe-pt.is-end .pe-flag');
  const endMs = () =>
    gm.evaluate(
      () =>
        (
          window as unknown as {
            __media: { getSnapshot(): { assets: { title: string; end_ms: number | null }[] } };
          }
        ).__media
          .getSnapshot()
          .assets.find((a) => a.title === 'quebrada')!.end_ms,
    );
  const dragTo = async (handle: typeof endFlag, x: number) => {
    const f = (await handle.boundingBox())!;
    await gm.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
    await gm.mouse.down();
    await gm.mouse.move(x, f.y + f.height / 2, { steps: 8 });
    await gm.mouse.up();
  };
  for (const zoom of ['1', '8']) {
    await gm.getByRole('slider', { name: 'Zoom' }).fill(zoom);
    await expect(gm.locator('.pe-zoom-val')).toHaveText(`×${zoom}`);
    // Look at the end of the track.
    await gm.locator('.pe-mini').scrollIntoViewIfNeeded();
    const mini = (await gm.locator('.pe-mini').boundingBox())!;
    await gm.mouse.click(mini.x + mini.width - 2, mini.y + mini.height / 2);
    await expect(endFlag).toBeVisible();
    const w = (await wave.boundingBox())!;
    await dragTo(endFlag, w.x + w.width * 0.7);
    await expect.poll(endMs).not.toBeNull();
    // Back to the end, and past the wave's edge: it stays there, as the track's end.
    await dragTo(endFlag, w.x + w.width + 80);
    await expect.poll(endMs).toBeNull();
    await expect(endFlag).toBeVisible();
  }

  // A point dragged out of the visible part (zoomed in) is still saved where it was dropped.
  const w = (await wave.boundingBox())!;
  await gm.mouse.click(w.x + w.width * 0.5, w.y + w.height * 0.6);
  await gm.getByRole('button', { name: 'Marcar ponto' }).click();
  const point = gm.locator('.pe-pt:not(.is-start):not(.is-end) .pe-flag').first();
  const before = Number(await wave.getAttribute('aria-valuenow'));
  await dragTo(point, w.x - 120);
  const pointMs = () =>
    gm.evaluate(
      () =>
        (
          window as unknown as {
            __media: { getSnapshot(): { assets: { title: string; points: { ms: number }[] }[] } };
          }
        ).__media
          .getSnapshot()
          .assets.find((a) => a.title === 'quebrada')!.points[0]?.ms ?? null,
    );
  await expect.poll(pointMs).toBeLessThan(before - 500);
});

test('the points editor has its own page: address, reload, back', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  await upload(gm, 'music', 'rota.wav', 'audio/wav', toneWav(8, 520));
  const library = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  await library.getByRole('button', { name: 'rota', exact: true }).click();
  await library.getByRole('link', { name: 'Marcar pontos' }).click();
  await expect(gm).toHaveURL(/\/mestre\/midia\/pontos\/[0-9a-f-]{36}$/);
  await expect(gm.getByRole('heading', { level: 1, name: 'Pontos de reprodução' })).toBeVisible();
  await expect(gm.getByRole('slider', { name: 'Onda de rota' })).toBeVisible({ timeout: 20_000 });
  // The sidebar keeps "Mídia" lit inside the editor.
  await expect(
    gm.getByRole('navigation').getByRole('link', { name: 'Mídia' }).first(),
  ).toHaveAttribute('aria-current', 'page');

  // A reload (or the address opened directly) lands on the same editor.
  await gm.reload();
  await expect(gm.getByRole('slider', { name: 'Onda de rota' })).toBeVisible({ timeout: 20_000 });
  await expect(gm.getByText('não está mais na biblioteca')).toHaveCount(0);

  // The browser's back button and "Voltar ao player" both return to the Música tab.
  await gm.goBack();
  await expect(gm).toHaveURL(/\/mestre\/midia$/);
  await expect(gm.getByRole('region', { name: 'Biblioteca de músicas' })).toBeVisible();
  await gm.goForward();
  await expect(gm.getByRole('slider', { name: 'Onda de rota' })).toBeVisible({ timeout: 20_000 });
  await gm.getByRole('button', { name: 'Voltar ao player' }).click();
  await expect(gm).toHaveURL(/\/mestre\/midia$/);
  await expect(gm.getByRole('region', { name: 'Canal: Música' })).toBeVisible();

  // An address of a track that doesn't exist says so.
  await gm.goto('/mestre/midia/pontos/00000000-0000-0000-0000-000000000000');
  await expect(gm.getByText('Esta música não está mais na biblioteca.')).toBeVisible({
    timeout: 20_000,
  });
});

test('music library: folders in a root; the grip reorders and moves (with scrolling), menu, keys, search', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  const R = String(Date.now() % 100000);
  const names = [
    'Taverna',
    'Batalha',
    'Emboscada',
    'Chuva',
    'Floresta',
    'Ruínas',
    'Porto',
    'Feira',
  ];
  const strip = gm.getByRole('form', { name: 'Enviar músicas' });
  await strip.getByLabel(/^Arquivos de/).setInputFiles(
    names.map((n, i) => ({
      name: `${n} ${R}.wav`,
      mimeType: 'audio/wav',
      buffer: toneWav(1, 300 + i * 40),
    })),
  );
  await strip.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(strip.getByText(/Enviado:/)).toBeVisible({ timeout: 30_000 });
  const lib = gm.getByRole('region', { name: 'Biblioteca de músicas' });
  type Snap = {
    folders: { id: string; name: string; sort_order: number }[];
    assets: {
      id: string;
      title: string;
      kind: string;
      folder_id: string | null;
      sort_order: number;
    }[];
  };
  const snap = () =>
    gm.evaluate(() =>
      (window as unknown as { __media: { getSnapshot(): Snap } }).__media.getSnapshot(),
    );
  const folderOf = async (title: string) => {
    const s = await snap();
    const a = s.assets.find((x) => x.title === `${title} ${R}`)!;
    return s.folders.find((f) => f.id === a.folder_id)?.name ?? 'Raiz';
  };

  // A new folder sits at the top of the root, ready to be named.
  await lib.getByRole('button', { name: 'Nova pasta' }).click();
  const nameBox = lib.getByRole('textbox', { name: /^Nome da pasta/ });
  await nameBox.fill(`Combate ${R}`);
  await nameBox.press('Enter');
  const folderButton = lib.getByRole('button', { name: `Pasta Combate ${R}`, exact: true });
  await expect(folderButton).toBeVisible();

  // Drag a track from the bottom of a long library up to the folder: the page scrolls.
  await gm.setViewportSize({ width: 1280, height: 560 });
  const gripOf = (n: string) =>
    lib.getByRole('button', { name: `Mover ${n} ${R} (arraste, ou ↑ ↓)` });
  const grip = gripOf('Feira');
  await grip.scrollIntoViewIfNeeded();
  const g = (await grip.boundingBox())!;
  await gm.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(g.x + g.width / 2, g.y - 20, { steps: 4 });
  await gm.mouse.move(g.x + g.width / 2, 8, { steps: 6 });
  // The page scrolls up by itself while the pointer sits at the window's top edge: once the
  // folder shows, go straight to it (out of the edge, so the scrolling stops).
  await expect
    .poll(async () => (await folderButton.boundingBox())?.y ?? -1, { timeout: 8_000 })
    .toBeGreaterThan(120);
  const f = (await folderButton.boundingBox())!;
  await gm.mouse.move(f.x + 40, f.y + f.height / 2);
  // Out of the edge the scrolling stops; aim again at where the folder settled.
  await gm.waitForTimeout(150);
  const f2 = (await folderButton.boundingBox())!;
  await gm.mouse.move(f2.x + 44, f2.y + f2.height / 2);
  await gm.mouse.up();
  await expect.poll(() => folderOf('Feira')).toBe(`Combate ${R}`);
  // The rest without scrolling: a window tall enough for the whole library.
  await gm.setViewportSize({ width: 1280, height: 2400 });

  // The "mover para…" menu does the same (keyboard, touch).
  await lib
    .getByRole('combobox', { name: `Mover Batalha ${R} para…` })
    .selectOption({ label: `Combate ${R}` });
  await expect.poll(() => folderOf('Batalha')).toBe(`Combate ${R}`);
  // No arrows in the music library: the grip does it all.
  await expect(lib.getByRole('button', { name: /^Subir / })).toHaveCount(0);
  const inFolder = async () => {
    const s = await snap();
    const id = s.folders.find((x) => x.name === `Combate ${R}`)!.id;
    return s.assets
      .filter((a) => a.folder_id === id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((a) => a.title.split(' ')[0]);
  };
  await expect.poll(inFolder).toEqual(['Feira', 'Batalha']);
  // Inside the folder: ↑ on the grip moves a track up among its tracks.
  await gripOf('Batalha').focus();
  await gm.keyboard.press('ArrowUp');
  await expect.poll(inFolder).toEqual(['Batalha', 'Feira']);
  /** Drags a grip and drops it on the upper or lower part of a row. */
  const dragOnto = async (handle: typeof grip, rowOf: string, part: number) => {
    // Centred, away from the window's edges (where the page would start scrolling).
    await handle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const g2 = (await handle.boundingBox())!;
    const target = lib.locator('.lib-row', { hasText: rowOf }).first();
    await gm.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2);
    await gm.mouse.down();
    await gm.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2 + 12, { steps: 3 });
    const t = (await target.boundingBox())!;
    await gm.mouse.move(t.x + 60, t.y + t.height * part, { steps: 6 });
    await gm.mouse.up();
  };
  // Dragging reorders inside a folder too: Feira dropped on Batalha's upper half goes first.
  await dragOnto(gripOf('Feira'), `Batalha ${R}`, 0.2);
  await expect.poll(inFolder).toEqual(['Feira', 'Batalha']);
  // ...and out of the folder, between two loose tracks of the root.
  const rootOrder = async () => {
    const s = await snap();
    const mine = (t: string) => t.endsWith(` ${R}`);
    return [
      ...s.folders.filter((f) => mine(f.name)).map((f) => ({ n: f.name, o: f.sort_order })),
      ...s.assets
        .filter((a) => a.kind === 'music' && !a.folder_id && mine(a.title))
        .map((a) => ({ n: a.title, o: a.sort_order })),
    ]
      .sort((a, b) => a.o - b.o)
      .map((x) => x.n.split(' ')[0]);
  };
  await dragOnto(gripOf('Batalha'), `Chuva ${R}`, 0.2);
  await expect.poll(() => folderOf('Batalha')).toBe('Raiz');
  await expect
    .poll(async () => {
      const o = await rootOrder();
      return o.indexOf('Batalha') === o.indexOf('Chuva') - 1;
    })
    .toBe(true);
  // A folder moves in the root by its grip as well.
  const before = (await rootOrder()).indexOf('Combate');
  await dragOnto(
    lib.getByRole('button', { name: `Mover a pasta Combate ${R} (arraste, ou ↑ ↓)` }),
    `Ruínas ${R}`,
    0.8,
  );
  await expect.poll(async () => (await rootOrder()).indexOf('Combate')).not.toBe(before);
  await expect
    .poll(async () => {
      const o = await rootOrder();
      return o.indexOf('Combate') === o.indexOf('Ruínas') + 1;
    })
    .toBe(true);

  // Search: matching tracks, in their folders; dragging rests meanwhile.
  const search = lib.getByRole('searchbox', { name: 'Buscar música' });
  await search.fill(`feira ${R}`);
  await expect(lib.getByRole('button', { name: `Tocar Feira ${R}` })).toBeVisible();
  await expect(lib.getByRole('button', { name: `Tocar Taverna ${R}` })).toHaveCount(0);
  await expect(folderButton).toBeVisible();
  await expect(gripOf('Feira')).toBeDisabled();
  await lib.getByRole('button', { name: 'Limpar a busca' }).click();
  await expect(lib.getByRole('button', { name: `Tocar Taverna ${R}` })).toBeVisible();

  // Deleting the folder: its tracks go back to the root.
  await lib.getByRole('button', { name: `Apagar a pasta Combate ${R}` }).click();
  await gm.getByRole('button', { name: 'Apagar pasta' }).click();
  await expect(folderButton).toHaveCount(0);
  await expect.poll(() => folderOf('Feira')).toBe('Raiz');
  await expect.poll(() => folderOf('Batalha')).toBe('Raiz');
});

test('ambience and cutscene libraries can be searched', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Mídia' }).click();
  const R = String(Date.now() % 100000);
  await upload(gm, 'ambience', `Chuva Forte ${R}.wav`, 'audio/wav', toneWav(1, 200));
  await upload(gm, 'ambience', `Vento ${R}.wav`, 'audio/wav', toneWav(1, 250));
  const list = gm.getByRole('region', { name: 'Lista de ambientes' });
  await list.getByRole('searchbox', { name: 'Buscar ambiente' }).fill(`chuva ${R}`);
  await expect(list.getByRole('button', { name: `Tocar Chuva Forte ${R}` })).toBeVisible();
  await expect(list.getByRole('button', { name: `Tocar Vento ${R}` })).toHaveCount(0);
  await list.getByRole('searchbox', { name: 'Buscar ambiente' }).fill(`nada ${R}`);
  await expect(list.getByText('Nada encontrado.')).toBeVisible();
  // Cutscenes have the same search (the sample cutscene isn't in the repo).
  if (!existsSync(CUTSCENE)) return;
  await upload(gm, 'video', `Abertura ${R}.mp4`, 'video/mp4', readFileSync(CUTSCENE));
  const videos = gm.getByRole('region', { name: 'Lista de cutscenes' });
  await videos.getByRole('searchbox', { name: 'Buscar cutscene' }).fill(`abertura ${R}`);
  await expect(videos.getByRole('button', { name: `Exibir Abertura ${R}` })).toBeVisible();
  await videos.getByRole('searchbox', { name: 'Buscar cutscene' }).fill(`zz ${R}`);
  await expect(videos.getByText('Nada encontrado.')).toBeVisible();
});
