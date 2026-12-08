import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import type { PlaybackRow } from './timeline';
import { useMedia, useMediaController } from './mediaContext';
import { VideoFollower } from './videoSync';

/**
 * Full-screen cutscene for everyone. Shows the controller's single (gesture-unlocked) <video>
 * and keeps it on the shared timeline. Only the GM can stop it.
 */
export function CutsceneOverlay() {
  const controller = useMediaController();
  const media = useMedia();
  const { profile } = useAuth();
  const hostRef = useRef<HTMLDivElement>(null);
  const followerRef = useRef<VideoFollower | null>(null);
  const rowRef = useRef<PlaybackRow | null>(null);
  const [mutedByBrowser, setMutedByBrowser] = useState(false);
  const video = media.video;
  const isGm = profile?.role === 'gm';
  const show = Boolean(video?.loaded && media.joined);
  const row = video?.row ?? null;
  useEffect(() => {
    rowRef.current = row;
  }, [row]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !controller || !show) return;
    const el = controller.videoElement();
    host.appendChild(el);
    const follower = new VideoFollower({
      el,
      clock: controller.clock,
      getRow: () => rowRef.current,
      getVolume: () => controller.engine.videoVolume(),
      onMutedByBrowser: setMutedByBrowser,
    });
    followerRef.current = follower;
    follower.start();
    return () => {
      follower.stop();
      followerRef.current = null;
      el.muted = false;
      el.remove();
      setMutedByBrowser(false);
    };
  }, [controller, show]);

  if (!video) return null;
  const title = video.asset?.title ?? 'Cutscene';

  return (
    <div className="cutscene" role="dialog" aria-label={`Cutscene: ${title}`}>
      {show ? (
        <div ref={hostRef} className="cutscene-host" />
      ) : (
        <p className="cutscene-wait">
          {media.joined ? 'Carregando a cutscene…' : 'Clique em “Entrar na sessão” para assistir.'}
        </p>
      )}
      {mutedByBrowser && (
        <button
          type="button"
          className="btn cutscene-unmute"
          onClick={() => followerRef.current?.unmute()}
        >
          🔊 Ativar som
        </button>
      )}
      {isGm && controller && (
        <button
          type="button"
          className="btn-ghost cutscene-stop"
          onClick={() => void controller.stop('video')}
        >
          Parar cutscene
        </button>
      )}
    </div>
  );
}
