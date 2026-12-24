import { describe, expect, it } from 'vitest';
import { derive } from './derived';
import { emptyPersona, normalizeSheet, type Buff } from './schema';

const buff = (alvo: string, valor: number, ativo = true): Buff => ({
  id: `${alvo}${valor}`,
  nome: '',
  alvo,
  valor,
  ativo,
  duracao: null,
});

describe('derive with buffs', () => {
  it('sums active buffs into the attribute bonus and total', () => {
    const sheet = normalizeSheet({ ficha: { combate: { FOR: { base: 3 } } } });
    sheet.ficha.buffs = [buff('FOR', 2), buff('FOR', -1), buff('FOR', 5, false), buff('AGI', 1)];
    const d = derive(sheet);
    expect(d.attr.FOR).toMatchObject({ base: 3, buffs: 1, persona: 0, total: 4 });
    expect(d.attr.AGI.total).toBe(1);
    expect(d.buffTotals).toEqual({ FOR: 1, AGI: 1 });
  });

  it('adds buffs, Persona and base together, and buffs affect derived values', () => {
    const sheet = normalizeSheet({ ficha: { combate: { VIT: { base: 2 } } } });
    sheet.personas = [
      { ...emptyPersona(), bonusCombate: { ...emptyPersona().bonusCombate, VIT: 1 } },
    ];
    sheet.ficha.personaAtiva = 0;
    sheet.ficha.buffs = [buff('VIT', 1)];
    const d = derive(sheet);
    expect(d.attr.VIT.total).toBe(4);
    expect(d.pvMaxAuto).toBe(25 + (5 + 4) * 1);
  });

  it('social buffs raise the Grau, not the points', () => {
    const sheet = normalizeSheet({ ficha: { social: { charme: { pontos: 5 } } } });
    sheet.ficha.buffs = [buff('charme', 1)];
    expect(derive(sheet).social.charme).toMatchObject({
      points: 5,
      total: 5,
      baseTier: 1,
      buffs: 1,
      tier: 2,
    });
  });

  it('additional social points count for the Grau but not for the level-up distribution', () => {
    const sheet = normalizeSheet({
      ficha: { social: { charme: { pontos: 3, adicionais: 2 } } },
    });
    const d = derive(sheet);
    expect(d.social.charme).toMatchObject({ base: 3, extra: 2, points: 5, total: 5 });
    expect(d.points.socialSpent).toBe(3);
  });

  it('fixed increases count with the buffs (combat) and as bonus points (social)', () => {
    const sheet = normalizeSheet({
      ficha: {
        combate: { FOR: { base: 2 } },
        social: { charme: { pontos: 3, adicionais: 1 } },
        aumentos: [
          { id: 'a', origem: 'Treino', alvo: 'FOR', valor: 1 },
          { id: 'b', origem: 'Anel', alvo: 'charme', valor: 2 },
        ],
      },
    });
    const d = derive(sheet);
    expect(d.attr.FOR).toMatchObject({ base: 2, buffs: 1, total: 3 });
    expect(d.social.charme).toMatchObject({ base: 3, bonus: 3, total: 6 });
    expect(d.points.socialSpent).toBe(3);
  });

  it('Persona social bonuses still add points', () => {
    const sheet = normalizeSheet({ ficha: { social: { charme: { pontos: 3 } } } });
    sheet.personas = [
      { ...emptyPersona(), bonusSocial: { ...emptyPersona().bonusSocial, charme: 4 } },
    ];
    sheet.ficha.personaAtiva = 0;
    expect(derive(sheet).social.charme).toMatchObject({ total: 7, baseTier: 1, tier: 1 });
  });

  it('caps the Grau between 0 and V', () => {
    const sheet = normalizeSheet({
      ficha: { social: { charme: { pontos: 80 }, coragem: { pontos: 0 } } },
    });
    sheet.ficha.buffs = [buff('charme', 2), buff('coragem', -1)];
    const d = derive(sheet);
    expect(d.social.charme.tier).toBe(5);
    expect(d.social.coragem.tier).toBe(0);
  });

  it('ignores buffs with unknown targets or no value', () => {
    const sheet = normalizeSheet({});
    sheet.ficha.buffs = [buff('futuro', 3), { ...buff('FOR', 1), valor: null }];
    expect(derive(sheet).attr.FOR.total).toBe(0);
  });
});

