import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import { deliveryKey, preload, signedImageUrl, type Handout } from './handouts';
import { HandoutContext } from './handoutContext';
import { HandoutOverlay, type Shown } from './HandoutOverlay';

/**
 * Players: every handout the GM sends pops up (one after another). The GM gets `preview` to
 * see one the way players will.
 */
export function HandoutProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const isPlayer = profile !== null && profile.role !== 'gm';
  const [queue, setQueue] = useState<Shown[]>([]);
  const seen = useRef(new Set<string>());

  const enqueue = useCallback(async (h: Handout, key: string, localUrl?: string | null) => {
    const url = localUrl ?? (h.imagem ? await signedImageUrl(h.imagem) : null);
    if (url) await preload(url);
    setQueue((q) => [...q, { key, handout: h, url }]);
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !isPlayer) return;
    const channel = client
      .channel('handouts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'handouts' }, (p) => {
        if (p.eventType === 'DELETE') return;
        const h = p.new as Handout;
        if (!h.sent_at) return;
        const key = deliveryKey(h);
        if (seen.current.has(key)) return;
        seen.current.add(key);
        void enqueue(h, key);
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [userId, isPlayer, enqueue]);

  const preview = useCallback(
    (h: Handout, localUrl?: string | null) =>
      void enqueue(h, `preview-${h.id}-${Date.now()}`, localUrl),
    [enqueue],
  );
  const value = useMemo(() => ({ preview }), [preview]);

  return (
    <HandoutContext.Provider value={value}>
      {children}
      {queue[0] && (
        <HandoutOverlay
          key={queue[0].key}
          shown={queue[0]}
          onDone={() => setQueue((q) => q.slice(1))}
        />
      )}
    </HandoutContext.Provider>
  );
}
