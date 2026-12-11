import { describe, expect, it } from 'vitest';
import { classDescription } from './classDescription';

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