describe('dice formatting', () => {
  it('never shows negative dice pools and formats modifiers', async () => {
    const { pool, withModifier } = await import('./derived');
    expect(pool(-1)).toBe('0d6');
    expect(pool(3)).toBe('3d6');
    expect(withModifier('1d12', 2)).toBe('1d12 + 2');
    expect(withModifier('1d12', -1)).toBe('1d12 − 1');
    expect(withModifier('1d12', 0)).toBe('1d12');
  });
});

describe('phase 3 rules', () => {
  const st = (key: string) => ({ id: key, key, nome: key, ativo: true, rodadas: null });

  it('levels up automatically from EXP, unless the level was set by hand', () => {
    const sheet = normalizeSheet({ informacoes: { progresso: { exp: 4500 } } });
    expect(derive(sheet)).toMatchObject({ level: 6, levelFromExp: 6, levelIsManual: false });
    sheet.ficha.identidade.nivel = 2;
    expect(derive(sheet)).toMatchObject({ level: 2, levelIsManual: true });
  });

  it('knows how many points should be spent by this level', () => {
    const sheet = normalizeSheet({ informacoes: { progresso: { exp: 4500 } } });
    const d = derive(sheet);
    expect(d.points).toEqual({
      combatExpected: 18 + 2,
      combatSpent: 0,
      socialExpected: 7 + 7,
      socialSpent: 0,
      feats: 3,
    });
  });

  it('warns about unspent points and creation limits', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { FOR: { base: 6 }, TEC: { base: 3 } } },
    });
    const w = derive(sheet).warnings;
    expect(w.some((x) => x.includes('Força 6'))).toBe(true);
    expect(w.some((x) => x.includes('Faltam distribuir 9 ponto(s) de combate'))).toBe(true);
  });

  it('applies Disciplina I (+10 PV, +1 Energia) and Disciplina II (+2 RD with armor)', () => {
    const sheet = normalizeSheet({
      ficha: {
        combate: { VIT: { base: 3 } },
        social: { disciplina: { pontos: 15 } },
        vitais: { reducaoDano: 1 },
        equipamento: { armadura: { nome: 'Colete' } },
      },
    });
    const d = derive(sheet);
    expect(d.pvMaxAuto).toBe(25 + (5 + 3) * 1 + 10);
    expect(d.energiaMaxAuto).toBe(3 + 0 + 1);
    expect(d.reducaoDano).toBe(3);
  });

  it('gives the social title for the current Grau', () => {
    const sheet = normalizeSheet({ ficha: { social: { coragem: { pontos: 80 } } } });
    expect(derive(sheet).social.coragem.title).toBe('Fodão');
  });

  it('penalizes VIT and AGI for negative Energy', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { VIT: { base: 2 }, AGI: { base: 3 } }, vitais: { energiaAtual: -4 } },
    });
    const d = derive(sheet);
    expect(d.energyPenalty).toBe(2);
    expect(d.attr.VIT.total).toBe(0);
    expect(d.attr.AGI.total).toBe(1);
    expect(d.passedOut).toBe(true);
  });

  it('applies status effects to dice and movement', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { TEC: { base: 3 }, AGI: { base: 4 } }, vitais: { pvAtual: 30 } },
    });
    sheet.ficha.status = [st('medo'), st('lento'), st('veneno')];
    const d = derive(sheet);
    expect(d.esquiva).toEqual({ count: 4, die: 'd4', blocked: false });
    expect(d.acerto).toEqual({ count: 3, die: 'd4', blocked: false });
    expect(d.movimento).toBe(Math.floor(7 * 0.5));
    expect(d.danoPorTurno).toBe(Math.ceil(d.pvMax * 0.2));

    sheet.ficha.status = [st('choque'), st('derrubado')];
    expect(derive(sheet).esquiva).toMatchObject({ blocked: true, count: 4, die: 'd2' });
  });

  it('ignores inactive or unknown statuses', () => {
    const sheet = normalizeSheet({ ficha: { combate: { AGI: { base: 4 } } } });
    sheet.ficha.status = [{ ...st('medo'), ativo: false }, st('nao-existe')];
    expect(derive(sheet).esquiva.die).toBe('d6');
  });

  it('computes work pay from the job skill Grau, and academic welfare without a job', () => {
    const sheet = normalizeSheet({
      ficha: { social: { charme: { pontos: 30 } } },
      informacoes: {
        progresso: { trabalho: 'Café', pericia: 'charme', blocos: { seg: 2, ter: 2 } },
      },
    });
    const w = derive(sheet).work;
    expect(w).toMatchObject({ skill: 'charme', rateAuto: 2, rate: 2, blocks: 4, weekly: 8 });
    expect(w.welfare).toBeNull();

    sheet.informacoes.progresso.trabalho = '';
    expect(derive(sheet).work.welfare).toBe(1.25);
  });

  it('adds buffs to PV máx., Redução de dano, Iniciativa and Movimento', () => {
    const sheet = normalizeSheet({ ficha: { combate: { AGI: { base: 2 } } } });
    sheet.ficha.buffs = [
      buff('pvMax', 5),
      buff('reducaoDano', 2),
      buff('iniciativa', 1),
      buff('movimento', 2),
    ];
    const d = derive(sheet);
    expect(d.pvMaxAuto).toBe(25 + 5 + 5);
    expect(d.reducaoDano).toBe(2);
    expect(d.iniciativa).toBe(3);
    expect(d.movimento).toBe(7);
  });
});

