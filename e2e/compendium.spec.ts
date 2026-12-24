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

// Made-up entries: the book's content never goes into the repo or the tests.
const ENTRIES = [
  {
    id: 'magia:e2e:raio-de-teste',
    kind: 'magia',
    nome: 'Raio de Teste',
    fonte: 'E2E',
    pagina: 1,
    dados: {
      tipo: 'Raio',
      tier: 'II',
      categorias: 'Mono, Raio (A)',
      alcance: '1 alvo dentro de 8 metros',
      duracao: 'Instantânea',
      efeito: 'Acerto: MAGd8 dano de Raio.',
      passiva: false,
    },
    busca: 'raio de teste raio mono',
  },
  {
    id: 'arma:e2e:lamina-de-teste',
    kind: 'arma',
    nome: 'Lâmina de Teste',
    fonte: 'E2E',
    pagina: 1,
    dados: { categoria: 'Espada', dano: 'FORd8 + 2', alcance: '1', extra: '+1 TEC' },
    busca: 'lamina de teste espada',
  },
  {
    id: 'armadura:e2e:colete-de-teste',
    kind: 'armadura',
    nome: 'Colete de Teste',
    fonte: 'E2E',
    pagina: 1,
    dados: { reducao: 'VIT + 2', bonus: '+1 AGI' },
    busca: 'colete de teste',
  },
  {
    id: 'persona:e2e:fada-de-teste',
    kind: 'persona',
    nome: 'Fada de Teste',
    fonte: 'E2E',
    pagina: 1,
    dados: {
      arcana: 'VI – Os Amantes',
      nivel: 2,
      pv: 40,
      tipos: ['Raio', 'Cura'],
      tipo: 'Raio / Cura',
      atributos: { FOR: 1, MAG: 3, TEC: 2, AGI: 5, VIT: 2, SOR: 3 },
      resistencias: { eletrico: 'Resiste', trevas: 'Fraco' },
      habilidadeNatural: 'Voar baixinho.',
      habilidades: [
        { nome: 'Raio de Teste', texto: 'versão da Sombra', passiva: false },
        { nome: 'Pele Dura (P)', texto: 'Resiste a quase tudo.', passiva: true },
      ],
    },
    busca: 'fada de teste raio cura',
  },
  {
    id: 'item:e2e:pocao-de-teste',
    kind: 'item',
    nome: 'Poção de Teste',
    fonte: 'E2E',
    pagina: 1,
    dados: { secao: 'PV', efeito: 'Recupera 10 PV, 1 aliado', custo: '1 PR' },
    busca: 'pocao de teste recupera',
  },
];

test.beforeEach(async () => {
  await resetPlayerSheet();
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const res = await fetch(`${url}/rest/v1/compendium`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify(ENTRIES),
  });
  if (!res.ok) throw new Error(await res.text());
});

const saved = (page: Page) => expect(page.getByRole('status').first()).toHaveText('salvo');

