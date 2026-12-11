import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { E2E_USERS, resetPlayerSheet } from './global-setup';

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

test.beforeEach(async () => {
  await resetPlayerSheet();
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  await fetch(`${url}/rest/v1/dice_rolls?id=gt.0`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
});

const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('salvo');
const log = (page: Page) => page.getByRole('region', { name: 'Histórico de rolagens' });

test('a player rolls from the sheet, spends Luck, and the GM sees it live', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);

  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Personagem').fill('Akira');
  await ana.getByLabel('Técnica base').fill('3');
  await ana.getByLabel('Cargas de Sorte').fill('2');
  await saved(ana);

  // Click the hit dice on the sheet: the panel opens and shows the server's result.
  await ana.getByRole('button', { name: /^Rolar acerto: 3d6/ }).click();
  const panel = ana.getByRole('complementary', { name: 'Dados' });
  await expect(panel).toBeVisible();
  const latest = log(ana).locator('.roll-card').first();
  await expect(latest).toContainText('Acerto');
  const total = Number(await latest.locator('.roll-total').textContent());
  expect(total).toBeGreaterThanOrEqual(3);
  expect(total).toBeLessThanOrEqual(18);

  // The GM gets a notice and finds it in the shared log.
  await expect(gm.getByRole('button', { name: /Akira.*Acerto/ })).toBeVisible();
  await gm.getByRole('button', { name: 'Dados', exact: true }).click();
  await expect(log(gm).getByRole('listitem').first()).toContainText('Akira');
  await expect(log(gm).getByRole('listitem').first()).toContainText(String(total));

  // Spending a Luck Charge after rolling adds 1d6 and takes the charge from the sheet.
  await log(ana).getByRole('button', { name: '+ Carga de Sorte' }).first().click();
  await expect(log(ana).locator('.roll-card').first().locator('.die')).toHaveCount(4);
  await expect(ana.getByLabel('Cargas de Sorte')).toHaveValue('1');
  await expect(log(gm).locator('.roll-card').first().locator('.die')).toHaveCount(4);

  // A test with risk: Charme at Grau 0, arriscar d6 → between −5 and +5.
  await panel.getByText('Crítico e teste de habilidade').click();
  await panel.getByRole('radio', { name: 'Arriscar d6' }).click();
  await panel.getByRole('button', { name: /^Rolar Charme/ }).click();
  await expect(log(gm).getByRole('listitem').first()).toContainText('Teste de Charme');
  await expect(log(ana).locator('.roll-card').first()).toContainText('Teste de Charme');
  const test = Number(
    await log(ana).locator('.roll-card').first().locator('.roll-total').textContent(),
  );
  expect(Math.abs(test)).toBeLessThanOrEqual(5);
});

test('custom roll and a GM secret roll', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);

  await gm.getByRole('button', { name: 'Dados', exact: true }).click();
  const panel = gm.getByRole('complementary', { name: 'Dados' });
  await panel.getByLabel('Rolagem personalizada').fill('2d20');
  await panel.getByRole('checkbox', { name: /secreta/ }).check();
  await panel.getByRole('button', { name: 'Rolar 2d20' }).click();
  await expect(log(gm).getByRole('listitem')).toHaveCount(1);
  await expect(log(gm).getByRole('listitem').first()).toContainText('secreta');

  // The player doesn't see the secret roll; then sees a public one.
  await ana.getByRole('button', { name: 'Dados', exact: true }).click();
  await expect(log(ana).getByText('Nenhuma rolagem ainda.')).toBeVisible();
  await panel.getByRole('checkbox', { name: /secreta/ }).uncheck();
  await panel.getByLabel('Rolagem personalizada').fill('3d6+2');
  await panel.getByRole('button', { name: 'Rolar 3d6+2' }).click();
  await expect(log(ana).getByRole('listitem')).toHaveCount(1);
  await expect(log(ana).getByRole('listitem').first()).toContainText('3d6+2');
});
