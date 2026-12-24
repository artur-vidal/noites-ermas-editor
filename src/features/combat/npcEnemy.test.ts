import { describe, expect, it } from 'vitest';
import { emptyPersona } from '../sheet/schema';
import { enemyFromNpcSheet } from './npcEnemy';

describe('an NPC sheet as a combat enemy', () => {
  it('takes totals, full PV, level and the active Persona', () => {
    const persona = {
      ...emptyPersona(),
      nome: 'Pixie',
      tipos: ['Vento'],
      habilidadeNatural: 'Voa baixo',
      resistencias: { ...emptyPersona().resistencias, eletrico: 'Fraco' },
      magias: [
        {
          nome: 'Zio',
          grau: '',
          tipo: 'Elétrico',
          categoria: '',
          alvo: '1',
          efeito: '1d6',
          usosAtual: null,
          usosMax: null,
          reprimidas: null,
        },
      ],
    };
    const e = enemyFromNpcSheet(
      {
        id: 's1',
        name: 'Ficha',
        data: {
          ficha: {
            identidade: { personagem: 'Bandido', nivel: 3 },
            combate: { AGI: { base: 2 }, VIT: { base: 3 } },
            buffs: [{ id: 'x', nome: '', alvo: 'AGI', valor: 1, ativo: true, duracao: null }],
            vitais: { pvAtual: 1 },
            personaAtiva: 0,
          },
          personas: [persona],
        },
      },
      [],
    );
    expect(e.name).toBe('Bandido');
    expect(e.nivel).toBe(3);
    expect(e.agi).toBe(3);
    expect(e.ficha.atributos.AGI).toBe(3);
    // Every copy starts at full PV, whatever the sheet's current PV is.
    expect(e.hp).toBeGreaterThan(1);
    expect(e.ficha.tipos).toEqual(['Vento']);
    expect(e.ficha.resistencias).toEqual({ eletrico: 'Fraco' });
    expect(e.ficha.habilidades).toEqual([
      { nome: 'Habilidade natural', texto: 'Voa baixo' },
      { nome: 'Zio', texto: 'Elétrico · alvo: 1 · 1d6' },
    ]);
    expect(e.ficha.fichaNpc).toBe('s1');
  });

  it('falls back to the sheet name and no Persona', () => {
    const e = enemyFromNpcSheet({ id: 's2', name: 'Guarda', data: {} }, []);
    expect(e.name).toBe('Guarda');
    expect(e.ficha.habilidades).toEqual([]);
    expect(e.ficha.resistencias).toEqual({});
  });
});
