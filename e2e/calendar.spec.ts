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
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  await fetch(`${url}/rest/v1/calendar_marks?id=not.is.null`, { method: 'DELETE', headers });
  await fetch(`${url}/rest/v1/calendar_notes?dia=not.is.null`, { method: 'DELETE', headers });
  await fetch(`${url}/rest/v1/calendar_state?id=eq.1`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ hoje: '2026-04-10', periodo: 'tarde' }),
  });
});

test('GM marks days, sets today and writes notes; players see only what is theirs', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);

  // Everyone sees the in-game day in the sidebar.
  await expect(ana.getByRole('link', { name: 'Dia no jogo' })).toHaveText('Sex, 10/04 · Tarde');

  await gm.getByRole('link', { name: 'Calendário', exact: true }).click();
  await expect(gm.getByRole('button', { name: /10 de abril de 2026 \(hoje\)/ })).toBeVisible();

  // A visible mark and a hidden one on the 15th.
  await gm.getByRole('button', { name: /^quarta, 15 de abril/ }).click();
  const form = gm.getByRole('form', { name: 'Nova marcação' });
  await form.getByLabel('Título').fill('Prova de meio de ano');
  await form.getByRole('radio', { name: 'Vermelho' }).click();
  await form.getByRole('button', { name: 'Marcar' }).click();
  await form.getByLabel('Título').fill('Emboscada da Sombra');
  await form.getByLabel('Oculta dos jogadores').check();
  await form.getByRole('button', { name: 'Marcar' }).click();
  await expect(gm.getByRole('button', { name: /15 de abril/ })).toContainText(
    'Emboscada da Sombra',
  );

  // A note for that day's afternoon (GM only).
  const notes = gm.getByRole('region', { name: 'Anotações do mestre' });
  await notes.getByLabel('Tarde').fill('O grupo encontrou a carta no armário.');
  await expect(notes.getByRole('status')).toHaveText('Só você vê · salvo');

  // Advance: Tarde → Após a Escola, live for the player.
  await gm.getByRole('button', { name: 'Avançar período' }).click();
  await expect(ana.getByRole('link', { name: 'Dia no jogo' })).toHaveText(
    'Sex, 10/04 · Após a Escola',
  );

  // The player sees the visible mark only, and no notes.
  await ana.getByRole('link', { name: 'Calendário', exact: true }).click();
  const day15 = ana.getByRole('button', { name: /15 de abril/ });
  await expect(day15).toContainText('Prova de meio de ano');
  await expect(day15).not.toContainText('Emboscada');
  await day15.click();
  await expect(ana.getByRole('region', { name: 'Anotações do mestre' })).toHaveCount(0);

  // The player marks the day too (always public); the GM sees it live, with its author, and
  // the player can't remove the GM's mark.
  const anaForm = ana.getByRole('form', { name: 'Nova marcação' });
  await expect(anaForm.getByLabel('Oculta dos jogadores')).toHaveCount(0);
  await anaForm.getByLabel('Título').fill('Treino de vôlei');
  await anaForm.getByRole('button', { name: 'Marcar' }).click();
  await expect(gm.getByRole('button', { name: /15 de abril/ })).toContainText('Treino de vôlei');
  await expect(ana.getByRole('button', { name: 'Apagar Prova de meio de ano' })).toHaveCount(0);
  await expect(ana.getByRole('button', { name: 'Apagar Treino de vôlei' })).toBeVisible();

  // The note is still there for the GM after a reload.
  await gm.reload();
  await gm.getByRole('button', { name: /^quarta, 15 de abril/ }).click();
  await expect(
    gm.getByRole('region', { name: 'Anotações do mestre' }).getByLabel('Tarde'),
  ).toHaveValue('O grupo encontrou a carta no armário.');
});
