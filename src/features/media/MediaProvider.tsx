import { useEffect, useMemo, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import { MediaController } from './controller';
import { CutsceneOverlay } from './CutsceneOverlay';
import { MediaContext } from './mediaContext';
import { MediaDock } from './MediaDock';

/** One media session per logged-in tab: follows playback and plays it in sync. */
export function MediaProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  // Depend on who the user is, not on the profile object: auth events (e.g. the hourly token
  // refresh) replace that object, and recreating the controller would cut playback.
  const id = profile?.id;
  const username = profile ? profile.display_name || profile.username : '';
  const isGm = profile?.role === 'gm';
  const controller = useMemo(
    () => (supabase && id ? new MediaController(supabase, { id, username, isGm }) : null),
    [id, username, isGm],
  );

  useEffect(() => {
    if (!controller) return;
    void controller.start();
    // Exposed for the e2e sync test and for debugging in the browser console.
    (window as unknown as { __media?: MediaController }).__media = controller;
    return () => controller.dispose();
  }, [controller]);

  return (
    <MediaContext.Provider value={controller}>
      {children}
      {controller && (
        <>
          <MediaDock />
          <CutsceneOverlay />
        </>
      )}
    </MediaContext.Provider>
  );
}
