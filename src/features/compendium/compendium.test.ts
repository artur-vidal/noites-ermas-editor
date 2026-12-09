import { describe, expect, it } from 'vitest';
import {
  matchArcana,
  parseImportFile,
  parsePersonaBonus,
  skillName,
  toPersona,
  toArmor,
  toItem,
  toSpell,
  toWeapon,
  type CompendiumEntry,
} from './compendium';

// Made-up entries (the book's content never goes into the repo).
const spell: CompendiumEntry = {
  id: 'magia:x:raio-teste',
  kind: 'magia',
  nome: 'Raio Teste',
  fonte: 'Teste',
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
};

describe('compendium → sheet', () => {
  it('a spell goes into the deck with one use', () => {
    expect(toSpell(spell)).toEqual({
      nome: 'Raio Teste',
      grau: 'II',
      tipo: 'Raio',
      categoria: 'Mono, Raio (A)',
      alvo: '1 alvo dentro de 8 metros',
      efeito: 'Acerto: MAGd8 dano de Raio. Duração: Instantânea.',
      usosAtual: 1,
      usosMax: 1,
      reprimidas: null,
    });
  });

  it('a passive has no uses', () => {
    const p = toSpell({ ...spell, dados: { ...spell.dados, passiva: true } } as typeof spell);
    expect([p.usosAtual, p.usosMax]).toEqual([null, null]);
  });

  it('weapons, armor and inventory items', () => {
    const arma: CompendiumEntry = {
      id: 'arma:x:y',
      kind: 'arma',
      nome: 'Bastão',
      fonte: '',
      pagina: null,
      dados: { dano: 'FORd6 + 2', alcance: '1', extra: '+1 TEC' },
    };
    expect(toWeapon(arma)).toEqual({
      nome: 'Bastão',
      dano: 'FORd6 + 2',
      alcance: '1',
      efeito: '+1 TEC',
    });
    expect(toItem(arma)).toEqual({
      nome: 'Bastão',
      qtd: 1,
      efeito: 'Dano FORd6 + 2 · Alcance 1 · +1 TEC',
    });
    const armadura: CompendiumEntry = {
      id: 'armadura:x:z',
      kind: 'armadura',
      nome: 'Colete',
      fonte: '',
      pagina: null,
      dados: { reducao: 'VIT + 2', bonus: '+1 AGI' },
    };
    expect(toArmor(armadura)).toEqual({ nome: 'Colete', reducao: 'VIT + 2', efeito: '+1 AGI' });
  });
});

describe('import file', () => {
  it('accepts a list of entries', () => {
    expect(parseImportFile(JSON.stringify([spell]))).toHaveLength(1);
  });
  it('refuses anything else', () => {
    expect(() => parseImportFile('{}')).toThrow();
    expect(() => parseImportFile('[{"id":"x","nome":"y","kind":"nope"}]')).toThrow();
  });
});

describe('Personas from the bestiary', () => {
  const shadow = {
    id: 'persona:x:fada',
    kind: 'persona' as const,
    nome: 'Fada de Teste',
    fonte: 'Teste',
    pagina: 1,
    dados: {
      arcana: 'VI – Os Amantes',
      nivel: 2,
      pv: 40,
      bonus: '+2 MAG, +1 AGI',
      tipos: ['Raio', 'Cura', 'Inventado'],
      resistencias: { eletrico: 'Resiste', trevas: 'Fraco' },
      habilidadeNatural: 'Voar baixinho.',
      habilidades: [
        { nome: 'Raio Teste', texto: 'versão da Sombra', passiva: false },
        { nome: 'Pele Dura (P)', texto: 'Resiste a tudo.', passiva: true },
      ],
    },
  };

  it('maps arcana by numeral', () => {
    expect(matchArcana('VI – Os Amantes')).toBe('VI · Os Enamorados');
    expect(matchArcana('0 – O Tolo')).toBe('0 · O Louco');
    expect(matchArcana('Aeon')).toBe('Aeon');
  });

  it('becomes a Persona: types, resistances, bonuses, spells from the compendium', () => {
    const p = toPersona(
      shadow,
      [spell as Extract<CompendiumEntry, { kind: 'magia' }>],
      ['Raio', 'Cura'],
    );
    expect(p.nome).toBe('Fada de Teste');
    expect(p.arcana).toBe('VI · Os Enamorados');
    expect(p.nivel).toBe(2);
    expect(p.tipos).toEqual(['Raio', 'Cura']);
    expect(p.resistencias.eletrico).toBe('Resiste');
    expect(p.resistencias.trevas).toBe('Fraco');
    expect(p.bonusCombate.MAG).toBe(2);
    expect(p.bonusCombate.AGI).toBe(1);
    // The first skill is a compendium spell (full text); the passive keeps the bestiary text.
    expect(p.magias[0]).toMatchObject({ nome: 'Raio Teste', grau: 'II', usosMax: 1 });
    expect(p.magias[1]).toMatchObject({
      nome: 'Pele Dura',
      efeito: 'Resiste a tudo.',
      usosMax: null,
    });
  });

  it('skill names without the (P)', () => {
    expect(skillName('Pele Dura (P)')).toBe('Pele Dura');
    expect(parsePersonaBonus('+3 FOR, −1 TEC')).toEqual({ FOR: 3, TEC: -1 });
  });
});
