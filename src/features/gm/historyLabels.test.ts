import { describe, expect, it } from 'vitest';
import { pathLabel, valueLabel } from './historyLabels';

describe('history labels', () => {
  it.each([
    [['ficha', 'vitais', 'pvAtual'], 'PV atual'],
    [['ficha', 'identidade', 'personagem'], 'Nome do personagem'],
    [['ficha', 'combate', 'VIT', 'base'], 'Vitalidade › base'],
    [['ficha', 'social', 'charme', 'pontos'], 'Charme › pontos'],
    [['personas', '0', 'magias', '1', 'nome'], 'Persona 1 › Magia 2 › nome'],
    [['informacoes', 'progresso', 'exp'], 'EXP'],
    [['informacoes', 'inventario', 'itens', '2', 'qtd'], 'Inventário 3 › quantidade'],
    [['informacoes', 'biografia', 'medos'], 'Biografia › Medos'],
    [['algo', 'novo'], 'algo › novo'],
    [['ficha', 'status'], 'Condições'],
    [['personas', '0', 'resistencias', 'status'], 'Persona 1 › Resistência › Status'],
  ])('%j → %s', (path, label) => {
    expect(pathLabel(path)).toBe(label);
  });

  it('formats values', () => {
    expect(valueLabel(null)).toBe('—');
    expect(valueLabel(true)).toBe('sim');
    expect(valueLabel([1, 2])).toBe('2 item(ns)');
    expect(valueLabel('x'.repeat(90))).toHaveLength(81);
  });
});
