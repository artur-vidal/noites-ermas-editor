/**
 * The compendium: book entries (spells, equipment, items) stored in the database, never in git.
 * Here: types, search, and how an entry becomes a piece of the sheet.
 */
import { supabase } from '../../lib/supabase';
import {
  ARCANAS,
  emptyPersona,
  emptySpell,
  type CombatAttr,
  type Item,
  type Persona,
  type Spell,
  type Weapon,
} from '../sheet/schema';

export type CompendiumKind = 'magia' | 'arma' | 'armadura' | 'acessorio' | 'item' | 'persona';

export const KIND_LABEL: Record<CompendiumKind, string> = {
  magia: 'Magias',
  arma: 'Armas',
  armadura: 'Armaduras',
  acessorio: 'Acessórios',
  item: 'Itens',
  persona: 'Personas e Sombras',
};

export interface SpellData {
  tipo: string;
  grupo: string;
  tier: string;
  categorias: string;
  tempo: string;
  alcance: string;
  duracao: string;
  efeito: string;
  descricao: string;
  passiva: boolean;
}
export interface WeaponData {
  categoria: string;
  dano: string;
  alcance: string;
  extra: string;
  descricao: string;
  custo: string;
}
export interface ArmorData {
  reducao: string;
  bonus: string;
  descricao: string;
  custo: string;
}
export interface ItemData {
  secao: string;
  efeito: string;
  descricao: string;
  custo: string;
  raridade: string;
}

export type CompendiumEntry =
  | Base<'magia', SpellData>
  | Base<'arma', WeaponData>
  | Base<'armadura', ArmorData>
  | Base<'acessorio', ItemData>
  | Base<'item', ItemData>
  | Base<'persona', PersonaData>;

interface Base<K extends CompendiumKind, D> {
  id: string;
  kind: K;
  nome: string;
  fonte: string;
  pagina: number | null;
  dados: Partial<D>;
  /** Hidden from the players (only the GM sees it). */
  oculto?: boolean;
}

const COLUMNS = 'id, kind, nome, fonte, pagina, dados, oculto';

/** Lowercase without accents, like the `busca` column. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export interface SearchOptions {
  kinds: CompendiumKind[];
  q?: string;
  tipo?: string;
  tier?: string;
  /** 0-based page of `PAGE_SIZE` entries. */
  page?: number;
  /** Every match at once (the browser filters and pages them itself). */
  all?: boolean;
}

export const PAGE_SIZE = 30;

