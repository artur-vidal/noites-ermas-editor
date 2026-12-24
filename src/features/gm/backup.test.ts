import { describe, expect, it } from 'vitest';
import { fetchAll } from './backup';

describe('backup: every row, page by page', () => {
  const table = Array.from({ length: 2_345 }, (_, i) => i);
  const pages = (rows: number[]) => {
    const asked: [number, number][] = [];
    const fetchPage = async (from: number, to: number) => {
      asked.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    };
    return { asked, fetchPage };
  };

  it('keeps asking until a page comes back short', async () => {
    const { asked, fetchPage } = pages(table);
    expect(await fetchAll(fetchPage, 1000)).toEqual(table);
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('an exact multiple ends on an empty page; an empty table on the first', async () => {
    const { asked, fetchPage } = pages(table.slice(0, 2000));
    expect(await fetchAll(fetchPage, 1000)).toHaveLength(2000);
    expect(asked).toHaveLength(3);
    expect(await fetchAll(pages([]).fetchPage, 1000)).toEqual([]);
  });

  it('an error stops it', async () => {
    const failing = async () => ({ data: null, error: { message: 'sem permissão' } });
    await expect(fetchAll(failing)).rejects.toThrow('sem permissão');
  });
});
