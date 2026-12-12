/**
 * Filters and sort orders for each compendium tab. The browser loads every entry of a tab (a
 * few hundred at most) and narrows them here, so filters can look inside `dados` freely.
 */
import type { CompendiumEntry, CompendiumKind } from './compendium';

export type SortKey = 'nome' | 'nivel' | 'nivel-desc' | 'tier' | 'custo' | 'reducao';

export interface FilterState {
  /** Single-choice filters by `dados` field (tipo, tier, categoria, secao, raridade, arcana). */
  fields: Record<string, string>;
  /** Persona types: an entry must have every chosen one. */
  tipos: string[];
  sort: SortKey;
}

export interface SelectFilter {
  field: string;
  label: string;
}

/** What each tab offers: dropdown filters, type toggles and sort orders. */
export const KIND_FILTERS: Record<
  CompendiumKind,
  { selects: SelectFilter[]; tipos?: boolean; sorts: { value: SortKey; label: string }[] }
> = {
  magia: {
    selects: [
      { field: 'tipo', label: 'Tipo' },
      { field: 'tier', label: 'Tier' },
    ],
    sorts: [
      { value: 'nome', label: 'Nome' },
      { value: 'tier', label: 'Tier' },
    ],
  },
  arma: {
    selects: [{ field: 'categoria', label: 'Categoria' }],
    sorts: [
      { value: 'nome', label: 'Nome' },
      { value: 'custo', label: 'Custo' },
    ],
  },
  armadura: {
    selects: [],
    sorts: [
      { value: 'nome', label: 'Nome' },
      { value: 'reducao', label: 'Redução de dano' },
      { value: 'custo', label: 'Custo' },
    ],
  },
  acessorio: {
    selects: [{ field: 'raridade', label: 'Raridade' }],
    sorts: [
      { value: 'nome', label: 'Nome' },
      { value: 'custo', label: 'Custo' },
    ],
  },
  item: {
    selects: [
      { field: 'secao', label: 'Seção' },
      { field: 'raridade', label: 'Raridade' },
    ],
    sorts: [
      { value: 'nome', label: 'Nome' },
      { value: 'custo', label: 'Custo' },
    ],
  },
  persona: {
    selects: [{ field: 'arcana', label: 'Arcano' }],
    tipos: true,
    sorts: [
      { value: 'nivel', label: 'Nível (menor primeiro)' },
      { value: 'nivel-desc', label: 'Nível (maior primeiro)' },
      { value: 'nome', label: 'Nome' },
    ],
  },
};

export function emptyFilters(kind: CompendiumKind): FilterState {
  return { fields: {}, tipos: [], sort: KIND_FILTERS[kind].sorts[0]!.value };
}

const field = (e: CompendiumEntry, k: string): string => {
  const v = (e.dados as Record<string, unknown>)[k];
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
};

/** A Persona's types ("Fogo / Debuff" or the `tipos` list). */
export function personaTypes(e: CompendiumEntry): string[] {
  if (e.kind !== 'persona') return [];
  const list = e.dados.tipos;
  if (Array.isArray(list) && list.length > 0) return list.map((t) => t.trim()).filter(Boolean);
  return (e.dados.tipo ?? '')
    .split('/')
    .map((t) => t.trim())
    .filter(Boolean);
}

/** A field's values: "Fogo / Nuclear" counts as both types. */
function values(e: CompendiumEntry, k: string): string[] {
  const v = field(e, k);
  if (!v) return [];
  return k === 'tipo'
    ? v
        .split('/')
        .map((t) => t.trim())
        .filter(Boolean)
    : [v];
}

/** Distinct values of a field among the entries, for a filter's options. */
export function optionsFor(entries: CompendiumEntry[], k: string): string[] {
  return [...new Set(entries.flatMap((e) => values(e, k)))].sort(compareOption);
}

export function typeOptions(entries: CompendiumEntry[]): string[] {
  return [...new Set(entries.flatMap(personaTypes))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };
function roman(s: string): number | null {
  if (s === '0') return 0;
  if (!/^[IVXL]+$/.test(s)) return null;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]!]!;
    const next = ROMAN[s[i + 1] ?? ''] ?? 0;
    n += v < next ? -v : v;
  }
  return n;
}

/** Arcanas by their numeral ("IX – O Eremita"), numbers by value, the rest alphabetically. */
function compareOption(a: string, b: string): number {
  const ra = roman(a.split(/\s/)[0] ?? '');
  const rb = roman(b.split(/\s/)[0] ?? '');
  if (ra !== null && rb !== null && ra !== rb) return ra - rb;
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return a.localeCompare(b, 'pt-BR');
}

/** The leading number of a cost or reduction ("6 PR" → 6); none (Especial, VIT + 2) → null. */
export function leadingNumber(s: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(PR)?\s*$/i.exec(s);
  return m ? Number(m[1]!.replace(',', '.')) : null;
}

function level(e: CompendiumEntry): number | null {
  if (e.kind !== 'persona') return null;
  const n = Number(e.dados.nivel);
  return e.dados.nivel === undefined || !Number.isFinite(n) ? null : n;
}

/** Entries with no value go last whatever the direction. */
function byNumber(a: number | null, b: number | null, dir = 1): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

const byName = (a: CompendiumEntry, b: CompendiumEntry) => a.nome.localeCompare(b.nome, 'pt-BR');

export function applyFilters(entries: CompendiumEntry[], f: FilterState): CompendiumEntry[] {
  const out = entries.filter((e) => {
    for (const [k, v] of Object.entries(f.fields)) {
      if (v && !values(e, k).includes(v)) return false;
    }
    if (f.tipos.length > 0) {
      const own = personaTypes(e);
      if (!f.tipos.every((t) => own.includes(t))) return false;
    }
    return true;
  });
  const sorters: Record<SortKey, (a: CompendiumEntry, b: CompendiumEntry) => number> = {
    nome: byName,
    nivel: (a, b) => byNumber(level(a), level(b)) || byName(a, b),
    'nivel-desc': (a, b) => byNumber(level(a), level(b), -1) || byName(a, b),
    tier: (a, b) => byNumber(roman(field(a, 'tier')), roman(field(b, 'tier'))),
    custo: (a, b) => byNumber(leadingNumber(field(a, 'custo')), leadingNumber(field(b, 'custo'))),
    reducao: (a, b) =>
      byNumber(leadingNumber(field(a, 'reducao')), leadingNumber(field(b, 'reducao'))),
  };
  const cmp = sorters[f.sort];
  return out.sort((a, b) => cmp(a, b) || byName(a, b));
}