async function pick(page: Page, opener: string, search: string, action: RegExp) {
  await page.getByRole('button', { name: opener, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Buscar').fill(search);
  await dialog.getByRole('button', { name: action }).click();
}

test('a player equips from the compendium: damage roll and armor reduction are automatic', async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByLabel('Força base').fill('3');
  await ana.getByLabel('Vitalidade base').fill('2');

  // Weapon: fields filled, its +1 TEC applied, damage rolled from FORd8 + 2.
  await pick(ana, 'Arma', 'lâmina teste', /^Equipar: Lâmina de Teste/);
  await expect(ana.getByLabel('Arma', { exact: true })).toHaveValue('Lâmina de Teste');
  await expect(ana.getByLabel('Técnica total')).toHaveText('1');
  await ana.getByRole('button', { name: 'Rolar dano: 3d8 + 2' }).click();
  const latest = ana
    .getByRole('region', { name: 'Histórico de rolagens' })
    .locator('.roll-card')
    .first();
  await expect(latest).toContainText('Dano');
  const total = Number(await latest.locator('.roll-total').textContent());
  expect(total).toBeGreaterThanOrEqual(5);
  expect(total).toBeLessThanOrEqual(26);
  await ana.getByRole('button', { name: 'Fechar dados' }).click();

  // Armor: VIT + 2 = 4 damage reduction, +1 AGI.
  await pick(ana, 'Armadura', 'colete', /^Vestir: Colete de Teste/);
  await expect(ana.getByText(/Armadura: 4 de redução de dano/)).toBeVisible();
  await expect(ana.getByLabel('Agilidade total')).toHaveText('1');

  // Persona spell from the compendium.
  await ana.getByRole('tab', { name: 'Persona', exact: true }).click();
  await pick(ana, 'Magia do compêndio', 'raio de teste', /^Adicionar: Raio de Teste/);
  await ana.keyboard.press('Escape');
  await expect(ana.getByLabel('Magia 1', { exact: true })).toHaveValue('Raio de Teste');
  await expect(ana.getByLabel('Grau').first()).toHaveValue('II');
  await expect(ana.getByLabel('Usos atuais')).toHaveValue('1');

  // Inventory item keeps its effect.
  await ana.getByRole('tab', { name: 'Informações' }).click();
  await ana.getByRole('tab', { name: 'Inventário' }).click();
  await pick(ana, 'Item do compêndio', 'poção', /^Adicionar: Poção de Teste/);
  await ana.keyboard.press('Escape');
  await expect(ana.getByLabel('Item 1', { exact: true })).toHaveValue('Poção de Teste');
  await expect(ana.getByLabel('Efeito do item 1')).toHaveValue('Recupera 10 PV, 1 aliado');
  await saved(ana);
});

test('everyone can browse the compendium page', async ({ browser }) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Compêndio', exact: true }).click();
  await ana.getByLabel('Buscar').fill('raio de teste');
  await ana.getByRole('button', { name: /Raio de Teste/ }).click();
  await expect(ana.getByText('Acerto: MAGd8 dano de Raio.')).toBeVisible();
  // Players don't get the import tool.
  await expect(ana.getByText('Importar compêndio')).toBeHidden();
});

test('the compendium shows 30 entries per page', async ({ browser }) => {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const many = Array.from({ length: 35 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return {
      id: `item:e2e:paginado-${n}`,
      kind: 'item',
      nome: `Paginado ${n}`,
      fonte: 'E2E',
      dados: { secao: 'Consumíveis', efeito: 'Nada.' },
      busca: `paginado ${n}`,
    };
  });
  const res = await fetch(`${url}/rest/v1/compendium`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify(many),
  });
  if (!res.ok) throw new Error(await res.text());

  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Compêndio', exact: true }).click();
  await ana.getByRole('tab', { name: 'Itens' }).click();
  await ana.getByLabel('Buscar').fill('paginado');
  const items = ana.getByRole('list', { name: 'Resultados' }).getByRole('listitem');
  const pager = ana.getByRole('navigation', { name: 'Páginas' });
  await expect(pager).toContainText('de 2 · 1–30 de 35');
  await expect(pager.getByLabel('Página atual')).toHaveValue('1');
  await expect(items).toHaveCount(30);
  await expect(pager.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await pager.getByRole('button', { name: 'Próxima' }).click();
  await expect(pager).toContainText('de 2 · 31–35 de 35');
  await expect(items).toHaveCount(5);
  // Typing a page goes there; out of range is clamped.
  await pager.getByLabel('Página atual').fill('-3');
  await pager.getByLabel('Página atual').press('Enter');
  await expect(pager.getByLabel('Página atual')).toHaveValue('1');
  await pager.getByLabel('Página atual').fill('9');
  await pager.getByLabel('Página atual').press('Enter');
  await expect(pager.getByLabel('Página atual')).toHaveValue('2');
  await expect(ana.getByRole('button', { name: /Paginado 35/ })).toBeVisible();
  // A new search starts again from the first page.
  await ana.getByLabel('Buscar').fill('paginado 0');
  await expect(items).toHaveCount(12); // 01–09, 10, 20 and 30
  await expect(pager).toBeHidden();
});