describe('derive with equipment', () => {
  const equipped = (
    equipamento: Record<string, unknown>,
    combate = { VIT: { base: 3 }, FOR: { base: 2 } },
  ) => derive(normalizeSheet({ ficha: { combate, equipamento } }));

  it('armor damage reduction comes from its formula', () => {
    const d = equipped({ armadura: { nome: 'Jaqueta Reforçada', reducao: 'VIT + 2', efeito: '' } });
    expect(d.reducaoDano).toBe(5);
    expect(d.reducaoDanoParts).toContainEqual({ source: 'Armadura: Jaqueta Reforçada', value: 5 });
  });

  it('bonuses from the weapon, armor and accessory', () => {
    const d = equipped({
      arma: { nome: 'Balmung', dano: 'FORd12+5', alcance: '1', efeito: '+3 VIT' },
      armadura: { nome: 'Uniforme', reducao: '1', efeito: '+2 Pts. Charme +2 Pts. Coragem' },
      acessorio: { nome: 'Máscara', efeito: '+10 PV' },
    });
    expect(d.attr.VIT.total).toBe(6);
    // Shown in the sheet's "bônus" box with the buffs, not as a separate effect.
    expect(d.attr.VIT).toMatchObject({ buffs: 3, other: 0 });
    expect(d.social.charme.total).toBe(2);
    expect(d.pvMaxParts).toContainEqual({ source: 'Acessório: Máscara', value: 10 });
    expect(d.danoArma).toEqual({ terms: [{ n: 2, sides: 12, sign: 1 }], modifier: 5 });
  });

  it('too heavy: no reduction, movement 1, a warning', () => {
    const d = equipped({
      armadura: {
        nome: 'Armadura Decorativa',
        reducao: 'VIT + 5',
        efeito: 'Requer 5 FOR para ser utilizada',
      },
    });
    expect(d.armaduraPesada).toBe(true);
    expect(d.reducaoDano).toBe(0);
    expect(d.movimento).toBe(1);
    expect(d.warnings.some((w) => w.includes('requer 5 FOR'))).toBe(true);
  });
});

describe('derive on NPC sheets', () => {
  it('takes the Grau set by the GM, with buffs on top', () => {
    const sheet = normalizeSheet({ ficha: { social: { charme: { grau: 3 } } } });
    sheet.ficha.buffs = [buff('charme', 1)];
    const d = derive(sheet, undefined, { npc: true });
    expect(d.social.charme).toMatchObject({ baseTier: 3, buffs: 1, tier: 4 });
  });

  it('falls back to the points until a Grau is set (a converted player sheet)', () => {
    const sheet = normalizeSheet({ ficha: { social: { empatia: { pontos: 40 } } } });
    const npc = derive(sheet, undefined, { npc: true });
    expect(npc.social.empatia.tier).toBe(derive(sheet).social.empatia.tier);
  });

  it('ignores the Grau on player sheets and keeps it within 0–V', () => {
    const sheet = normalizeSheet({ ficha: { social: { coragem: { grau: 9 } } } });
    expect(derive(sheet).social.coragem.tier).toBe(0);
    expect(derive(sheet, undefined, { npc: true }).social.coragem.tier).toBe(5);
  });

  it('warns about nothing to distribute', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { FOR: { base: 9 } }, social: { charme: { pontos: 3 } } },
    });
    expect(derive(sheet).warnings.length).toBeGreaterThan(0);
    expect(derive(sheet, undefined, { npc: true }).warnings).toEqual([]);
  });
});
