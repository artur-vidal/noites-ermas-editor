import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { E2E_USERS, resetPlayerSheet } from './global-setup';

// Every context a test opens is closed afterwards, so old pages don't keep syncing.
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
  // Players land on "Olá, …"; the GM lands on the party overview ("Grupo").
  await expect(page.getByRole('heading', { level: 1, name: /Olá|Grupo/ })).toBeVisible();
  return page;
}

test.beforeEach(resetPlayerSheet);

const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('salvo');

test('player and GM edit the same sheet in real time', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);

  // Player opens her own sheet.
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await expect(ana).toHaveURL(/\/ficha\/[0-9a-f-]+\/ficha$/);
  await saved(ana);

  // GM opens the same sheet from the group list.
  await gm.getByRole('link', { name: 'Ficha da Ana' }).click();
  await saved(gm);

  // Player edits → GM sees it.
  await ana.getByLabel('Personagem').fill('Akira Kurusu');
  await expect(gm.getByLabel('Personagem')).toHaveValue('Akira Kurusu');
  await expect(gm.locator('.sheet-name')).toHaveValue('Akira Kurusu');

  // Derived values: VIT 3 at level 1 → PV máx 33 (automatic).
  await ana.getByLabel('Vitalidade base').fill('3');
  await expect(ana.getByLabel('Vitalidade total')).toHaveText('3');
  await expect(ana.getByLabel('PV máximos')).toHaveAttribute('placeholder', '33');

  // GM edits → player sees it.
  await gm.getByLabel('PV atuais').fill('12');
  await gm.getByLabel('PV atuais').blur();
  await expect(ana.getByLabel('PV atuais')).toHaveValue('12');

  // Different fields edited at the same time both survive.
  await gm.getByRole('tab', { name: 'Combate', exact: true }).click();
  await ana.getByLabel('Jogador').fill('Ana');
  await gm.getByLabel('Notas de combate').fill('Envenenado');
  await saved(ana);
  await saved(gm);
  await ana.reload();
  await expect(ana.getByLabel('Jogador')).toHaveValue('Ana');
  await expect(ana.getByLabel('PV atuais')).toHaveValue('12');
  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await expect(ana.getByLabel('Notas de combate')).toHaveValue('Envenenado');
});

test('personas, spells and inventory persist', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);

  // Persona with a type, a resistance and a spell.
  await ana.getByRole('tab', { name: 'Persona', exact: true }).click();
  await ana.getByLabel('Nome', { exact: true }).fill('Arsène');
  await ana.getByRole('button', { name: 'Trevas' }).click();
  await ana.getByLabel('Gelo').selectOption('Fraco');
  await ana.getByLabel('Força FOR').fill('1');
  await ana.getByRole('button', { name: 'Adicionar magia' }).click();
  await ana.getByLabel('Magia 1', { exact: true }).fill('Eiha');
  await ana.getByLabel('Usos máximos').fill('3');
  await ana.getByLabel('Usos atuais').fill('3');
  await ana.getByRole('button', { name: 'Gastar um uso' }).click();
  await expect(ana.getByLabel('Usos atuais')).toHaveValue('2');
  await saved(ana);

  // Inventory item.
  await ana.getByRole('tab', { name: 'Informações' }).click();
  await ana.getByRole('tab', { name: 'Inventário' }).click();
  await ana.getByRole('button', { name: 'Adicionar item' }).click();
  await ana.getByLabel('Item 1', { exact: true }).fill('Bolinho de arroz');
  await ana.getByLabel('Quantidade do item 1').fill('3');
  await saved(ana);

  // Everything is still there after a full reload.
  await ana.reload();
  await ana.getByRole('tab', { name: 'Inventário' }).click();
  await expect(ana.getByLabel('Item 1', { exact: true })).toHaveValue('Bolinho de arroz');
  await ana.getByRole('tab', { name: 'Persona', exact: true }).click();
  await expect(ana.getByLabel('Nome', { exact: true })).toHaveValue('Arsène');
  await expect(ana.getByRole('button', { name: 'Trevas' })).toHaveAttribute('aria-pressed', 'true');
  await expect(ana.getByLabel('Usos atuais')).toHaveValue('2');

  // The active Persona's bonus shows on the Ficha (FOR base empty + 1 from Persona).
  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('Força total')).toHaveText('1');
  // …and the active Persona summary lives in the Combate tab.
  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await expect(ana.getByText('Arsène')).toBeVisible();
});

