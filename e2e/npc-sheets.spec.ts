import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import { E2E_USERS } from './global-setup';

const openContexts: BrowserContext[] = [];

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

/** NPC sheets and NPCs from earlier runs would change what the pages list. */
async function clean() {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  await fetch(`${url}/rest/v1/characters?kind=eq.npc`, { method: 'DELETE', headers });
  await fetch(`${url}/rest/v1/npcs?id=not.is.null`, { method: 'DELETE', headers });
}

test.beforeEach(clean);
test.afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((c) => c.close()));
  await clean();
});

test('the GM keeps a sheet for an NPC; players never reach it', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);

  // An NPC of the list gets a new sheet from the NPCs page.
  await gm.getByRole('link', { name: 'Personagens', exact: true }).click();
  await gm.getByLabel('Nome do novo NPC').fill('Aurélio Vargas');
  await gm.getByRole('button', { name: 'Novo NPC', exact: true }).click();
  const editor = gm.getByRole('region', { name: 'Aurélio Vargas' });
  await editor.getByLabel('Arcana', { exact: true }).selectOption({ label: 'XI · A Força' });
  await editor.getByRole('button', { name: 'Nova ficha' }).click();
  await expect(editor.getByLabel('Ficha', { exact: true })).toHaveValue(/.+/);

  // Another NPC uses the same sheet.
  await gm.getByLabel('Nome do novo NPC').fill('Capanga');
  await gm.getByRole('button', { name: 'Novo NPC', exact: true }).click();
  const capanga = gm.getByRole('region', { name: 'Capanga' });
  await Promise.all([
    gm.waitForResponse((r) => r.url().includes('/npc_sheet_links') && r.ok()),
    capanga.getByLabel('Ficha', { exact: true }).selectOption({ label: 'Aurélio Vargas' }),
  ]);
  await capanga.getByRole('link', { name: 'Abrir a ficha Aurélio Vargas' }).click();

  await expect(gm).toHaveURL(/\/mestre\/fichas-npc\/[^/]+\/ficha$/);
  const sheetUrl = gm.url();
  await expect(gm.getByLabel('Personagem', { exact: true })).toHaveValue('Aurélio Vargas');
  await expect(gm.getByLabel('NPCs da lista')).toHaveValue('Aurélio Vargas, Capanga');

  // Half a sheet: PV, no Energia, no Sorte, no social points; the Grau is set directly.
  await expect(gm.getByLabel('PV atuais')).toBeVisible();
  await expect(gm.getByLabel('Energia atual')).toHaveCount(0);
  await expect(gm.getByLabel('Cargas de Sorte')).toHaveCount(0);
  await expect(gm.getByLabel('Charme pontos')).toHaveCount(0);
  await gm.getByLabel('Charme grau').selectOption('3');
  await expect(gm.getByLabel('Charme título')).not.toBeEmpty();
  await expect(gm.getByRole('status').filter({ hasText: 'salvo' })).toBeVisible();

  // Tabs stay under the GM pages; Informações is just the biography.
  await gm.getByRole('tab', { name: 'Biografia' }).click();
  await expect(gm).toHaveURL(/\/mestre\/fichas-npc\/[^/]+\/informacoes$/);
  await expect(gm.getByRole('tab', { name: 'Progresso' })).toHaveCount(0);

  // Listed on its own page, not with the party.
  await gm.getByRole('link', { name: 'Fichas de NPC' }).click();
  await expect(gm.getByRole('link', { name: 'Abrir Aurélio Vargas' })).toBeVisible();
  await expect(gm.getByText('Aurélio Vargas, Capanga')).toBeVisible();
  await gm.getByRole('link', { name: 'Grupo', exact: true }).click();
  await expect(gm.getByRole('heading', { level: 1, name: 'Grupo' })).toBeVisible();
  await expect(gm.getByRole('article', { name: 'Aurélio Vargas' })).toHaveCount(0);

  // A player who gets the link sees nothing.
  const ana = await login(browser, E2E_USERS.player);
  await ana.goto(sheetUrl);
  await expect(ana).toHaveURL(/\/$/); // GM pages send players home
  await ana.goto(sheetUrl.replace('/mestre/fichas-npc/', '/ficha/'));
  await expect(ana.getByText('Ficha indisponível')).toBeVisible();
});
