import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  fileName,
  readSheetImport,
  replaceSheetPatches,
  sheetFile,
} from './exportJson';

const row = { id: 'c1', name: 'Akira', data: { ficha: { identidade: { personagem: 'Akira' } } } };

describe('sheet JSON files', () => {
  it('round-trips a sheet', () => {
    const file = sheetFile(row, new Date('2026-12-08T12:00:00Z'));
    expect(file).toMatchObject({ formato: 'noites-ermas/ficha', versao: 1, id: 'c1' });
    const back = readSheetImport(JSON.stringify(file), 'c1');
    expect(back).toEqual({ personagem: 'Akira', dados: row.data, sameSheet: true });
    expect(readSheetImport(JSON.stringify(file), 'other').sameSheet).toBe(false);
  });

  it('imports a sheet from a full backup by id', () => {
    const backup = { formato: BACKUP_FORMAT, versao: 1, fichas: [sheetFile(row)] };
    expect(readSheetImport(JSON.stringify(backup), 'c1').dados).toEqual(row.data);
    expect(() => readSheetImport(JSON.stringify(backup), 'c2')).toThrow(/não tem esta ficha/);
  });

  it('refuses files that are not ours, broken or from a newer version', () => {
    expect(() => readSheetImport('{nope', 'c1')).toThrow(/JSON válido/);
    expect(() => readSheetImport('{"a":1}', 'c1')).toThrow(/desconhecido/);
    expect(() => readSheetImport(JSON.stringify({ ...sheetFile(row), versao: 99 }), 'c1')).toThrow(
      /mais nova/,
    );
  });

  it('replaces every section, clearing the ones the file lacks', () => {
    const patches = replaceSheetPatches(
      { ficha: { a: 1 }, personas: [1], informacoes: {} },
      { ficha: { b: 2 }, informacoes: { x: 1 } },
    );
    expect(patches).toEqual([
      { path: ['ficha'], value: { b: 2 } },
      { path: ['informacoes'], value: { x: 1 } },
      { path: ['personas'], value: null },
    ]);
  });

  it('names files readably', () => {
    expect(fileName('ficha', 'Akira Kurusu!', new Date('2026-12-08T03:00:00Z'))).toBe(
      'ficha-akira-kurusu-2026-12-08.json',
    );
    expect(fileName('ficha', 'Ação', new Date('2026-12-08T03:00:00Z'))).toBe(
      'ficha-acao-2026-12-08.json',
    );
  });
});