test('combat buffs feed the attribute bonus', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await gm.getByRole('link', { name: 'Ficha da Ana' }).click();
  await saved(ana);
  await saved(gm);

  await ana.getByLabel('Força base').fill('3');
  await expect(ana.getByLabel('Força bônus')).toHaveText('bônus');

  // The bônus box links to the Combate tab, where buffs are managed.
  await ana.getByLabel('Força bônus').click();
  await expect(ana.getByRole('tab', { name: 'Combate', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Força +2 ("Tarukaja").
  await ana.getByLabel('Atributo').selectOption('FOR');
  await ana.getByLabel('Valor', { exact: true }).fill('2');
  await ana.getByLabel('Origem (opcional)').fill('Tarukaja');
  await ana.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(ana.getByLabel('Total FOR')).toContainText('5');
  // The GM sees it live on the Ficha.
  await expect(gm.getByLabel('Força bônus')).toHaveText('+2');
  await expect(gm.getByLabel('Força total')).toHaveText('5');

  // A debuff on the same attribute.
  await ana.getByLabel('Valor', { exact: true }).fill('-1');
  await ana.getByLabel('Origem (opcional)').fill('Tarunda');
  await ana.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(gm.getByLabel('Força bônus')).toHaveText('+1');

  // Turning a buff off removes it from the sum; removing it deletes it.
  await ana.getByLabel('Ativo: Força (FOR) +2').uncheck();
  await expect(gm.getByLabel('Força bônus')).toHaveText('-1');
  await ana.getByRole('button', { name: 'Remover buff: Força (FOR) -1' }).click();
  await expect(gm.getByLabel('Força total')).toHaveText('3');

  // Rounds: 2 → tick → 1 → tick removes the buff.
  await ana.getByLabel('Ativo: Força (FOR) +2').check();
  await ana.getByLabel('Rodadas restantes: Força (FOR) +2').fill('2');
  await ana.getByLabel('Rodadas restantes: Força (FOR) +2').blur();
  await ana.getByRole('button', { name: 'Passar uma rodada: Força (FOR) +2' }).click();
  await expect(ana.getByLabel('Rodadas restantes: Força (FOR) +2')).toHaveValue('1');
  await ana.getByRole('button', { name: 'Passar uma rodada: Força (FOR) +2' }).click();
  await expect(ana.getByText('Nenhum buff ativo.')).toBeVisible();

  await saved(ana);
  await expect(gm.getByLabel('Força total')).toHaveText('3');
});

test('social buffs raise the Grau, not the points', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);

  await ana.getByLabel('Charme pontos').fill('5');
  await expect(ana.getByLabel('Charme grau')).toHaveText('I');

  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await ana.getByLabel('Atributo').selectOption('charme');
  await ana.getByLabel('Valor', { exact: true }).fill('1');
  await ana.getByRole('button', { name: 'Adicionar', exact: true }).click();

  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('Charme grau')).toHaveText('II+1');
  await expect(ana.getByLabel('Charme pontos')).toHaveValue('5');
});

test("confidants and bonds are the whole party's: the GM edits, the player sees them live", async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await gm.getByRole('link', { name: 'Ficha da Ana' }).click();
  for (const page of [ana, gm]) {
    await page.getByRole('tab', { name: 'Informações' }).click();
    await page.getByRole('tab', { name: 'Vínculos' }).click();
  }

  // On sheets, confidants are read-only for everyone (the GM gets a link to the GM page).
  await expect(ana.getByText('Nenhum confidente ainda.')).toBeVisible();
  await gm.getByRole('link', { name: 'Editar no painel do mestre →' }).click();
  await expect(gm.getByRole('heading', { name: 'Confidentes', level: 1 })).toBeVisible();

  // The GM adds one (no per-character tabs); the player sees it without reloading.
  await expect(gm.getByRole('tab', { name: 'Ficha da Ana' })).toHaveCount(0);
  await gm.getByRole('button', { name: 'Adicionar confidente' }).click();
  await gm.getByLabel('Confidente de O Louco').fill('Igor');
  await gm.getByLabel('Rank de O Louco').fill('3');
  await expect(ana.getByLabel('Confidente de O Louco')).toHaveText('Igor');
  await expect(ana.getByLabel('Rank de O Louco')).toHaveText('3');
  await expect(ana.getByRole('textbox', { name: 'Confidente de O Louco' })).toHaveCount(0);

  // Moving it to another Arcana, then removing it.
  await gm.getByLabel('Arcano de Igor').selectOption({ label: 'I · O Mago' });
  await expect(ana.getByLabel('Confidente de O Mago')).toHaveText('Igor');
  await gm.getByRole('button', { name: 'Tirar O Mago da lista' }).click();
  await gm.getByRole('alertdialog').getByRole('button', { name: 'Remover' }).click();
  await expect(ana.getByText('Nenhum confidente ainda.')).toBeVisible();

  // Relationships stay per character and editable by the player.
  await ana.getByLabel('Fama').fill('Conhecida na escola');
  await saved(ana);
});

