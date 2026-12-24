import type { SupabaseClient } from '@supabase/supabase-js';
import { BACKUP_FORMAT, FORMAT_VERSION, sheetFile } from '../sheet/exportJson';

/** The server hands out at most this many rows per request (Supabase's max_rows). */
export const PAGE_SIZE = 1000;

/**
 * Every row, one page at a time: a single request stops at PAGE_SIZE rows (the compendium
 * alone has more). `fetchPage(from, to)` reads rows from..to inclusive, in a stable order.
 */
export async function fetchAll<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

/**
 * Everything the table made, in one JSON file: sheets, accounts (no passwords), lists,
 * confidants, the GM's notes, the codex NPCs (with their secret notes), handouts, the
 * calendar, social activities, the compendium and the media library (points, Início/Fim,
 * order and folders). Files themselves (media, images) stay in storage, and what is only the
 * state of the moment — a fight, what is playing, histories, waveforms, preferences — is
 * left out (the weekly backup has the whole database).
 */
export async function fullBackup(client: SupabaseClient) {
  const q = async <T = Record<string, unknown>>(
    table: string,
    columns: string,
    order: string[],
  ): Promise<T[]> => {
    try {
      return await fetchAll<T>((from, to) => {
        let query = client.from(table).select(columns);
        for (const col of order) query = query.order(col);
        return query.range(from, to) as unknown as PromiseLike<{
          data: T[] | null;
          error: { message: string } | null;
        }>;
      });
    } catch (e) {
      throw new Error(`${table}: ${(e as Error).message}`, { cause: e });
    }
  };

  const [
    characters,
    profiles,
    lists,
    confidants,
    notes,
    media,
    folders,
    npcLinks,
    npcs,
    secrets,
    handouts,
    calendarState,
    calendarMarks,
    calendarNotes,
    social,
    compendium,
  ] = await Promise.all([
    q<{
      id: string;
      name: string;
      owner_id: string;
      data: unknown;
      updated_at: string;
      kind: string;
    }>('characters', 'id, name, owner_id, data, updated_at, kind', ['id']),
    q<{ id: string; username: string }>('profiles', 'id, username, display_name, role', ['id']),
    q('list_items', 'kind, key, custom, hidden, data, updated_at', ['id']),
    q('confidants', 'arcana, nome, rank, updated_at', ['id']),
    q('gm_notes', 'character_id, body, updated_at', ['character_id']),
    q(
      'media_assets',
      'id, kind, title, storage_path, duration_ms, size_bytes, created_at, sort_order, folder_id, start_ms, end_ms, points',
      ['id'],
    ),
    q('media_folders', 'id, name, sort_order, created_at', ['id']),
    q<{ npc_id: string; character_id: string }>('npc_sheet_links', 'npc_id, character_id', [
      'npc_id',
      'character_id',
    ]),
    q<{ id: string }>(
      'npcs',
      'id, nome, arcana, confidente, grupos, descricao, retrato, retrato_thumb, oculto, created_at, updated_at',
      ['id'],
    ),
    q<{ npc_id: string; notas: unknown; updated_at: string }>(
      'npc_secrets',
      'npc_id, notas, updated_at',
      ['npc_id'],
    ),
    q(
      'handouts',
      'id, titulo, descricao, modo, imagem, imagem_thumb, destinatarios, sent_at, created_at',
      ['id'],
    ),
    q('calendar_state', 'hoje, periodo, updated_at', ['id']),
    q('calendar_marks', 'id, dia, titulo, descricao, cor, oculta, autor, autor_nome, created_at', [
      'id',
    ]),
    q('calendar_notes', 'dia, periodo, texto, updated_at', ['dia', 'periodo']),
    q('social_activities', 'id, character_id, dia, atividade, habilidade, pontos, created_at', [
      'id',
    ]),
    q('compendium', 'id, kind, nome, fonte, pagina, dados, oculto, updated_at', ['id']),
  ]);

  const owner = new Map(profiles.map((p) => [p.id, p.username]));
  const secretOf = new Map(secrets.map((s) => [s.npc_id, s]));
  const now = new Date();
  return {
    formato: BACKUP_FORMAT,
    versao: FORMAT_VERSION,
    exportadoEm: now.toISOString(),
    fichas: characters.map((c) => ({
      ...sheetFile(c, now),
      dono: owner.get(c.owner_id) ?? null,
      atualizadaEm: c.updated_at,
      // NPC sheets: the GM's, and the codex NPCs that use them.
      tipo: c.kind === 'npc' ? 'npc' : 'jogador',
      npcs: npcLinks.filter((l) => l.character_id === c.id).map((l) => l.npc_id),
    })),
    contas: profiles,
    listas: lists,
    confidentes: confidants,
    notasDoMestre: notes,
    npcs: npcs.map((n) => {
      const secret = secretOf.get(n.id);
      return {
        ...n,
        fichas: npcLinks.filter((l) => l.npc_id === n.id).map((l) => l.character_id),
        segredos: secret ? { notas: secret.notas, atualizadoEm: secret.updated_at } : null,
      };
    }),
    handouts,
    calendario: {
      estado: calendarState[0] ?? null,
      marcacoes: calendarMarks,
      notas: calendarNotes,
    },
    atividadesSociais: social,
    compendio: compendium,
    midia: media,
    pastasDeMidia: folders,
  };
}
