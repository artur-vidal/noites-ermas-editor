import { describe, expect, it } from 'vitest';
import { CLASS_DEFS, classDef, naviPercepcao, oraculo, plumaSlots } from '../../rules/classes';
import { resetPatches, spendUsePatch, usesLeft } from './classUses';
import { derive } from './derived';
import { emptyPersona, normalizeSheet } from './schema';

const def = (cls: string, id: string) => classDef(cls)!.uses.find((u) => u.id === id)!;

describe('class uses', () => {
  it('spends and gives back uses within the limit', () => {
    const sheet = normalizeSheet({ ficha: { identidade: { classe: 'Devil Summoner' } } });
    const overclock = def('Devil Summoner', 'overclock');
    expect(usesLeft(sheet, overclock, 1)).toBe(1);
    const p = spendUsePatch(sheet, overclock, 1, 1);
    expect(p).toEqual({
      path: ['ficha', 'classe', 'usos', 'overclock'],
      value: { usados: 1, nivel: 1 },
    });
    sheet.ficha.classe.usos.overclock = { usados: 1, nivel: 1 };
    expect(usesLeft(sheet, overclock, 1)).toBe(0);
    expect(spendUsePatch(sheet, overclock, 1, 1).value).toEqual({ usados: 1, nivel: 1 });
  });

  it('"por nível" uses come back when the level changes', () => {
    const sheet = normalizeSheet({ ficha: { identidade: { classe: 'Usuário Artificial' } } });
    sheet.ficha.classe.usos.instabilidade = { usados: 2, nivel: 3 };
    const u = def('Usuário Artificial', 'instabilidade');
    expect(usesLeft(sheet, u, 3)).toBe(0);
    expect(usesLeft(sheet, u, 4)).toBe(2);
  });
});

describe('GM resets', () => {
  it('"Fim de combate" restores per-combat uses only', () => {
    const sheet = normalizeSheet({ ficha: { identidade: { classe: 'Devil Summoner' } } });
    sheet.ficha.classe.usos = {
      overclock: { usados: 1, nivel: 1 },
      grandesLordes: { usados: 1, nivel: 1 },
    };
    const patches = resetPatches(sheet, 'combate', derive(sheet));
    expect(patches).toEqual([
      { path: ['ficha', 'classe', 'usos', 'overclock'], value: { usados: 0, nivel: null } },
    ]);
  });

  it('"Novo dia" restores daily and combat uses, empties daily pools, refills luck', () => {
    const sheet = normalizeSheet({
      ficha: { identidade: { classe: 'Usuário Artificial' }, combate: { SOR: { base: 3 } } },
    });
    sheet.ficha.classe.reservas = { pma: 4 };
    const patches = resetPatches(sheet, 'dia', derive(sheet));
    expect(patches).toContainEqual({ path: ['ficha', 'classe', 'reservas', 'pma'], value: 0 });
    expect(patches).toContainEqual({ path: ['ficha', 'vitais', 'cargasSorte'], value: 3 });
  });
});

