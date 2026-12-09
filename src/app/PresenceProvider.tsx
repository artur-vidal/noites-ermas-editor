import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth/context';
import { PresenceContext, type PresenceInfo } from './presence';

let teardown: Promise<unknown> = Promise.resolve();

/** Shares "I'm online, on this page" with everyone via Supabase Realtime presence. */
export function PresenceProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const location = useLocation();
  const [online, setOnline] = useState<Record<string, PresenceInfo>>({});
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pathRef = useRef(location.pathname);

  const userId = profile?.id;
  const username = profile?.username;
  const loggedIn = Boolean(session);

  useEffect(() => {
    const client = supabase;
    if (!client || !loggedIn || !userId || !username) return;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    // Wait for a previous "presenca" channel to be removed (same topic is reused by supabase-js).
    void teardown.then(() => {
      if (cancelled) return;
      channel = client.channel('presenca', {
        config: { private: true, presence: { key: userId } },
      });
      channelRef.current = channel;
      subscribe(channel);
    });

    function subscribe(channel: RealtimeChannel) {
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
            void channel.track({ username, path: pathRef.current });
          }
        });
    }

    return () => {
      cancelled = true;
      channelRef.current = null;
      if (channel) teardown = Promise.all([teardown, client.removeChannel(channel)]);
    };
  }, [loggedIn, userId, username]);

  // Tell others when this user changes page.
  useEffect(() => {
    pathRef.current = location.pathname;
    if (!username) return;
    void channelRef.current?.track({ username, path: location.pathname });
  }, [location.pathname, username]);

  return <PresenceContext.Provider value={online}>{children}</PresenceContext.Provider>;
}
