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

test.beforeEach(async () => {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  await fetch(`${url}/rest/v1/npcs?id=not.is.null`, { method: 'DELETE', headers });
});

test('the GM writes an NPC in secret, then reveals it; an optional Confidant link', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Personagens', exact: true }).click();
  await expect(ana.getByText('Nenhum NPC ainda.')).toBeVisible();

  await gm.getByRole('link', { name: 'Personagens', exact: true }).click();
  await gm.getByLabel('Nome do novo NPC').fill('Hana Mizuki');
  await gm.getByRole('button', { name: 'Novo NPC', exact: true }).click();
  const editor = gm.getByRole('region', { name: 'Hana Mizuki' });
  // Several groups: Enter or the + button adds one.
  await editor.getByLabel('Novo grupo').fill('Escola');
  await editor.getByLabel('Novo grupo').press('Enter');
  await editor.getByLabel('Novo grupo').fill('Clube de Teatro');
  await editor.getByRole('button', { name: 'Adicionar grupo' }).click();
  await expect(editor.getByRole('list', { name: 'Grupos do NPC' })).toContainText(
    'Clube de Teatro',
  );
  await editor.getByLabel('Arcana', { exact: true }).selectOption({ label: 'VI · Os Enamorados' });
  await editor.getByLabel('Confidente desta Arcana').check();
  await editor.getByLabel('Descrição (os jogadores veem)').fill('Presidente do clube de teatro.');
  await editor.getByLabel('Descrição (os jogadores veem)').blur();
  await editor.getByLabel(/Notas secretas/).fill('É a irmã do vilão.');
  await expect(editor.getByRole('status')).toHaveText('Só você vê · salvo');

  // A second NPC without an Arcana: the link is optional.
  await gm.getByLabel('Nome do novo NPC').fill('Takeshi');
  await gm.getByRole('button', { name: 'Novo NPC', exact: true }).click();
  await expect(
    gm.getByRole('region', { name: 'Takeshi' }).getByLabel('Confidente desta Arcana'),
  ).toBeDisabled();

  // Hidden by default: the player still sees nothing. Revealing shows it live.
  await expect(ana.getByText('Nenhum NPC ainda.')).toBeVisible();
  await gm.getByRole('button', { name: /Hana Mizuki/ }).click();
  await gm
    .getByRole('region', { name: 'Hana Mizuki' })
    .getByRole('button', { name: 'Revelar aos jogadores' })
    .click();
  const card = ana.getByRole('button', { name: /Hana Mizuki/ });
  await expect(card).toContainText('Confidente');
  await card.click();
  await expect(card).toContainText('Escola, Clube de Teatro');
  const view = ana.getByRole('region', { name: 'Hana Mizuki' });
  await expect(view).toContainText('Escola, Clube de Teatro');
  await expect(view).toContainText('Presidente do clube de teatro.');
  await expect(view).not.toContainText('irmã do vilão');
  await expect(ana.getByRole('button', { name: /Takeshi/ })).toHaveCount(0);

  // A new confidant on that Arcana starts with the codex name (the GM's page).
  await gm.getByRole('link', { name: 'Confidentes' }).click();
  await gm.getByRole('button', { name: 'Adicionar confidente' }).click();
  await gm.getByLabel(/^Arcano de/).selectOption({ label: 'VI · Os Enamorados' });
  await expect(gm.getByLabel('Confidente de Os Enamorados')).toHaveValue('Hana Mizuki');
});

test('edits reach players while the GM is still typing', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm.getByRole('link', { name: 'Personagens', exact: true }).click();
  await gm.getByLabel('Nome do novo NPC').fill('Igor');
  await gm.getByRole('button', { name: 'Novo NPC', exact: true }).click();
  const editor = gm.getByRole('region', { name: 'Igor' });
  await editor.getByRole('button', { name: 'Revelar aos jogadores' }).click();

  await ana.getByRole('link', { name: 'Personagens', exact: true }).click();
  await ana.getByRole('button', { name: /Igor/ }).click();
  const view = ana.getByRole('region', { name: 'Igor' });
  await expect(view).toContainText('Sem descrição.');

  // No blur: the field keeps the focus, and the player still sees the text.
  await editor.getByLabel('Descrição (os jogadores veem)').fill('Dono da Velvet Room.');
  await expect(view).toContainText('Dono da Velvet Room.');
  await expect(editor.getByLabel('Descrição (os jogadores veem)')).toBeFocused();
  await editor.getByLabel('Novo grupo').fill('Velvet Room');
  await editor.getByLabel('Novo grupo').press('Enter');
  await expect(ana.getByRole('button', { name: /Igor/ })).toContainText('Velvet Room');
  // Taking it out of the group reaches the player too.
  await editor.getByRole('button', { name: 'Tirar do grupo Velvet Room' }).click();
  await expect(ana.getByRole('button', { name: /Igor/ }).locator('.codex-card-group')).toHaveCount(
    0,
  );
});

test('hiding an NPC again takes it away from the players live', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm.getByRole('link', { name: 'Personagens', exact: true }).click();
  await gm.getByLabel('Nome do novo NPC').fill('Margaret');
  await gm.getByRole('button', { name: 'Novo NPC', exact: true }).click();
  const editor = gm.getByRole('region', { name: 'Margaret' });
  await editor.getByRole('button', { name: 'Revelar aos jogadores' }).click();
  await ana.getByRole('link', { name: 'Personagens', exact: true }).click();
  await expect(ana.getByRole('button', { name: /Margaret/ })).toBeVisible();
  await editor.getByRole('button', { name: 'Ocultar dos jogadores' }).click();
  await expect(ana.getByRole('button', { name: /Margaret/ })).toHaveCount(0);
});