test('the GM imports a compendium file in the app', async ({ browser }) => {
  const gm = await login(browser, E2E_USERS.gm);
  await gm.getByRole('link', { name: 'Compêndio', exact: true }).click();
  const file = [
    {
      id: 'acessorio:e2e:anel-importado',
      kind: 'acessorio',
      nome: 'Anel Importado',
      fonte: 'E2E',
      pagina: 2,
      dados: { secao: 'Acessórios', efeito: '+1 SOR', custo: '1 PR', raridade: '1d4' },
    },
  ];
  // A one-entry file: keep the rest of the compendium.
  await gm.getByLabel('Substituir tudo').uncheck();
  await gm.locator('input[type=file]').setInputFiles({
    name: 'compendium.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await gm.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(gm.getByRole('status').filter({ hasText: '1 entradas importadas' })).toBeVisible();
  await gm.getByRole('tab', { name: 'Acessórios' }).click();
  await gm.getByLabel('Buscar').fill('anel importado');
  await expect(gm.getByRole('button', { name: /Anel Importado/ })).toBeVisible();
});

test('a Persona from the compendium, and a Shadow from the bestiary in combat', async ({
  browser,
}) => {
  const ana = await login(browser, E2E_USERS.player);
  await ana.getByRole('link', { name: 'Minha ficha' }).click();
  await saved(ana);
  await ana.getByRole('tab', { name: 'Persona', exact: true }).click();
  await pick(ana, 'Persona do compêndio', 'fada', /^Adicionar: Fada de Teste/);
  await expect(ana.getByLabel('Nome', { exact: true })).toHaveValue('Fada de Teste');
  // Its skill that exists in the compendium came in as the full spell.
  await expect(ana.getByLabel('Magia 1', { exact: true })).toHaveValue('Raio de Teste');
  await expect(ana.getByLabel('Grau').first()).toHaveValue('II');
  await expect(ana.getByLabel('Magia 2', { exact: true })).toHaveValue('Pele Dura');
  await saved(ana);

  // GM: the bestiary fills the enemy form; the enemy keeps its sheet.
  const gm = await login(browser, E2E_USERS.gm);
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  await fetch(`${url}/rest/v1/combat_entries?id=not.is.null`, { method: 'DELETE', headers });
  await gm.getByRole('link', { name: 'Combate', exact: true }).click();
  await pick(gm, 'Do bestiário', 'fada', /^Usar: Fada de Teste/);
  const form = gm.locator('form.combat-enemy-form');
  await expect(form.getByLabel('PV')).toHaveValue('40');
  await expect(form.getByLabel('AGI')).toHaveValue('5');
  await form.getByRole('button', { name: 'Adicionar' }).click();
  const row = gm.getByRole('listitem', { name: 'Fada de Teste' });
  // A click on the line shows the bestiary sheet in the side panel.
  await row.getByRole('button', { name: 'Mostrar Fada de Teste no painel' }).click();
  const sheet = gm.getByRole('complementary', { name: 'Painel de Fada de Teste' });
  await expect(sheet).toContainText('Fraco: Trevas');
  await expect(sheet).toContainText('Pele Dura (P)');
});

test('the GM adds a weapon to the compendium; players find it; the GM removes it', async ({
  browser,
}) => {
  const gm = await login(browser, E2E_USERS.gm);
  const ana = await login(browser, E2E_USERS.player);
  await gm.getByRole('link', { name: 'Compêndio', exact: true }).click();
  await gm.getByRole('tab', { name: /^Armas/ }).click();
  await gm.getByRole('button', { name: 'Nova arma' }).click();
  const form = gm.getByRole('form', { name: 'Nova arma' });
  await form.getByLabel('Nome', { exact: true }).fill('Lança da Mesa');
  await form.getByLabel('Categoria').selectOption('Arma Longa');
  await form.getByLabel('Dano').fill('FORd8');
  // New entries start hidden; this one goes straight to the players.
  await form.getByLabel(/Adicionar oculta/).uncheck();
  await form.getByRole('button', { name: 'Salvar no compêndio' }).click();
  await expect(gm.getByRole('complementary', { name: 'Entrada aberta' })).toContainText(
    'Lança da Mesa',
  );

  await ana.getByRole('link', { name: 'Compêndio', exact: true }).click();
  await ana.getByRole('tab', { name: /^Armas/ }).click();
  await ana.getByLabel('Buscar').fill('lança da mesa');
  await ana.getByRole('button', { name: /Lança da Mesa/ }).click();
  await expect(ana.getByText('FORd8').first()).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Nova arma' })).toHaveCount(0);

  await gm.getByRole('button', { name: 'Apagar do compêndio' }).click();
  await gm.getByRole('alertdialog').getByRole('button', { name: 'Apagar' }).click();
  await gm.getByLabel('Buscar').fill('lança da mesa');
  await expect(gm.getByText('Nada encontrado.')).toBeVisible();
});