test('the GM logs social activities and the points land on the sheet', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await gm.getByRole('link', { name: 'Ficha da Ana' }).click();
  await gm.getByRole('tab', { name: 'Informações' }).click();
  await gm.getByRole('tab', { name: 'Atividades' }).click();

  const form = gm.getByRole('form', { name: 'Nova atividade' });
  await form.getByLabel('Atividade').fill('Estudou na biblioteca');
  await form.getByLabel('Habilidade').selectOption('conhecimento');
  await form.getByLabel('Pontos').fill('2');
  await form.getByRole('button', { name: 'Registrar' }).click();
  await expect(gm.getByLabel('Total por habilidade')).toContainText('Conhecimento +2');
  await expect(ana.getByLabel('Conhecimento bônus')).toHaveText('+2');
  await expect(ana.getByLabel('Conhecimento total')).toHaveText('2');

  // Players never see the log.
  await ana.getByRole('tab', { name: 'Informações' }).click();
  await expect(ana.getByRole('tab', { name: 'Atividades' })).toHaveCount(0);

  // Removing the activity takes the points back.
  await gm.getByRole('button', { name: 'Apagar atividade Estudou na biblioteca' }).click();
  await gm.getByRole('alertdialog').getByRole('button', { name: 'Apagar' }).click();
  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('Conhecimento bônus')).toHaveText('0');
});

test('fixed increases add to the attribute bonus without showing as effects', async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Força base').fill('2');
  const form = ana.getByRole('form', { name: 'Novo aumento fixo' });
  await form.getByLabel('Origem').fill('Treino de boxe');
  await form.getByLabel('Alvo').selectOption('FOR');
  await form.getByLabel('Valor').fill('1');
  await form.getByRole('button', { name: 'Adicionar' }).click();
  await expect(ana.getByLabel('Força total')).toHaveText('3');
  await expect(ana.getByLabel('Força bônus')).toHaveText('+1');
  await expect(ana.getByText('nada ativo agora')).toBeVisible();

  // On a social skill it adds points.
  await form.getByLabel('Alvo').selectOption('charme');
  await form.getByLabel('Valor').fill('4');
  await form.getByRole('button', { name: 'Adicionar' }).click();
  await expect(ana.getByLabel('Charme bônus')).toHaveText('+4');
  await ana.getByRole('button', { name: 'Tirar aumento Treino de boxe' }).click();
  await expect(ana.getByLabel('Força total')).toHaveText('2');
});

test("Death's Door markers strike and restore progressively", async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('PV atuais').fill('0');
  await ana.getByLabel('PV atuais').blur();
  const states = () =>
    ana
      .getByRole('group', { name: /^Marcadores/ })
      .getByRole('button')
      .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-pressed')));

  await ana.getByRole('button', { name: 'Marcador 2: intacto' }).click();
  await expect.poll(states).toEqual(['true', 'true', 'false']);
  await ana.getByRole('button', { name: 'Marcador 3: intacto' }).click();
  await expect.poll(states).toEqual(['true', 'true', 'true']);
  await ana.getByRole('button', { name: 'Marcador 2: perdido' }).click();
  await expect.poll(states).toEqual(['true', 'false', 'false']);
  await ana.getByRole('button', { name: 'Marcador 1: perdido' }).click();
  await expect.poll(states).toEqual(['false', 'false', 'false']);
});

