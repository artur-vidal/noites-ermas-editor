import { describe, expect, it } from 'vitest';
import { classDescription, foldName, parseClassesFile } from './classDescription';

describe('classDescription', () => {
  it('reads the stored fields', () => {
    expect(
      classDescription({
        nome: 'X',
        frase: 'Uma frase.',
        descricao: 'Texto.',
        secoes: [{ titulo: 'Poderes', texto: 'A.' }],
      }),
    ).toEqual({
      frase: 'Uma frase.',
      descricao: 'Texto.',
      secoes: [{ titulo: 'Poderes', texto: 'A.' }],
    });
  });
  it('is empty for missing or odd data', () => {
    expect(classDescription(undefined)).toEqual({ frase: '', descricao: '', secoes: [] });
    expect(classDescription({ frase: 3, secoes: [null, 'x', { titulo: 1 }] })).toEqual({
      frase: '',
      descricao: '',
      secoes: [{ titulo: '', texto: '' }],
    });
  });
});

describe('parseClassesFile', () => {
  const file = (classes: unknown, formato = 'noites-ermas/classes') =>
    JSON.stringify({ formato, versao: 1, classes });

  it('reads each class with its phrase, description and sections', () => {
    expect(
      parseClassesFile(
        file([
          {
            nome: 'Emergente',
            frase: 'F.',
            descricao: 'D.',
            secoes: [{ titulo: 'P', texto: 'T' }],
          },
          { nome: '', frase: 'sem nome' },
          'lixo',
        ]),
      ),
    ).toEqual([
      { nome: 'Emergente', frase: 'F.', descricao: 'D.', secoes: [{ titulo: 'P', texto: 'T' }] },
    ]);
  });

  it('refuses other files with a readable message', () => {
    expect(() => parseClassesFile('{')).toThrow('JSON válido');
    expect(() => parseClassesFile(file([], 'noites-ermas/backup'))).toThrow('descrições de classe');
  });

  it('matches names without caring about accents or case', () => {
    expect(foldName('  Usuário   Artificial ')).toBe(foldName('usuario artificial'));
  });
});