describe('class effects in derive', () => {
  it('Tocha: Pluma effects change PV, Energia, RD, attributes and social points', () => {
    const sheet = normalizeSheet({
      ficha: {
        identidade: { classe: 'Tocha' },
        combate: { VIT: { base: 2 } },
        classe: {
          pluma: [
            { key: 'pv', alvo: '' },
            { key: 'energia', alvo: '' },
            { key: 'rd', alvo: '' },
            { key: 'combate', alvo: 'FOR' },
            { key: 'social', alvo: 'charme' },
          ],
        },
      },
    });
    const d = derive(sheet);
    expect(d.pvMaxAuto).toBe(25 + 7 + 10);
    expect(d.energiaMaxAuto).toBe(2 + 2);
    expect(d.reducaoDano).toBe(2);
    expect(d.attr.FOR.total).toBe(1);
    expect(d.social.charme.total).toBe(4);
    expect(plumaSlots(10)).toBe(3);
  });

  it('Usuário Artificial: each Berserk bonus costs 10% of max PV', () => {
    const sheet = normalizeSheet({
      ficha: {
        identidade: { classe: 'Usuário Artificial' },
        combate: { VIT: { base: 5 } },
        classe: {
          berserk: [
            { key: 'combate', alvo: 'FOR,AGI' },
            { key: 'social', alvo: 'coragem' },
          ],
        },
      },
    });
    const d = derive(sheet);
    expect(d.pvMaxAuto).toBe(35 - Math.ceil(35 * 0.2));
    expect(d.attr.FOR.total).toBe(1);
    expect(d.attr.AGI.total).toBe(1);
    expect(d.social.coragem.tier).toBe(1);
  });

  it('Marebito: Banquete bonuses add up; Gula halves Energy when over the level', () => {
    const sheet = normalizeSheet({
      ficha: {
        identidade: { classe: 'Marebito' },
        combate: { VIT: { base: 4 } },
        classe: { banquete: [{ id: 'a', sombra: 'Pixie', nivel: 2, bonus: { MAG: 1 } }] },
      },
    });
    let d = derive(sheet);
    expect(d.attr.MAG.total).toBe(1);
    expect(d.classe.gula).toBe(true);
    expect(d.energiaMaxAuto).toBe(4 - 2);
    sheet.informacoes.progresso.exp = 300; // level 2: 2 ≤ 2, no Gula
    d = derive(sheet);
    expect(d.classe.gula).toBe(false);
  });

  it('Supressor: traded points move from social to combat expectations', () => {
    const sheet = normalizeSheet({
      ficha: { identidade: { classe: 'Supressor' }, classe: { trocas: 1 } },
      informacoes: { progresso: { exp: 900 } },
    });
    const d = derive(sheet);
    expect(d.points.combatExpected).toBe(18 + 1 + 1);
    expect(d.points.socialExpected).toBe(7 + 3 - 1);
    expect(d.classe.trocasPermitidas).toBe(2);
  });

  it('Devil Summoner stock grows with combat improvements; Mirage gets Encore Energy', () => {
    const ds = normalizeSheet({
      ficha: { identidade: { classe: 'Devil Summoner' } },
      informacoes: { progresso: { exp: 4500 } },
    });
    expect(derive(ds).classe.maxPersonas).toBe(3 + 2);
    const mm = normalizeSheet({
      ficha: { identidade: { classe: 'Mirage Master' } },
      informacoes: { progresso: { exp: 4500 } },
    });
    expect(derive(mm).energiaMaxParts).toContainEqual({ source: 'Encore', value: 2 });
  });

  it('warns about class limits (Navi types, Desconvidado initials, Nahobino spells)', () => {
    const navi = normalizeSheet({ ficha: { identidade: { classe: 'Navi' } } });
    navi.personas = [{ ...emptyPersona(), tipos: ['Fogo', 'Intel'] }];
    expect(derive(navi).warnings.some((w) => w.includes('Navi só usa'))).toBe(true);

    const dc = normalizeSheet({
      ficha: { identidade: { classe: 'Desconvidado (Carta-Coringa)' } },
    });
    dc.personas = [{ ...emptyPersona(), inicial: true, tipos: ['Fogo', 'Gelo', 'Vento'] }];
    expect(derive(dc).warnings.some((w) => w.includes('até 2 Tipos'))).toBe(true);

    expect(
      derive(normalizeSheet({ ficha: { identidade: { classe: 'Nahobino' } } })).classe.maxSpells,
    ).toBe(24);
  });
});

describe('class tables', () => {
  it('every class in the book list has a definition', () => {
    expect(CLASS_DEFS).toHaveLength(15);
  });

  it('Navi Percepção grows with the Persona level', () => {
    expect([1, 5, 10, 15].map(naviPercepcao)).toEqual([
      'Percepção',
      'Percepção Poderosa',
      'Percepção Absoluta',
      'Olhos de Prometeus',
    ]);
  });

  it('Oráculo reads the d100 table', () => {
    expect(oraculo(0, 3).texto).toContain('PV de todos os Usuários para 2');
    expect(oraculo(60, 4).texto).toContain('PNv × 10 = 40');
    expect(oraculo(99, 1).bom).toBe(true);
  });
});