/** One page of results, plus how many match in total. */
export async function searchCompendium(
  o: SearchOptions,
): Promise<{ entries: CompendiumEntry[]; total: number }> {
  if (!supabase) return { entries: [], total: 0 };
  let query = supabase.from('compendium').select(COLUMNS, { count: 'exact' }).in('kind', o.kinds);
  for (const word of fold(o.q ?? '')
    .split(/\s+/)
    .filter(Boolean)) {
    // Escape LIKE wildcards typed by the user.
    query = query.ilike('busca', `%${word.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  }
  if (o.tipo) query = query.eq('dados->>tipo', o.tipo);
  if (o.tier) query = query.eq('dados->>tier', o.tier);
  const from = (o.page ?? 0) * PAGE_SIZE;
  const ordered = query.order('nome').order('id');
  const { data, error, count } = await (o.all
    ? ordered.limit(5000)
    : ordered.range(from, from + PAGE_SIZE - 1));
  if (error) throw new Error(error.message);
  return { entries: (data ?? []) as CompendiumEntry[], total: count ?? 0 };
}

/** How many entries (of one category, or all). */
export async function countCompendium(kind?: CompendiumKind): Promise<number> {
  if (!supabase) return 0;
  let query = supabase.from('compendium').select('id', { count: 'exact', head: true });
  if (kind) query = query.eq('kind', kind);
  const { count } = await query;
  return count ?? 0;
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');

/** A spell from the compendium, ready for a Persona's deck (one use per copy, per day). */
export function toSpell(e: Extract<CompendiumEntry, { kind: 'magia' }>): Spell {
  const d = e.dados;
  const efeito = [s(d.efeito), d.duracao ? `Duração: ${s(d.duracao)}.` : '']
    .filter(Boolean)
    .join(' ');
  return {
    nome: e.nome,
    grau: s(d.tier),
    tipo: s(d.tipo).split(' / ')[0] ?? '',
    categoria: s(d.categorias),
    alvo: s(d.alcance),
    efeito,
    usosAtual: d.passiva ? null : 1,
    usosMax: d.passiva ? null : 1,
    reprimidas: null,
  };
}

export function toWeapon(e: Extract<CompendiumEntry, { kind: 'arma' }>): Weapon {
  const d = e.dados;
  return { nome: e.nome, dano: s(d.dano), alcance: s(d.alcance), efeito: s(d.extra) };
}

export function toArmor(e: Extract<CompendiumEntry, { kind: 'armadura' }>) {
  const d = e.dados;
  return { nome: e.nome, reducao: s(d.reducao), efeito: s(d.bonus) };
}

export function toAccessory(e: Extract<CompendiumEntry, { kind: 'acessorio' }>) {
  return { nome: e.nome, efeito: s(e.dados.efeito) };
}

/** Anything can go in the inventory: the effect text comes along. */
export function toItem(e: CompendiumEntry): Item {
  const d = e.dados as Record<string, unknown>;
  let efeito = s(d.efeito);
  if (e.kind === 'arma')
    efeito = [`Dano ${s(d.dano)}`, s(d.alcance) && `Alcance ${s(d.alcance)}`, s(d.extra)]
      .filter(Boolean)
      .join(' · ');
  if (e.kind === 'armadura')
    efeito = [`RD ${s(d.reducao)}`, s(d.bonus)].filter(Boolean).join(' · ');
  return { nome: e.nome, qtd: 1, efeito };
}

/** Check a file the GM picked before sending it. */
export function parseImportFile(text: string): CompendiumEntry[] {
  const data: unknown = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error('O arquivo não é uma lista de entradas.');
  const kinds = Object.keys(KIND_LABEL);
  return data.map((x, i) => {
    const e = x as Record<string, unknown>;
    if (
      typeof e.id !== 'string' ||
      typeof e.nome !== 'string' ||
      !kinds.includes(e.kind as string)
    ) {
      throw new Error(`Entrada ${i + 1} inválida.`);
    }
    return x as CompendiumEntry;
  });
}

/** Entries the table made itself (not from the books). */
export const isTableEntry = (id: string) => id.includes(':mesa:');

/** GM: a new entry made by the table ("Mesa" as the source). */
export async function saveTableEntry(
  kind: CompendiumKind,
  nome: string,
  dados: Record<string, unknown>,
  oculto = false,
): Promise<CompendiumEntry> {
  const slug =
    fold(nome)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'entrada';
  const entry = {
    id: `${kind}:mesa:${slug}-${Date.now().toString(36)}`,
    kind,
    nome,
    fonte: 'Mesa',
    pagina: null,
    dados,
    oculto,
  } as CompendiumEntry;
  await importCompendium([entry]);
  if (oculto) await setEntryHidden(entry.id, true);
  return entry;
}

/** GM: hides an entry from the players, or reveals it. */
export async function setEntryHidden(id: string, oculto: boolean): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('compendium').update({ oculto }).eq('id', id);
  if (error) throw new Error(error.message);
}

/** GM: removes an entry the table made. */
export async function deleteTableEntry(id: string): Promise<void> {
  if (!supabase || !isTableEntry(id)) return;
  const { error } = await supabase.from('compendium').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * GM: upsert entries in batches. With `replace`, entries missing from the file are deleted
 * afterwards (the file is the whole compendium, so fixed or dropped entries go away).
 */
export async function importCompendium(
  entries: (CompendiumEntry & { busca?: string })[],
  onProgress?: (done: number) => void,
  replace = false,
): Promise<{ saved: number; removed: number }> {
  if (!supabase) return { saved: 0, removed: 0 };
  let done = 0;
  for (let i = 0; i < entries.length; i += 200) {
    const batch = entries.slice(i, i + 200).map((e) => ({
      id: e.id,
      kind: e.kind,
      nome: e.nome,
      fonte: e.fonte ?? '',
      pagina: e.pagina ?? null,
      dados: e.dados ?? {},
      busca:
        e.busca ??
        fold(
          [e.nome, ...Object.values(e.dados ?? {}).filter((v) => typeof v === 'string')].join(' '),
        ),
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from('compendium').upsert(batch);
    if (error) throw new Error(error.message);
    done += batch.length;
    onProgress?.(done);
  }
  if (!replace) return { saved: done, removed: 0 };

  const keep = new Set(entries.map((e) => e.id));
  const stale: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('compendium')
      .select('id')
      .order('id')
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    // Entries the table made (":mesa:" ids) are not in the book file: they stay.
    for (const r of data as { id: string }[]) {
      if (!keep.has(r.id) && !isTableEntry(r.id)) stale.push(r.id);
    }
    if (data.length < 1000) break;
  }
  for (let i = 0; i < stale.length; i += 200) {
    const { error } = await supabase
      .from('compendium')
      .delete()
      .in('id', stale.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
  return { saved: done, removed: stale.length };
}

// ---------------------------------------------------------------------------
// Personas / Shadows
// ---------------------------------------------------------------------------

export interface PersonaSkill {
  nome: string;
  texto: string;
  passiva: boolean;
}
export interface PersonaData {
  arcana: string;
  nivel: number;
  pv: number;
  carta: string;
  recompensa: string;
  bonus: string;
  atributos: Partial<Record<CombatAttr, number>>;
  disposicao: string;
  habilidadeNatural: string;
  resistencias: Record<string, string>;
  tipos: string[];
  tipo: string;
  habilidades: PersonaSkill[];
  descricao: string;
}
export type PersonaEntry = Base<'persona', PersonaData>;

const ROMAN = /^\s*([0IVXL]+)\s*[–\-·]/;

/** "VI – Os Amantes" → the sheet's "VI · Os Enamorados" (by numeral); unknown → as written. */
export function matchArcana(text: string): string {
  const m = ROMAN.exec(text ?? '');
  if (!m) return text ?? '';
  return ARCANAS.find((a) => a.startsWith(`${m[1]} ·`)) ?? text;
}

/** A skill name without "(P)" etc., to look it up in the spell list. */
export function skillName(nome: string): string {
  return nome.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

/** "+3 FOR, +1 TEC" → Persona combat bonuses. */
export function parsePersonaBonus(text: string): Partial<Record<CombatAttr, number>> {
  const out: Partial<Record<CombatAttr, number>> = {};
  for (const m of (text ?? '')
    .replace(/[−–]/g, '-')
    .matchAll(/([+-])\s?(\d+)\s*(FOR|MAG|TEC|AGI|VIT|SOR)\b/g)) {
    const k = m[3] as CombatAttr;
    out[k] = (out[k] ?? 0) + Number(m[1]! + m[2]!);
  }
  return out;
}

/**
 * A Persona for the sheet. Its skills become spells: the compendium's full spell when one
 * has that name (`spells`), else the bestiary's short text.
 */
export function toPersona(
  e: PersonaEntry,
  spells: Extract<CompendiumEntry, { kind: 'magia' }>[],
  validTypes: string[],
): Persona {
  const d = e.dados;
  const p = emptyPersona();
  p.nome = e.nome;
  p.arcana = matchArcana(s(d.arcana));
  p.nivel = typeof d.nivel === 'number' ? d.nivel : null;
  p.tipos = (d.tipos ?? []).filter((t) => validTypes.includes(t));
  p.habilidadeNatural = s(d.habilidadeNatural);
  for (const [k, v] of Object.entries(d.resistencias ?? {})) {
    if (k in p.resistencias) p.resistencias[k as keyof Persona['resistencias']] = v;
  }
  for (const [k, v] of Object.entries(parsePersonaBonus(s(d.bonus)))) {
    p.bonusCombate[k as CombatAttr] = v;
  }
  const byName = new Map(spells.map((x) => [fold(x.nome), x]));
  p.magias = (d.habilidades ?? []).map((h) => {
    const found = byName.get(fold(skillName(h.nome)));
    if (found) return toSpell(found);
    return {
      ...emptySpell(),
      nome: skillName(h.nome),
      categoria: h.passiva ? '(P)' : '',
      efeito: h.texto,
      usosAtual: h.passiva ? null : 1,
      usosMax: h.passiva ? null : 1,
    };
  });
  p.notas = [
    d.carta && `Carta de Magia: ${s(d.carta)}`,
    d.disposicao && `Disposição: ${s(d.disposicao)}`,
  ]
    .filter(Boolean)
    .join('\n');
  return p;
}

/** The compendium spells that match a Persona's skill names (one query). */
export async function spellsFor(
  e: PersonaEntry,
): Promise<Extract<CompendiumEntry, { kind: 'magia' }>[]> {
  if (!supabase) return [];
  const names = (e.dados.habilidades ?? []).map((h) => skillName(h.nome)).filter(Boolean);
  if (names.length === 0) return [];
  const { data } = await supabase
    .from('compendium')
    .select(COLUMNS)
    .eq('kind', 'magia')
    .in('nome', names);
  return (data ?? []) as Extract<CompendiumEntry, { kind: 'magia' }>[];
}
