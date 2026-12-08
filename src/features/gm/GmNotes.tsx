import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

const SAVE_DELAY_MS = 700;

/** GM-only notes about a character (table gm_notes; players can't read it). */
export function GmNotes({ characterId }: { characterId: string }) {
  const [body, setBody] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;
    void client
      .from('gm_notes')
      .select('body')
      .eq('character_id', characterId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setBody((data as { body: string } | null)?.body ?? '');
      });
    return () => {
      cancelled = true;
    };
  }, [characterId]);

  // Save whatever is pending when leaving the sheet.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current !== null && supabase) {
        void supabase.from('gm_notes').upsert({ character_id: characterId, body: pending.current });
      }
    },
    [characterId],
  );

  function save(text: string) {
    pending.current = text;
    setState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      timer.current = null;
      if (!supabase) return;
      const { error } = await supabase
        .from('gm_notes')
        .upsert({ character_id: characterId, body: text });
      if (pending.current === text) pending.current = null;
      setState(error ? 'error' : 'saved');
    }, SAVE_DELAY_MS);
  }

  return (
    <div className="gm-notes">
      <label className="label" htmlFor={`gm-notes-${characterId}`}>
        Notas do mestre {state === 'saving' ? '· salvando…' : state === 'saved' ? '· salvo' : ''}
        {state === 'error' && <span className="danger-text"> · erro ao salvar</span>}
      </label>
      <textarea
        id={`gm-notes-${characterId}`}
        className="input"
        rows={6}
        placeholder={body === null ? 'Carregando…' : 'Só você vê isto.'}
        disabled={body === null}
        value={body ?? ''}
        onChange={(e) => {
          setBody(e.target.value);
          save(e.target.value);
        }}
      />
    </div>
  );
}
