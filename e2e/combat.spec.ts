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
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  await fetch(`${url}/rest/v1/combat_entries?id=not.is.null`, { method: 'DELETE', headers });
  await fetch(`${url}/rest/v1/combat_state?id=eq.1`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ active: false, round: 0, turn: null }),
  });
});

const banner = (page: Page) => page.getByRole('region', { name: 'Combate em andamento' });
/** The GM's side panel for one combatant (a click on its line opens it). */
const panelOf = (page: Page, name: string) =>
  page.getByRole('complementary', { name: `Painel de ${name}` });
const pick = (page: Page, name: string) =>
  page.getByRole('button', { name: `Mostrar ${name} no painel` }).click();
async function endFight(gm: Page) {
  await gm.getByRole('button', { name: 'Opções do combate' }).click();
  await gm.getByRole('button', { name: 'Encerrar combate' }).click();
  await gm
    .getByRole('alertdialog', { name: 'Encerrar o combate?' })
    .getByRole('button', { name: 'Encerrar' })
    .click();
}

test('GM runs a fight: initiative from the sheet, hidden enemy, damage and turns', async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);

  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await expect(ana.getByRole('status')).toHaveText('salvo');
  await ana.getByLabel('Personagem').fill('Akira');
  await ana.getByLabel('Vitalidade base').fill('3');
  await expect(ana.getByRole('status')).toHaveText('salvo');

  // GM: two enemies (one hidden), then start with Akira.
  await gm.getByRole('link', { name: 'Combate', exact: true }).click();
  const form = gm.locator('form.combat-enemy-form');
  await form.getByLabel('Nome').fill('Pixie');
  await form.getByLabel('PV').fill('20');
  await form.getByLabel('AGI').fill('1');
  await form.getByRole('button', { name: 'Adicionar' }).click();
  await form.getByLabel('Nome').fill('Emboscada');
  await form.getByLabel('Oculto dos jogadores').check();
  await form.getByRole('button', { name: 'Adicionar' }).click();
  // A hidden enemy shows as a dashed card (no "oculto" text); toggling it back is solid.
  const ambush = gm.getByRole('listitem', { name: 'Emboscada' });
  await expect(ambush).toHaveClass(/\bis-hidden\b/);
  await expect(ambush).not.toContainText('oculto');
  await expect(gm.getByRole('listitem', { name: 'Pixie' })).not.toHaveClass(/\bis-hidden\b/);
  await pick(gm, 'Emboscada');
  const ambushPanel = panelOf(gm, 'Emboscada');
  await ambushPanel.getByLabel('Oculto', { exact: true }).uncheck();
  await expect(ambush).not.toHaveClass(/\bis-hidden\b/);
  await ambushPanel.getByLabel('Oculto', { exact: true }).check();
  await expect(ambush).toHaveClass(/\bis-hidden\b/);
  await gm.getByRole('button', { name: 'Iniciar combate' }).click();
  await expect(gm.getByRole('status').filter({ hasText: 'Iniciativa' })).toBeVisible();

  // Player: the banner asks for initiative; rolling on the sheet fills the GM's tracker.
  await expect(banner(ana)).toContainText('Rolagem de iniciativa');
  await ana.getByRole('button', { name: /^Rolar iniciativa: 1d12/ }).click();
  const akiraInit = gm.getByLabel('Iniciativa de Akira');
  await expect(akiraInit).not.toHaveValue('');

  await gm.getByRole('button', { name: 'Rolar iniciativa dos inimigos' }).click();
  await expect(gm.getByLabel('Iniciativa de Pixie')).not.toHaveValue('');
  await expect(gm.getByLabel('Iniciativa de Emboscada')).not.toHaveValue('');
  // Make the order predictable: Akira 30, Pixie 20, Emboscada 10.
  for (const [name, v] of [
    ['Akira', '30'],
    ['Pixie', '20'],
    ['Emboscada', '10'],
  ] as const) {
    await gm.getByLabel(`Iniciativa de ${name}`).fill(v);
    await gm.getByLabel(`Iniciativa de ${name}`).blur();
  }
  await gm.getByRole('button', { name: 'Começar a rodada 1' }).click();

  // Player: it's their turn; the order shows Pixie but not the hidden enemy.
  await expect(banner(ana)).toContainText('É a sua vez!');
  await expect(banner(ana).getByRole('listitem')).toHaveText(['30Akira', '20Pixie']);

  // Damage: the enemy is defeated; Akira's sheet loses PV live.
  // The panel follows the turn (Akira); a click on Pixie's line opens Pixie there.
  await expect(panelOf(gm, 'Akira')).toBeVisible();
  await pick(gm, 'Pixie');
  await gm.getByLabel('Valor de dano ou cura para Pixie').fill('25');
  await panelOf(gm, 'Pixie').getByRole('button', { name: 'Dano', exact: true }).click();
  await expect(gm.getByRole('listitem', { name: 'Pixie' })).toContainText('derrotado');
  await panelOf(gm, 'Pixie')
    .getByRole('button', { name: /voltar para quem está na vez/ })
    .click();
  await gm.getByLabel('Valor de dano ou cura para Akira').fill('5');
  await panelOf(gm, 'Akira').getByRole('button', { name: 'Dano', exact: true }).click();
  await expect(ana.getByLabel('PV atuais')).toHaveValue('28');

  // A click on the background empties the panel; its shortcut brings back whoever has the turn.
  await gm.getByRole('heading', { name: 'Ordem de iniciativa' }).click();
  await expect(gm.getByRole('complementary', { name: 'Painel vazio' })).toBeVisible();
  await expect(panelOf(gm, 'Akira')).toHaveCount(0);
  await gm.getByRole('button', { name: /voltar para quem está na vez/ }).click();
  await expect(panelOf(gm, 'Akira')).toBeVisible();

  // Turns skip the defeated Pixie: Akira → Emboscada (hidden) → round 2, Akira.
  await gm.getByRole('button', { name: 'Próximo turno' }).click();
  await expect(banner(ana)).toContainText('Vez de um inimigo');
  await gm.getByRole('button', { name: 'Próximo turno' }).click();
  await expect(banner(ana)).toContainText('Rodada 2');
  await expect(banner(ana)).toContainText('É a sua vez!');

  // End: the banner goes away.
  await endFight(gm);
  await expect(banner(ana)).toBeHidden();
  await expect(gm.getByText('Ninguém ainda.')).toBeVisible();
});

