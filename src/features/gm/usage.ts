import { supabase } from '../../lib/supabase';

/** The free plan's limits (what the project must stay under). */
export const DB_LIMIT = 500 * 1024 ** 2;
export const STORAGE_LIMIT = 1024 ** 3;

export interface UsageReport {
  database_bytes: number;
  tables: { schema: string; name: string; bytes: number; rows: number }[];
  buckets: { id: string; files: number; bytes: number; file_limit: number | null }[];
  largest_files: { bucket: string; name: string; bytes: number; created_at: string }[];
}

/** GM only (the server refuses anyone else). */
export async function loadUsage(): Promise<UsageReport> {
  if (!supabase) throw new Error('Servidor não configurado');
  const { data, error } = await supabase.rpc('usage_report');
  if (error) throw new Error(error.message);
  return data as UsageReport;
}

const NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** 0 B · 12 KB · 3,4 MB · 1,2 GB (powers of 1024, like the plan's limits). */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = Math.max(0, bytes);
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i === 0 ? Math.round(v) : NUM.format(v)} ${units[i]}`;
}

export type UsageLevel = 'ok' | 'watch' | 'near';

/** Under 70 %: fine; up to 90 %: keep an eye on it; past that: close to the limit. */
export function usageLevel(used: number, limit: number): UsageLevel {
  const pct = used / limit;
  return pct >= 0.9 ? 'near' : pct >= 0.7 ? 'watch' : 'ok';
}

export const BUCKET_LABEL: Record<string, string> = {
  media: 'Mídia',
  'sheet-images': 'Imagens das fichas',
  'npc-images': 'Imagens dos NPCs',
  'handout-images': 'Handouts',
  'game-assets': 'Arte do jogo',
};

export const TABLE_LABEL: Record<string, string> = {
  'public.characters': 'Fichas',
  'public.character_log': 'Histórico das fichas',
  'public.dice_rolls': 'Rolagens de dados',
  'public.media_assets': 'Biblioteca de mídia',
  'public.compendium': 'Compêndio',
  'public.npcs': 'NPCs',
  'public.handouts': 'Handouts',
  'public.gm_notes': 'Notas do mestre',
  'public.calendar_notes': 'Notas do calendário',
  'public.social_activities': 'Atividades sociais',
  'public.list_items': 'Listas',
  'public.profiles': 'Perfis',
  'storage.objects': 'Índice dos arquivos',
  'auth.users': 'Contas',
  'auth.audit_log_entries': 'Registro de logins',
  'auth.refresh_tokens': 'Sessões abertas',
  'realtime.messages': 'Mensagens ao vivo',
};
