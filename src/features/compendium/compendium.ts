/**
 * The compendium: book entries (spells, equipment, items) stored in the database, never in git.
 * Here: types, search, and how an entry becomes a piece of the sheet.
 */
import { supabase } from '../../lib/supabase';
import type { Item, Spell, Weapon } from '../sheet/schema';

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
  | Base<'persona', Record<string, unknown>>;

interface Base<K extends CompendiumKind, D> {
  id: string;
  kind: K;
  nome: string;
  fonte: string;
  pagina: number | null;
  dados: Partial<D>;
}

const COLUMNS = 'id, kind, nome, fonte, pagina, dados';

/** Lowercase without accents, like the `busca` column. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export interface SearchOptions {
  kinds: CompendiumKind[];
  q?: string;
  tipo?: string;
  tier?: string;
  limit?: number;
}

export async function searchCompendium(o: SearchOptions): Promise<CompendiumEntry[]> {
  if (!supabase) return [];
  let query = supabase.from('compendium').select(COLUMNS).in('kind', o.kinds);
  for (const word of fold(o.q ?? '')
    .split(/\s+/)
    .filter(Boolean)) {
    // Escape LIKE wildcards typed by the user.
    query = query.ilike('busca', `%${word.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  }
  if (o.tipo) query = query.eq('dados->>tipo', o.tipo);
  if (o.tier) query = query.eq('dados->>tier', o.tier);
  const { data, error } = await query.order('nome').limit(o.limit ?? 60);
  if (error) throw new Error(error.message);
  return (data ?? []) as CompendiumEntry[];
}

export async function countCompendium(): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase.from('compendium').select('id', { count: 'exact', head: true });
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

/** GM: upsert entries in batches. Returns how many were saved. */
export async function importCompendium(
  entries: (CompendiumEntry & { busca?: string })[],
  onProgress?: (done: number) => void,
): Promise<number> {
  if (!supabase) return 0;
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
  return done;
}
