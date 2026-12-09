import { describe, expect, it } from 'vitest';
import {
  parseImportFile,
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