test('level goes up automatically from EXP and shows the gains', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);

  await ana.getByLabel('Vitalidade base').fill('3');
  await saved(ana);
  // EXP is given by the GM.
  await gm.goto(ana.url().replace(/\/ficha$/, '/informacoes'));
  await gm.getByLabel('EXP', { exact: true }).fill('4500');
  await gm.getByLabel('EXP', { exact: true }).blur();
  await ana.getByRole('tab', { name: 'Informações' }).click();
  await expect(ana.getByText('próximo nível com 6.300 EXP')).toBeVisible();

  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('Nível', { exact: true })).toHaveAttribute('placeholder', '6');
  await expect(ana.getByLabel('PV máximos')).toHaveAttribute('placeholder', String(25 + 8 * 6));
  const notice = ana.getByRole('status', { name: 'Subida de nível' });
  await expect(notice).toContainText('+7 ponto(s) de Habilidade Social');
  await expect(notice).toContainText('+2 ponto(s) de Habilidade de Combate');
  await notice.getByRole('button', { name: 'Entendi' }).click();
  await expect(notice).toHaveCount(0);

  // Unspent points are flagged (3 of 20 combat points spent).
  await expect(ana.getByRole('region', { name: 'Avisos de regra' })).toContainText(
    'Faltam distribuir 17 ponto(s) de combate',
  );
});

test('statuses change dice and the GM can add custom ones', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Agilidade base').fill('4');
  await ana.getByLabel('Força base').fill('3');

  // Book status: Medo lowers the dodge die.
  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await ana.getByLabel('Status', { exact: true }).selectOption('medo');
  await ana.getByRole('button', { name: 'Aplicar' }).click();
  await expect(ana.getByText('Esquiva 4d4')).toBeVisible();
  await ana.getByLabel('Ativa: Medo').uncheck();
  await expect(ana.getByText('Esquiva 4d6')).toBeVisible();

  // The GM creates "Exausto" (−1 FOR) in Listas; it shows up for the player live.
  await gm.getByRole('link', { name: 'Listas' }).click();
  await gm.getByRole('tab', { name: 'Status' }).click();
  await gm.getByLabel('Nome').fill('Exausto');
  await gm.locator('.fx-field', { hasText: 'FOR' }).locator('input').fill('-1');
  await gm.getByRole('button', { name: 'Adicionar' }).click();
  await expect(gm.getByRole('cell', { name: 'Exausto Mesa' })).toBeVisible();

  await ana.getByLabel('Status', { exact: true }).selectOption({ label: 'Exausto' });
  await ana.getByRole('button', { name: 'Aplicar' }).click();
  await expect(ana.getByLabel('Total FOR')).toContainText('2');

  // Hiding a book status removes it from the player's picker.
  await gm
    .getByRole('row', { name: /Charme/ })
    .getByRole('button', { name: 'Esconder' })
    .click();
  await expect(
    ana.getByLabel('Status', { exact: true }).locator('option', { hasText: 'Charme' }),
  ).toHaveCount(0);
});

test('casting spends uses, then Energy equal to the Grau', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Energia atual').fill('5');

  await ana.getByRole('tab', { name: 'Persona', exact: true }).click();
  await ana.getByRole('button', { name: 'Adicionar magia' }).click();
  await ana.getByLabel('Magia 1', { exact: true }).fill('Agilao');
  await ana.getByLabel('Grau').fill('II');
  await ana.getByLabel('Usos atuais').fill('1');

  await ana.getByRole('button', { name: 'Conjurar Agilao' }).click();
  await expect(ana.getByLabel('Usos atuais')).toHaveValue('0');

  await ana.getByRole('button', { name: 'Conjurar Agilao' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Gastar Energia' }).click();
  await expect(
    ana.getByRole('status').filter({ hasText: 'conjurada com 2 de Energia' }),
  ).toBeVisible();
  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('Energia atual')).toHaveValue('3');
});

