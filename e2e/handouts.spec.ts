import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import { E2E_USERS } from './global-setup';

const openContexts: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((c) => c.close()));
});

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

// A 2×2 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
);

test.beforeEach(async () => {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  await fetch(`${url}/rest/v1/handouts?id=not.is.null`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
});

test('a handout pops up for players, blocks the app, and closes after 3 s', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm.getByRole('link', { name: 'Handouts' }).click();

  // A draft never reaches the players.
  await gm.getByLabel('Título').fill('Rascunho secreto');
  await gm.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(gm.getByRole('status')).toContainText('guardado');

  // The real one, with an image.
  await gm.locator('input[type=file]').setInputFiles({
    name: 'carta.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await gm.getByLabel('Título').fill('Carta anônima');
  await gm.getByLabel('Descrição').fill('Encontrada no armário da escola.');
  await gm.getByRole('button', { name: 'Enviar agora' }).click();

  const dialog = ana.getByRole('dialog', { name: 'Handout: Carta anônima' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Encontrada no armário da escola.');
  await expect(dialog.locator('img')).toBeVisible();

  // Blocks the app: the sidebar can't be used, and an early click does nothing.
  await ana.getByRole('link', { name: 'Minha ficha' }).click({ force: true });
  await expect(ana).not.toHaveURL(/\/ficha/);
  await dialog.click();
  await expect(dialog).toBeVisible();

  // After 3 s it can be closed.
  await expect(dialog).toContainText('Clique para fechar', { timeout: 5000 });
  await dialog.click();
  await expect(dialog).toBeHidden();
  await expect(ana.getByRole('dialog', { name: /Rascunho/ })).toHaveCount(0);

  // Sending it again shows it again.
  const row = gm.getByRole('listitem', { name: 'Carta anônima' });
  await row.getByRole('button', { name: 'Reenviar' }).click();
  await row.getByRole('button', { name: 'Enviar para todos' }).click();
  await expect(dialog).toBeVisible();
});

test('a handout can go to chosen players only', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  const bia = await login(browser, E2E_USERS.player2);
  await gm.getByRole('link', { name: 'Handouts' }).click();
  await gm.getByLabel('Título').fill('Bilhete para a Ana');
  await gm.getByRole('radio', { name: 'Escolher jogadores' }).click();
  // Nobody chosen yet: can't send.
  await expect(gm.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  await gm.getByRole('checkbox', { name: 'e2e-ana' }).check();
  await gm.getByRole('button', { name: 'Enviar agora' }).click();
  await expect(gm.getByRole('status')).toContainText('enviado para e2e-ana');

  await expect(ana.getByRole('dialog', { name: 'Handout: Bilhete para a Ana' })).toBeVisible();
  // Give Bia's screen time to (not) receive it.
  await bia.waitForTimeout(2000);
  await expect(bia.getByRole('dialog')).toHaveCount(0);

  // Resent to everyone: now Bia gets it too.
  const row = gm.getByRole('listitem', { name: 'Bilhete para a Ana' });
  await expect(row).toContainText('para e2e-ana');
  await row.getByRole('button', { name: 'Reenviar' }).click();
  await row.getByRole('radio', { name: 'Todos' }).click();
  await row.getByRole('button', { name: 'Enviar para todos' }).click();
  await expect(bia.getByRole('dialog', { name: 'Handout: Bilhete para a Ana' })).toBeVisible();
});

test('a "ser" handout shows its image above the text; items are the default', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm.getByRole('link', { name: 'Handouts' }).click();
  await expect(gm.getByRole('radio', { name: /^Item/ })).toBeChecked();

  await gm.locator('input[type=file]').setInputFiles({
    name: 'retrato.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await gm.getByLabel('Título').fill('A Dama da Neblina');
  await gm.getByRole('radio', { name: /^Ser/ }).check();
  await gm.getByRole('button', { name: 'Enviar agora' }).click();

  const dialog = ana.getByRole('dialog', { name: 'Handout: A Dama da Neblina' });
  await expect(dialog.locator('.handout-ser')).toBeVisible();
  const image = await dialog.locator('img').boundingBox();
  const title = await dialog.getByRole('heading', { name: 'A Dama da Neblina' }).boundingBox();
  expect(image!.y + image!.height).toBeLessThanOrEqual(title!.y);

  // The kind is saved with the handout; resending doesn't ask for it again.
  const row = gm.getByRole('listitem', { name: 'A Dama da Neblina' });
  await expect(row).toContainText('Ser ·');
  await row.getByRole('button', { name: 'Reenviar' }).click();
  await expect(row.getByRole('button', { name: 'Enviar para todos' })).toBeVisible();
  await expect(row.getByRole('radio', { name: /^Item|^Ser/ })).toHaveCount(0);
});

test('a static handout is just the image, centred: no text reaches the players', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm.getByRole('link', { name: 'Handouts' }).click();

  // The kind comes first; a static one hides the description and needs an image.
  await gm.getByRole('radio', { name: /^Estático/ }).check();
  await expect(gm.getByLabel('Descrição')).toHaveCount(0);
  await gm.getByLabel('Nome').fill('Mapa do porto');
  await expect(gm.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  await gm.locator('input[type=file]').setInputFiles({
    name: 'mapa.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await gm.getByRole('button', { name: 'Enviar agora' }).click();

  const dialog = ana.getByRole('dialog', { name: 'Handout: Mapa do porto' });
  await expect(dialog.locator('.handout-estatico img')).toBeVisible();
  await expect(dialog.getByRole('heading')).toHaveCount(0);
  await expect(gm.getByRole('listitem', { name: 'Mapa do porto' })).toContainText('Estático ·');
});
