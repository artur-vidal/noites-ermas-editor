import { describe, expect, it } from 'vitest';
import { BOOK_STATUSES } from '../../rules/statuses';
import { derive } from '../sheet/derived';
import { emptySpell, normalizeSheet } from '../sheet/schema';
import { applyBuff, applyStatus, giveExp, givePr, longRest, shortRest } from './groupActions';

const fixed = (value: number) => () => value;

describe('group actions', () => {
  it('gives EXP and PR', () => {
    const sheet = normalizeSheet({ informacoes: { progresso: { exp: 100 } } });
    expect(giveExp(sheet, 250).patches).toEqual([
      { path: ['informacoes', 'progresso', 'exp'], value: 350 },
    ]);
    expect(givePr(sheet, 3).patches).toEqual([
      { path: ['informacoes', 'progresso', 'pr'], value: 8 },
    ]);
  });

  it('short rest rolls VITd6 PV and 1d6 Energia, capped at the maximums', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { VIT: { base: 3 } }, vitais: { pvAtual: 10, energiaAtual: 0 } },
    });
    const d = derive(sheet); // PV máx 33, Energia máx 3
    const r = shortRest(sheet, d, fixed(4));
    expect(r.patches).toEqual([
      { path: ['ficha', 'vitais', 'pvAtual'], value: 22 },
      { path: ['ficha', 'vitais', 'energiaAtual'], value: 3 },
    ]);
    expect(r.summary).toContain('3d6: 4, 4, 4');
  });

  it('long rest fills PV, adds max Energy and restores spell uses', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { VIT: { base: 3 } }, vitais: { pvAtual: 1, energiaAtual: -1 } },
    });
    sheet.personas[0]!.magias = [
      { ...emptySpell(), usosAtual: 0, usosMax: 2 },
      { ...emptySpell() },
    ];
    const r = longRest(sheet, derive(sheet));
    expect(r.patches).toEqual([
      { path: ['ficha', 'vitais', 'pvAtual'], value: 33 },
      { path: ['ficha', 'vitais', 'energiaAtual'], value: 2 },
      { path: ['personas', '0', 'magias', '0', 'usosAtual'], value: 2 },
    ]);
  });

  it('applies a buff or a status to a sheet', () => {
    const sheet = normalizeSheet({});
    const b = applyBuff(sheet, 'FOR', 2, 'Tarukaja', 3);
    expect((b.patches[0]!.value as unknown[])[0]).toMatchObject({
      alvo: 'FOR',
      valor: 2,
      duracao: 3,
      ativo: true,
    });
    const s = applyStatus(
      sheet,
      BOOK_STATUSES.find((x) => x.key === 'medo')!,
      null,
    );
    expect((s.patches[0]!.value as unknown[])[0]).toMatchObject({
      key: 'medo',
      nome: 'Medo',
      ativo: true,
    });
  });
});
