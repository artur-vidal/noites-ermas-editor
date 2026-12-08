import { BOOK_STATUSES, type StatusDef, type StatusEffects } from '../../rules/statuses';
import { CLASSES, PERSONA_TYPES } from '../sheet/schema';
import type { ElementIconKey } from '../sheet/elements';
import { TYPE_ICONS } from '../sheet/elements';

/** Row of `public.list_items`. */
export interface ListItemRow {
  id: string;
  kind: 'classe' | 'tipo' | 'status';
  key: string;
  custom: boolean;
  hidden: boolean;
  data: Record<string, unknown>;
  updated_at: string;
}

export type Source = 'livro' | 'mesa';

export interface ClassEntry {
  key: string;
  name: string;
  maxPersonas: number | null;
  source: Source;
  hidden: boolean;
}

export interface TypeEntry {
  key: string;
  name: string;
  icon: ElementIconKey | undefined;
  source: Source;
  hidden: boolean;
}

export interface StatusEntryDef extends StatusDef {
  source: Source;
  hidden: boolean;
}

export interface GameLists {
  /** Everything, including hidden items (for the GM's list editor). */
  all: { classes: ClassEntry[]; types: TypeEntry[]; statuses: StatusEntryDef[] };
  /** What players pick from. */
  classes: ClassEntry[];
  types: TypeEntry[];
  statuses: StatusEntryDef[];
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function hiddenKeys(rows: ListItemRow[], kind: ListItemRow['kind']): Set<string> {
  return new Set(rows.filter((r) => r.kind === kind && !r.custom && r.hidden).map((r) => r.key));
}

/** Clean a custom status' effects (stored JSON) down to known numeric fields. */
export function parseEffects(raw: unknown): StatusEffects {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const e: StatusEffects = {};
  const attrRaw = (o.attr && typeof o.attr === 'object' ? o.attr : {}) as Record<string, unknown>;
  const attr: NonNullable<StatusEffects['attr']> = {};
  for (const k of ['FOR', 'TEC', 'VIT', 'MAG', 'AGI', 'SOR'] as const) {
    const v = num(attrRaw[k]);
    if (v) attr[k] = v;
  }
  if (Object.keys(attr).length) e.attr = attr;
  for (const k of [
    'acertoQtd',
    'acertoDado',
    'esquivaQtd',
    'esquivaDado',
    'danoPorTurnoPct',
  ] as const) {
    const v = num(o[k]);
    if (v) e[k] = v;
  }
  const mult = num(o.movimentoMult);
  if (mult !== null && mult !== 1) e.movimentoMult = mult;
  if (o.semEsquiva === true) e.semEsquiva = true;
  return e;
}

/** Merge the book lists with the table's additions and hidden entries. */
export function mergeLists(rows: ListItemRow[]): GameLists {
  const hiddenClasses = hiddenKeys(rows, 'classe');
  const hiddenTypes = hiddenKeys(rows, 'tipo');
  const hiddenStatuses = hiddenKeys(rows, 'status');
  const custom = (kind: ListItemRow['kind']) =>
    rows
      .filter((r) => r.kind === kind && r.custom)
      .sort((a, b) => a.key.localeCompare(b.key, 'pt-BR'));

  const classes: ClassEntry[] = [
    ...CLASSES.map((c) => ({
      key: c.name,
      name: c.name,
      maxPersonas: c.maxPersonas,
      source: 'livro' as const,
      hidden: hiddenClasses.has(c.name),
    })),
    ...custom('classe').map((r) => ({
      key: r.key,
      name: str(r.data.nome, r.key),
      maxPersonas: num(r.data.maxPersonas),
      source: 'mesa' as const,
      hidden: r.hidden,
    })),
  ];

  const types: TypeEntry[] = [
    ...PERSONA_TYPES.map((t) => ({
      key: t,
      name: t,
      icon: TYPE_ICONS[t],
      source: 'livro' as const,
      hidden: hiddenTypes.has(t),
    })),
    ...custom('tipo').map((r) => ({
      key: r.key,
      name: str(r.data.nome, r.key),
      icon: (str(r.data.icon) || undefined) as ElementIconKey | undefined,
      source: 'mesa' as const,
      hidden: r.hidden,
    })),
  ];

  const categorias = ['Mental', 'Nervoso', 'Misto', 'Outro'] as const;
  const statuses: StatusEntryDef[] = [
    ...BOOK_STATUSES.map((s) => ({
      ...s,
      source: 'livro' as const,
      hidden: hiddenStatuses.has(s.key),
    })),
    ...custom('status').map((r) => {
      const cat = str(r.data.categoria);
      return {
        key: r.key,
        nome: str(r.data.nome, r.key),
        categoria: (categorias as readonly string[]).includes(cat)
          ? (cat as StatusDef['categoria'])
          : 'Outro',
        recuperacao: num(r.data.recuperacao),
        resumo: str(r.data.resumo),
        efeitos: parseEffects(r.data.efeitos),
        source: 'mesa' as const,
        hidden: r.hidden,
      };
    }),
  ];

  return {
    all: { classes, types, statuses },
    classes: classes.filter((c) => !c.hidden),
    types: types.filter((t) => !t.hidden),
    statuses: statuses.filter((s) => !s.hidden),
  };
}

/** Lists with only the book content (before anything loads, or without a server). */
export const BOOK_LISTS: GameLists = mergeLists([]);

/** Stable key for a new custom item from its name ("Sangrando" → "mesa-sangrando"). */
export function slugKey(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `mesa-${base || 'item'}`;
}
