import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PatchRejectedError,
  SheetSync,
  type CharacterRow,
  type Patch,
  type Transport,
} from './sync';

function row(data: unknown, version = 1): CharacterRow {
  return { id: 'c1', owner_id: 'u1', name: 'x', data, version, updated_by: null };
}

function fakeTransport(initial: CharacterRow) {
  let onRow: (r: CharacterRow) => void = () => {};
  const sent: Patch[][] = [];
  let failNext = 0;
  const transport: Transport = {
    load: vi.fn(async () => initial),
    patch: vi.fn(async (_id, patches) => {
      if (failNext > 0) {
        failNext--;
        throw new Error('offline');
      }
      sent.push(patches);
      return 2;
    }),
    subscribe: (_id, cb) => {
      onRow = cb;
      return () => {};
    },
  };
  return {
    transport,
    sent,
    push: (r: CharacterRow) => onRow(r),
    failTimes: (n: number) => {
      failNext = n;
    },
  };
}

describe('SheetSync', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('loads and normalizes the stored sheet', async () => {
    const t = fakeTransport(row({ ficha: { identidade: { personagem: 'Akira' } } }));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    const snap = sync.getSnapshot();
    expect(snap.status).toBe('saved');
    expect(snap.sheet.ficha.identidade.personagem).toBe('Akira');
    expect(snap.sheet.ficha.combate.FOR).toEqual({ base: null });
  });

  it('drops a change the server refuses (no endless retries) and shows the stored value', async () => {
    const t = fakeTransport(row({ ficha: { identidade: { nivel: 2 } } }));
    (t.transport.patch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new PatchRejectedError('Só o mestre altera o nível e a EXP.'),
    );
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    sync.set(['ficha', 'identidade', 'nivel'], 9, 0);
    expect(sync.getSnapshot().sheet.ficha.identidade.nivel).toBe(9);
    await vi.runAllTimersAsync();
    expect(sync.getSnapshot().sheet.ficha.identidade.nivel).toBe(2);
    expect(sync.getSnapshot().status).toBe('saved');
    expect(sync.hasUnsavedChanges()).toBe(false);
    expect(t.transport.patch).toHaveBeenCalledTimes(1);
  });

  it('keeps the same sheet object when only the save status changes', async () => {
    const t = fakeTransport(row({}));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    sync.set(['ficha', 'identidade', 'personagem'], 'Akira', 0);
    const shown = sync.getSnapshot().sheet;
    await vi.runAllTimersAsync(); // sent and confirmed
    expect(sync.getSnapshot().status).toBe('saved');
    // Same content → same object: components reading the sheet don't re-render.
    expect(sync.getSnapshot().sheet).toBe(shown);
    t.push(row({ ficha: { identidade: { personagem: 'Akira' } } }, 2)); // realtime echo
    expect(sync.getSnapshot().sheet).toBe(shown);
  });

  it('shows edits immediately and sends them after the delay, batched', async () => {
    const t = fakeTransport(row({}));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();

    sync.set(['ficha', 'identidade', 'personagem'], 'A');
    sync.set(['ficha', 'identidade', 'personagem'], 'Ak');
    sync.set(['ficha', 'condicoes'], 'Envenenado');
    expect(sync.getSnapshot().sheet.ficha.identidade.personagem).toBe('Ak');
    expect(sync.getSnapshot().status).toBe('pending');
    expect(t.sent).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(400);
    expect(t.sent).toEqual([
      [
        { path: ['ficha', 'identidade', 'personagem'], value: 'Ak' },
        { path: ['ficha', 'condicoes'], value: 'Envenenado' },
      ],
    ]);
    expect(sync.getSnapshot().status).toBe('saved');
  });

  it('keeps unsent local edits when a remote change arrives', async () => {
    const t = fakeTransport(row({}));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();

    sync.set(['ficha', 'condicoes'], 'meu texto');
    t.push(row({ ficha: { condicoes: 'do mestre', vitais: { pvAtual: 10 } } }, 2));

    const sheet = sync.getSnapshot().sheet;
    expect(sheet.ficha.condicoes).toBe('meu texto');
    expect(sheet.ficha.vitais.pvAtual).toBe(10);
  });

  it('ignores out-of-order remote versions', async () => {
    const t = fakeTransport(row({ ficha: { condicoes: 'v3' } }, 3));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    t.push(row({ ficha: { condicoes: 'v2' } }, 2));
    expect(sync.getSnapshot().sheet.ficha.condicoes).toBe('v3');
  });

  it('keeps failed edits queued and retries', async () => {
    const t = fakeTransport(row({}));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    t.failTimes(1);

    sync.set(['ficha', 'condicoes'], 'x', 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(sync.getSnapshot().status).toBe('offline');
    expect(sync.hasUnsavedChanges()).toBe(true);
    expect(sync.getSnapshot().sheet.ficha.condicoes).toBe('x');

    await vi.advanceTimersByTimeAsync(4_000);
    expect(t.sent).toEqual([[{ path: ['ficha', 'condicoes'], value: 'x' }]]);
    expect(sync.getSnapshot().status).toBe('saved');
  });

  it('does not drop an edit made while the previous save was in flight', async () => {
    const t = fakeTransport(row({}));
    let release: () => void = () => {};
    t.transport.patch = vi.fn(
      (_id, patches: Patch[]) =>
        new Promise<number>((resolve) => {
          t.sent.push(patches);
          release = () => resolve(2);
        }),
    );
    const sync = new SheetSync('c1', t.transport);
    await sync.start();

    sync.set(['ficha', 'condicoes'], 'a', 0);
    await vi.advanceTimersByTimeAsync(0);
    sync.set(['ficha', 'condicoes'], 'ab', 0);
    release();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await vi.advanceTimersByTimeAsync(0);

    expect(t.sent.map((b) => b[0]?.value)).toEqual(['a', 'ab']);
    expect(sync.hasUnsavedChanges()).toBe(false);
  });
});

