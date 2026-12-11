/** Long description of a class, stored in its `list_items.data` (typed by the GM). */
export interface ClassDescription {
  /** The class's own phrase from the book; empty hides the quote. */
  frase: string;
  descricao: string;
  secoes: { titulo: string; texto: string }[];
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** Reads the description out of a list row's data, tolerating anything stored there. */
export function classDescription(data: Record<string, unknown> | undefined): ClassDescription {
  const secoes = Array.isArray(data?.secoes) ? data.secoes : [];
  return {
    frase: text(data?.frase),
    descricao: text(data?.descricao),
    secoes: secoes
      .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
      .map((s) => ({ titulo: text(s.titulo), texto: text(s.texto) })),
  };
}

export const CLASSES_FORMAT = 'noites-ermas/classes';

/** Accents and case don't matter when matching a class from the file to the lists. */
export const foldName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Reads a classes file (built from the books on the GM's PC, never part of the code):
 * `{ formato: "noites-ermas/classes", classes: [{ nome, frase, descricao, secoes }] }`.
 * Throws a message for the GM when the file can't be used.
 */
export function parseClassesFile(content: string): ({ nome: string } & ClassDescription)[] {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  const obj = json as { formato?: unknown; classes?: unknown };
  if (!obj || typeof obj !== 'object' || obj.formato !== CLASSES_FORMAT) {
    throw new Error('Esse arquivo não é o de descrições de classe.');
  }
  if (!Array.isArray(obj.classes)) throw new Error('O arquivo não tem classes.');
  return obj.classes
    .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
    .map((c) => ({ nome: text(c.nome).trim(), ...classDescription(c) }))
    .filter((c) => c.nome);
}