test('temporary Luck, buffs counting down, and Death’s Door', async ({ browser }) => {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  // Akira: SOR 3 with 1 charge, a 2-round buff, at 0 PV with all three markers, VIT 0.
  await fetch(`${url}/rest/v1/characters?name=eq.Ficha%20da%20Ana`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      data: {
        ficha: {
          identidade: { personagem: 'Akira' },
          combate: { SOR: { base: 3 } },
          vitais: { cargasSorte: 1, pvAtual: 0, marcadores: [false, false, false] },
          buffs: [{ id: 'b1', nome: 'Tarukaja', alvo: 'FOR', valor: 2, ativo: true, duracao: 2 }],
        },
      },
    }),
  });

  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await expect(ana.getByLabel('Cargas de Sorte')).toHaveValue('1');

  await gm.getByRole('link', { name: 'Combate', exact: true }).click();
  await gm.getByRole('button', { name: 'Iniciar combate' }).click();
  // Temporary charges up to SOR.
  await expect(ana.getByLabel('Cargas de Sorte')).toHaveValue('3');

  await gm.getByLabel('Iniciativa de Akira').fill('10');
  await gm.getByLabel('Iniciativa de Akira').blur();
  await gm.getByRole('button', { name: 'Começar a rodada 1' }).click();
  const akira = gm.getByRole('listitem', { name: 'Akira' });
  await expect(akira).toContainText('Tarukaja +2 (2)');

  // Death's Door: VIT 0, so any 1d12 loses a marker (the line shows it, the panel rolls it).
  const akiraPanel = panelOf(gm, 'Akira');
  await expect(akira).toContainText('Portas da Morte · 3/3');
  await expect(akiraPanel).toContainText('marcadores 3/3');
  await akiraPanel.getByRole('button', { name: /Rolar 1d12/ }).click();
  await expect(akiraPanel).toContainText('marcadores 2/3');
  await expect(akira).toContainText('Portas da Morte · 2/3');
  await gm.getByText(/^Registro do combate/).click();
  await expect(gm.getByRole('list', { name: 'Registro do combate' })).toContainText(
    'perde um marcador',
  );

  // End of Akira's turn: the buff loses a round (alone in the fight, it's Akira again).
  await gm.getByRole('button', { name: 'Próximo turno' }).click();
  await expect(akira).toContainText('Tarukaja +2 (1)');
  await expect(banner(ana)).toContainText('Rodada 2');

  // End: temporary charges go away (none spent → back to 1).
  await endFight(gm);
  await expect(ana.getByLabel('Cargas de Sorte')).toHaveValue('1');
});