describe('SheetSync lifecycle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends queued edits immediately when disposed', async () => {
    const t = fakeTransport(row({}));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    sync.set(['ficha', 'condicoes'], 'saindo', 5_000);
    sync.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent).toEqual([[{ path: ['ficha', 'condicoes'], value: 'saindo' }]]);
  });

  it('can be restarted after dispose (React StrictMode)', async () => {
    const t = fakeTransport(row({ ficha: { condicoes: 'ok' } }));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    sync.dispose();
    await sync.start();
    sync.set(['ficha', 'condicoes'], 'novo');
    await vi.advanceTimersByTimeAsync(400);
    expect(t.sent).toEqual([[{ path: ['ficha', 'condicoes'], value: 'novo' }]]);
  });
});

describe('SheetSync on a new (empty) sheet', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('writes a missing list whole instead of creating an object with numeric keys', async () => {
    const t = fakeTransport(row({}));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();

    sync.set(['personas', '0', 'nome'], 'Arsène', 0);
    expect(sync.getSnapshot().sheet.personas[0]?.nome).toBe('Arsène');
    await vi.advanceTimersByTimeAsync(0);

    const [patch] = t.sent[0]!;
    expect(patch!.path).toEqual(['personas']);
    expect(Array.isArray(patch!.value)).toBe(true);
    expect((patch!.value as { nome: string }[])[0]!.nome).toBe('Arsène');
  });

  it('writes a deep path directly once its parents exist', async () => {
    const t = fakeTransport(row({ personas: [{ nome: 'A' }] }));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    sync.set(['personas', '0', 'nome'], 'B', 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent[0]).toEqual([{ path: ['personas', '0', 'nome'], value: 'B' }]);
  });

  it('keeps the Portas da Morte markers a list', async () => {
    const t = fakeTransport(row({ ficha: { vitais: { pvAtual: 0 } } }));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    sync.set(['ficha', 'vitais', 'marcadores', '1'], true, 0);
    expect(sync.getSnapshot().sheet.ficha.vitais.marcadores).toEqual([false, true, false]);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent[0]).toEqual([
      { path: ['ficha', 'vitais', 'marcadores'], value: [false, true, false] },
    ]);
  });
});

describe('SheetSync after a save is acknowledged', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps saved values before the realtime echo arrives, and builds on them', async () => {
    const t = fakeTransport(row({}, 1));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();

    sync.set(['personas', '0', 'nome'], 'Arsène', 0);
    await vi.advanceTimersByTimeAsync(0); // saved, no realtime echo yet
    expect(sync.getSnapshot().sheet.personas[0]?.nome).toBe('Arsène');

    sync.set(['personas', '0', 'resistencias', 'gelo'], 'Fraco', 0);
    await vi.advanceTimersByTimeAsync(0);
    // The second edit is a deep path, not another whole-list write that would erase the name.
    expect(t.sent[1]).toEqual([
      { path: ['personas', '0', 'resistencias', 'gelo'], value: 'Fraco' },
    ]);
    expect(sync.getSnapshot().sheet.personas[0]?.nome).toBe('Arsène');
  });

  it('records newer server copies as remote changes, with who saved them and the data before', async () => {
    const t = fakeTransport(row({ ficha: { vitais: { pvAtual: 30 } } }));
    const sync = new SheetSync('c1', t.transport);
    await sync.start();
    expect(sync.getSnapshot().remote).toBeNull(); // the first load isn't a change

    t.push({ ...row({ ficha: { vitais: { pvAtual: 22 } } }, 2), updated_by: 'gm' });
    const remote = sync.getSnapshot().remote!;
    expect(remote.by).toBe('gm');
    expect(remote.before).toEqual({ ficha: { vitais: { pvAtual: 30 } } });
    expect(remote.after).toEqual({ ficha: { vitais: { pvAtual: 22 } } });

    t.push(row({ ficha: { vitais: { pvAtual: 1 } } }, 1)); // stale: ignored
    expect(sync.getSnapshot().remote!.seq).toBe(remote.seq);
  });
});