test('work income comes from the job skill Grau', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Charme pontos').fill('30');
  await expect(ana.getByLabel('Charme título')).toHaveText('Suave');

  await ana.getByRole('tab', { name: 'Informações' }).click();
  await ana.getByLabel('Ocupação / Trabalho').fill('Café');
  await ana.getByLabel('Perícia (Habilidade Social)').selectOption('charme');
  await expect(ana.getByLabel('PR / Bloco')).toHaveAttribute('placeholder', '2');
  await ana.getByLabel('Seg').fill('2');
  await ana.getByLabel('Ter').fill('1');
  await expect(ana.getByText('Renda da semana: 6 PR')).toBeVisible();
});

async function setClass(page: Page, classe: string) {
  await page.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await page.getByLabel('Classe').fill(classe);
  await page.getByLabel('Classe').blur();
  await expect(page.getByRole('tab', { name: 'Classe', exact: true })).toBeVisible();
}

test('Supressor: Modo Orguia applies the buffs, ends with Energy loss and Choque; Novo dia restores it', async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Força base').fill('3');
  await ana.getByLabel('Vitalidade base').fill('4');
  await ana.getByLabel('Energia atual').fill('4');
  await setClass(ana, 'Supressor');

  await ana.getByRole('tab', { name: 'Classe', exact: true }).click();
  await ana.getByRole('button', { name: 'Ativar Modo Orguia' }).click();
  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await expect(ana.getByLabel('Total FOR')).toContainText('5');

  await ana.getByRole('tab', { name: 'Classe', exact: true }).click();
  await ana.getByRole('button', { name: /Encerrar Modo Orguia/ }).click();
  await expect(ana.getByRole('button', { name: 'Já usado hoje' })).toBeDisabled();
  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await expect(ana.getByLabel('Total FOR')).toContainText('3');
  await expect(
    ana.getByRole('list', { name: 'Condições ativas' }).getByText('Choque', { exact: true }),
  ).toBeVisible();
  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('Energia atual')).toHaveValue('2'); // 4 − ceil(4/2)
  await saved(ana);

  // GM: Novo dia restores the daily power for everyone.
  await gm.getByRole('link', { name: 'Ações' }).click();
  await gm.getByRole('button', { name: 'Novo dia' }).click();
  await gm.getByRole('dialog').getByRole('button', { name: 'Aplicar' }).click();
  await expect(gm.getByRole('region', { name: 'Resultado' })).toContainText('ajuste');
  await ana.getByRole('tab', { name: 'Classe', exact: true }).click();
  await expect(ana.getByRole('button', { name: 'Ativar Modo Orguia' })).toBeEnabled();
});

test('Tocha Pluma and Navi Oráculo', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Vitalidade base').fill('2');
  await expect(ana.getByLabel('PV máximos')).toHaveAttribute('placeholder', '32');

  await setClass(ana, 'Tocha');
  await ana.getByRole('tab', { name: 'Classe', exact: true }).click();
  await ana.getByLabel('Efeito da Pluma 1').selectOption('pv');
  await ana.getByRole('tab', { name: 'Ficha', exact: true }).click();
  await expect(ana.getByLabel('PV máximos')).toHaveAttribute('placeholder', '42');

  await setClass(ana, 'Navi');
  await ana.getByRole('tab', { name: 'Classe', exact: true }).click();
  await expect(ana.getByText('Percepção', { exact: true })).toBeVisible();
  await ana.getByLabel('Magia Navi 1').selectOption('Oráculo');
  await ana.getByRole('button', { name: 'Rolar Oráculo' }).click();
  await expect(ana.getByRole('status').filter({ hasText: '—' })).toBeVisible();
});

test('Desconvidado gets two Initial Personas', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await setClass(ana, 'Desconvidado (Carta-Coringa)');
  await ana.getByRole('tab', { name: 'Classe', exact: true }).click();
  await ana.getByRole('button', { name: 'Criar as duas Personas Iniciais' }).click();
  await expect(
    ana.getByRole('group', { name: 'Trocar Persona Inicial ativa' }).getByRole('button'),
  ).toHaveCount(2);
  await ana.getByRole('tab', { name: 'Persona', exact: true }).click();
  await expect(ana.locator('.pz-slot').filter({ hasText: 'Inicial' })).toHaveCount(2);
});