test('an NPC sheet joins as independent copies; removing whoever has the turn passes it on', async ({
  browser,
}) => {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  await fetch(`${url}/rest/v1/characters?kind=eq.npc`, { method: 'DELETE', headers });
  const gmProfile = (await (
    await fetch(`${url}/rest/v1/profiles?username=eq.${E2E_USERS.gm.username}&select=id`, {
      headers,
    })
  ).json()) as { id: string }[];
  await fetch(`${url}/rest/v1/characters`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kind: 'npc',
      owner_id: gmProfile[0]!.id,
      name: 'Bandido',
      data: {
        ficha: {
          identidade: { personagem: 'Bandido', nivel: 2 },
          combate: { AGI: { base: 2 }, VIT: { base: 3 } },
          vitais: { pvAtual: 1 },
        },
      },
    }),
  });

  try {
    const gm = await login(browser, E2E_USERS.gm);
    await gm.getByRole('link', { name: 'Combate', exact: true }).click();
    await gm.getByLabel('Da ficha de NPC').selectOption({ label: 'Bandido' });
    const form = gm.locator('form.combat-enemy-form');
    await expect(form.getByLabel('Nome')).toHaveValue('Bandido');
    await expect(form.getByLabel('AGI')).toHaveValue('2');
    await expect(form.getByLabel('Nível')).toHaveValue('2');
    const pv = await form.getByLabel('PV').inputValue();
    // Every copy starts at full PV, not at the sheet's current 1.
    expect(Number(pv)).toBeGreaterThan(1);
    await form.getByLabel('Quantos').fill('2');
    await form.getByRole('button', { name: 'Adicionar' }).click();
    await expect(gm.getByRole('listitem', { name: 'Bandido A' })).toBeVisible();
    await expect(gm.getByRole('listitem', { name: 'Bandido B' })).toBeVisible();

    await gm.getByRole('button', { name: 'Iniciar combate' }).click();
    for (const [name, v] of [
      ['Bandido A', '30'],
      ['Bandido B', '20'],
    ] as const) {
      await gm.getByLabel(`Iniciativa de ${name}`).fill(v);
      await gm.getByLabel(`Iniciativa de ${name}`).blur();
    }
    const pcInit = gm.getByLabel(/^Iniciativa de (?!Bandido)/);
    await pcInit.fill('10');
    await pcInit.blur();
    await gm.getByRole('button', { name: 'Começar a rodada 1' }).click();

    // Damage to one copy leaves the other alone.
    await expect(gm.getByRole('heading', { name: 'Vez de Bandido A' })).toBeVisible();
    const current = panelOf(gm, 'Bandido A');
    await expect(current.getByRole('link', { name: 'Abrir ficha de NPC' })).toBeVisible();
    await gm.getByLabel('Valor de dano ou cura para Bandido A').fill('1');
    await current.getByRole('button', { name: 'Dano', exact: true }).click();
    await expect(gm.getByRole('listitem', { name: 'Bandido A' })).toContainText(
      `${Number(pv) - 1}/${pv}`,
    );
    await expect(gm.getByRole('listitem', { name: 'Bandido B' })).toContainText(`${pv}/${pv}`);

    // Removing the one whose turn it is hands the turn to the next.
    await current.getByRole('button', { name: 'Tirar Bandido A do combate' }).click();
    await expect(gm.getByRole('heading', { name: 'Vez de Bandido B' })).toBeVisible();
    await expect(panelOf(gm, 'Bandido B')).toBeVisible();
    await expect(gm.getByRole('listitem', { name: 'Bandido A' })).toHaveCount(0);
  } finally {
    await fetch(`${url}/rest/v1/characters?kind=eq.npc`, { method: 'DELETE', headers });
  }
});
