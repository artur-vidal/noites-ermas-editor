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