test('GM party overview is live and shows who is online', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Vitalidade base').fill('3');
  await ana.getByLabel('PV atuais').fill('20');

  const card = gm.getByRole('article', { name: 'Ficha da Ana' });
  await expect(card.getByRole('meter', { name: 'PV' })).toHaveAttribute('aria-valuenow', '20');
  await expect(card.getByRole('meter', { name: 'PV' })).toHaveAttribute('aria-valuemax', '33');
  await expect(card).toContainText('em Ficha');

  await ana.getByLabel('PV atuais').fill('0');
  await expect(card).toContainText('Portas da Morte');
});

test('GM history shows edits and can restore a value', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Jogador').fill('Ana');
  await ana.getByLabel('Jogador').blur();
  await saved(ana);
  await ana.getByLabel('Jogador').fill('Ana Clara');
  await ana.getByLabel('Jogador').blur();
  await saved(ana);

  await gm.getByRole('article', { name: 'Ficha da Ana' }).getByRole('link').first().click();
  await gm.getByRole('link', { name: 'Histórico' }).click();
  const row = gm.getByRole('row', { name: /Jogador/ }).first();
  await expect(row).toContainText('Ana Clara');
  await row.getByRole('button', { name: 'Desfazer' }).click();
  await gm.getByRole('dialog').getByRole('button', { name: 'Desfazer' }).click();
  await expect(gm.getByRole('status').filter({ hasText: 'desfeito' })).toBeVisible();
  // Consecutive edits merge into one entry, so restoring goes back to before both: empty.
  await expect(ana.getByLabel('Jogador')).toHaveValue('');
});

test('GM notes are private and persist', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm
    .getByRole('article', { name: 'Ficha da Ana' })
    .getByRole('link', { name: 'Ficha da Ana' })
    .click();
  await saved(gm);
  await gm.getByLabel(/Notas do mestre/).fill('Ela é a irmã do vilão.');
  await expect(gm.getByText('· salvo')).toBeVisible();
  await gm.reload();
  await expect(gm.getByLabel(/Notas do mestre/)).toHaveValue('Ela é a irmã do vilão.');

  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await expect(ana.getByLabel(/Notas do mestre/)).toHaveCount(0);
});

test('GM group actions: EXP, rest and conditions for the selected characters', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Vitalidade base').fill('3');
  await ana.getByLabel('PV atuais').fill('5');
  await saved(ana);

  await gm.getByRole('link', { name: 'Ações' }).click();
  await expect(
    gm.getByRole('group', { name: 'Personagens selecionados' }).getByRole('checkbox'),
  ).not.toHaveCount(0);
  await gm.getByLabel('EXP', { exact: true }).fill('300');
  await gm.getByRole('button', { name: 'Dar EXP' }).click();
  await expect(gm.getByRole('region', { name: 'Resultado' })).toContainText('EXP +300');
  await expect(ana.getByLabel('Nível', { exact: true })).toHaveAttribute('placeholder', '2');

  await gm.getByRole('button', { name: 'Descanso longo' }).click();
  await expect(gm.getByRole('region', { name: 'Resultado' })).toContainText('PV ');
  await expect(ana.getByLabel('PV atuais')).toHaveValue(String(25 + 8 * 2));

  await gm.getByLabel('Status').selectOption('medo');
  await gm.getByRole('button', { name: 'Aplicar condição' }).click();
  await ana.getByRole('tab', { name: 'Combate', exact: true }).click();
  await expect(ana.getByRole('list', { name: 'Condições ativas' })).toContainText('Medo');
});

test('only the GM changes level, EXP and PR', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await gm.getByRole('link', { name: 'Ficha da Ana' }).click();
  await saved(ana);
  await saved(gm);

  const level = ana.getByRole('textbox', { name: 'Nível', exact: true });
  const gmLevel = gm.getByRole('textbox', { name: 'Nível', exact: true });
  await expect(level).toHaveAttribute('readonly', '');
  await expect(level).toHaveAttribute('title', /Só o mestre/);
  await gmLevel.fill('4');
  await gmLevel.blur();
  await expect(level).toHaveValue('4');

  await ana.getByRole('tab', { name: 'Informações' }).click();
  await gm.getByRole('tab', { name: 'Informações' }).click();
  await expect(ana.getByLabel('EXP', { exact: true })).toHaveAttribute('readonly', '');
  await gm.getByLabel('EXP', { exact: true }).fill('250');
  await gm.getByLabel('EXP', { exact: true }).blur();
  await expect(ana.getByLabel('EXP', { exact: true })).toHaveValue('250');

  const pr = ana.getByLabel('PR (Pontos de Recurso)');
  await expect(pr).toHaveAttribute('readonly', '');
  await expect(ana.getByLabel('PR / Bloco')).toHaveAttribute('readonly', '');
  await gm.getByLabel('PR (Pontos de Recurso)').fill('40');
  await gm.getByLabel('PR (Pontos de Recurso)').blur();
  await expect(pr).toHaveValue('40');
  await saved(ana);
});

