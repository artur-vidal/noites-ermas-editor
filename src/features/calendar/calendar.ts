/**
 * In-game calendar: dates as "YYYY-MM-DD" strings (no time zones involved) and the book's
 * scene periods (Parte IV): Madrugada, Manhã, Almoço, Tarde, Após a Escola, Noite.
 */

export const PERIODS = [
  { key: 'madrugada', label: 'Madrugada' },
  { key: 'manha', label: 'Manhã' },
  { key: 'almoco', label: 'Almoço' },
  { key: 'tarde', label: 'Tarde' },
  { key: 'apos_escola', label: 'Após a Escola' },
  { key: 'noite', label: 'Noite' },
] as const;
export type Period = (typeof PERIODS)[number]['key'];

/** The book's four blocks of a normal day, used for the GM's notes. */
export const NOTE_BLOCKS = [
  { key: 'madrugada', label: 'Madrugada' },
  { key: 'manha', label: 'Manhã' },
  { key: 'tarde', label: 'Tarde' },
  { key: 'noite', label: 'Noite' },
] as const;
export type NoteBlock = (typeof NOTE_BLOCKS)[number]['key'];

/** Which of the four blocks a scene period falls in (Almoço and Após a Escola are afternoon). */
export function blockOf(p: Period): NoteBlock {
  return p === 'almoco' || p === 'apos_escola' ? 'tarde' : p;
}

/** The campaign takes place in 2024. */
export const CAMPAIGN_START = { y: 2024, m: 1 };

export const MARK_COLORS = ['verde', 'azul', 'amarelo', 'vermelho', 'roxo'] as const;
export type MarkColor = (typeof MARK_COLORS)[number];

export interface CalendarState {
  hoje: string | null;
  periodo: Period;
  updated_at: string;
}

export interface CalendarMark {
  id: string;
  dia: string;
  titulo: string;
  descricao: string;
  cor: MarkColor;
  oculta: boolean;
  /** Who made it (null: older marks, all the GM's). Players change only their own. */
  autor: string | null;
  autor_nome: string;
}

export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAYS_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function toIso(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y: y!, m: m!, d: d! };
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parts(iso);
  return toIso(y, m, d + n);
}

export function weekday(iso: string): number {
  const { y, m, d } = parts(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "sexta, 10 de abril de 2026" */
export function longDate(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${WEEKDAYS_LONG[weekday(iso)]}, ${d} de ${MONTHS[m - 1]} de ${y}`;
}

/** "Sex, 10/04" */
export function shortDate(iso: string): string {
  const { m, d } = parts(iso);
  return `${WEEKDAYS_SHORT[weekday(iso)]}, ${pad(d)}/${pad(m)}`;
}

export function periodLabel(p: string): string {
  return PERIODS.find((x) => x.key === p)?.label ?? p;
}

/** The month as weeks (Sunday first); days outside the month are null. */
export function monthGrid(y: number, m: number): (string | null)[][] {
  const first = toIso(y, m, 1);
  const days = parts(toIso(y, m + 1, 0)).d;
  const cells: (string | null)[] = Array.from({ length: weekday(first) }, () => null);
  for (let d = 1; d <= days; d++) cells.push(toIso(y, m, d));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The next period; after Noite comes the next day's Madrugada. */
export function nextPeriod(hoje: string, periodo: Period): { hoje: string; periodo: Period } {
  const i = PERIODS.findIndex((p) => p.key === periodo);
  if (i < PERIODS.length - 1) return { hoje, periodo: PERIODS[i + 1]!.key };
  return { hoje: addDays(hoje, 1), periodo: PERIODS[0].key };
}

/** Month after/before (m is 1–12). */
export function shiftMonth(y: number, m: number, n: number): { y: number; m: number } {
  const { y: ny, m: nm } = parts(toIso(y, m + n, 1));
  return { y: ny, m: nm };
}
