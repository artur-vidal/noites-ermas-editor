import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth/context';
import { PresenceContext, type PresenceInfo } from './presence';

/** Shares "I'm online, on this page" with everyone via Supabase Realtime presence. */
export function PresenceProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const location = useLocation();
  const [online, setOnline] = useState<Record<string, PresenceInfo>>({});
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pathRef = useRef(location.pathname);

  useEffect(() => {
    const client = supabase;
    if (!client || !session || !profile) return;
    const channel = client.channel('presenca', { config: { presence: { key: profile.id } } });
    channelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceInfo>();
        const next: Record<string, PresenceInfo> = {};
        for (const [key, metas] of Object.entries(state)) {
          const latest = metas[metas.length - 1];
          if (latest) next[key] = { userId: key, username: latest.username, path: latest.path };
        }
        setOnline(next);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({ username: profile.username, path: pathRef.current });
        }
      });

    return () => {
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [session, profile]);

  // Tell others when this user changes page.
  useEffect(() => {
    pathRef.current = location.pathname;
    if (!profile) return;
    void channelRef.current?.track({ username: profile.username, path: location.pathname });
  }, [location.pathname, profile]);

  return <PresenceContext.Provider value={online}>{children}</PresenceContext.Provider>;
}
