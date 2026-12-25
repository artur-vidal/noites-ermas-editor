/** A small tag on a combat row: a condition, a buff or debuff, Portas da Morte. */
export interface Chip {
  key: string;
  text: string;
  tone: 'cond' | 'buff' | 'debuff' | 'door';
}

/** Equal chips (one buff on several attributes) show once, with how many. */
export function groupChips(chips: Chip[]): Chip[] {
  const out: (Chip & { n: number })[] = [];
  for (const c of chips) {
    const same = out.find((o) => o.text === c.text && o.tone === c.tone);
    if (same) same.n++;
    else out.push({ ...c, n: 1 });
  }
  return out.map(({ n, ...c }) => (n > 1 ? { ...c, text: `${c.text} ×${n}` } : c));
}