test('a sheet goes out and back in as JSON; the GM downloads a full backup', async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  const gm = await login(browser, E2E_USERS.gm);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Personagem').fill('Akira Kurusu');
  await ana.getByLabel('Vitalidade base').fill('3');
  await saved(ana);

  // The player exports her sheet.
  const [download] = await Promise.all([
    ana.waitForEvent('download'),
    ana.getByRole('button', { name: 'Exportar ficha (JSON)' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^ficha-akira-kurusu-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file).toMatchObject({ formato: 'noites-ermas/ficha', personagem: 'Akira Kurusu' });
  expect(file.dados.ficha.combate.VIT.base).toBe(3);
  // Players can't import.
  await expect(ana.getByRole('button', { name: /Importar ficha/ })).toHaveCount(0);

  // Things change…
  await ana.getByLabel('Personagem').fill('Outro nome');
  await ana.getByLabel('Vitalidade base').fill('1');
  await saved(ana);

  // …and the GM brings the exported version back. Ana sees it live.
  await gm.goto(ana.url());
  await saved(gm);
  await gm.getByLabel('Arquivo da ficha').setInputFiles({
    name: 'ficha.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await gm.getByRole('dialog').getByRole('button', { name: 'Substituir' }).click();
  await expect(gm.getByText('Ficha importada de "Akira Kurusu".')).toBeVisible();
  await expect(ana.getByLabel('Personagem')).toHaveValue('Akira Kurusu');
  await expect(ana.getByLabel('Vitalidade base')).toHaveValue('3');

  // Full backup from the GM page.
  await gm.getByRole('link', { name: 'Backup' }).click();
  const [backup] = await Promise.all([
    gm.waitForEvent('download'),
    gm.getByRole('button', { name: 'Baixar backup (JSON)' }).click(),
  ]);
  const all = JSON.parse(readFileSync(await backup.path(), 'utf8'));
  expect(all.formato).toBe('noites-ermas/backup');
  const anaSheet = all.fichas.find((f: { personagem: string }) => f.personagem === 'Akira Kurusu');
  expect(anaSheet).toMatchObject({ dono: E2E_USERS.player.username });
  expect(Array.isArray(all.confidentes)).toBe(true);
  // What the table made beyond the sheets comes too.
  for (const key of ['npcs', 'handouts', 'atividadesSociais', 'midia', 'pastasDeMidia']) {
    expect(Array.isArray(all[key]), key).toBe(true);
  }
  expect(Object.keys(all.calendario)).toEqual(['estado', 'marcacoes', 'notas']);
  expect(Array.isArray(all.calendario.marcacoes) && Array.isArray(all.calendario.notas)).toBe(true);
  // Every compendium entry, even past the server's 1000 rows per request.
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const counted = await fetch(`${url}/rest/v1/compendium?select=id`, {
    method: 'HEAD',
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact' },
  });
  const total = Number(counted.headers.get('content-range')?.split('/')[1]);
  expect(all.compendio).toHaveLength(total);
  expect(new Set(all.compendio.map((c: { id: string }) => c.id)).size).toBe(total);

  // The same file brings a sheet back from the Backup page.
  await gm.getByLabel('Arquivo').setInputFiles(await backup.path());
  await gm.getByLabel('Colocar na ficha de').selectOption({ label: 'Akira Kurusu' });
  await gm.getByRole('button', { name: 'Importar e substituir' }).click();
  await gm.getByRole('alertdialog').getByRole('button', { name: 'Substituir' }).click();
  await expect(gm.getByText('Ficha "Akira Kurusu" importada')).toBeVisible();
});
