import type { Patch } from './sync';

/**
 * JSON files of the app:
 *   - one sheet:   { formato: "noites-ermas/ficha", versao, exportadoEm, id, personagem, dados }
 *   - full backup: { formato: "noites-ermas/backup", versao, exportadoEm, fichas: [...], ... }
 * A sheet can be imported from either (from a backup, the sheet with the same id).
 */
export const SHEET_FORMAT = 'noites-ermas/ficha';
export const BACKUP_FORMAT = 'noites-ermas/backup';
export const FORMAT_VERSION = 1;

export interface SheetFile {
  formato: typeof SHEET_FORMAT;
  versao: number;
  exportadoEm: string;
  id: string;
  personagem: string;
  dados: Record<string, unknown>;
}

export function sheetFile(
  row: { id: string; name: string; data: unknown },
  now = new Date(),
): SheetFile {
  return {
    formato: SHEET_FORMAT,
    versao: FORMAT_VERSION,
    exportadoEm: now.toISOString(),
    id: row.id,
    personagem: row.name,
    dados: isObject(row.data) ? row.data : {},
  };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** Reads an imported file for the sheet `targetId`. Throws a message for the GM if unusable. */
export function readSheetImport(
  text: string,
  targetId: string,
): { personagem: string; dados: Record<string, unknown>; sameSheet: boolean } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  if (!isObject(json)) throw new Error('Formato de arquivo desconhecido.');
  if (typeof json.versao === 'number' && json.versao > FORMAT_VERSION) {
    throw new Error('Arquivo de uma versão mais nova do site. Atualize a página e tente de novo.');
  }
  if (json.formato === SHEET_FORMAT) {
    if (!isObject(json.dados)) throw new Error('O arquivo não tem os dados da ficha.');
    return {
      personagem: typeof json.personagem === 'string' ? json.personagem : '',
      dados: json.dados,
      sameSheet: json.id === targetId,
    };
  }
  if (json.formato === BACKUP_FORMAT) {
    const fichas = Array.isArray(json.fichas) ? json.fichas : [];
    const match = fichas.find((f): f is SheetFile => isObject(f) && f.id === targetId);
    if (!match || !isObject(match.dados)) {
      throw new Error('Esse backup não tem esta ficha.');
    }
    return { personagem: match.personagem ?? '', dados: match.dados, sameSheet: true };
  }
  throw new Error('Formato de arquivo desconhecido (não é uma ficha nem um backup deste site).');
}

/**
 * Patches that make the stored sheet equal to `dados`: every top-level section is replaced,
 * and sections the file doesn't have are cleared (back to defaults). One atomic request,
 * recorded in the history (so it can be undone there).
 */
export function replaceSheetPatches(current: unknown, dados: Record<string, unknown>): Patch[] {
  const keys = new Set([...Object.keys(isObject(current) ? current : {}), ...Object.keys(dados)]);
  return [...keys].sort().map((k) => ({ path: [k], value: k in dados ? dados[k] : null }));
}

/** "ficha-akira-kurusu-2026-12-08.json" */
export function fileName(prefix: string, label: string, now = new Date()): string {
  const slug =
    label
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sem-nome';
  return `${prefix}-${slug}-${now.toISOString().slice(0, 10)}.json`;
}

/** Saves `data` as a JSON file on the user's device. */
export function downloadJson(name: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
