import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import type { PlaybackRow } from './timeline';
import { useMedia, useMediaController } from './mediaContext';
import { VideoFollower } from './videoSync';
import { Button, Icon } from '../../ui';

/**
 * Full-screen cutscene for everyone: fades in from black, no title, a thin progress line and
 * a volume pill that opens on hover/focus. Shows the controller's single (gesture-unlocked)
 * <video> and keeps it on the shared timeline. Only the GM can stop it.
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
      {show && <Progress />}
      {mutedByBrowser && (
        <Button
          icon="volume"
          className="cutscene-unmute"
          onClick={() => followerRef.current?.unmute()}
        >
          Ativar som
        </Button>
      )}
      {controller && (
        <label className="cutscene-vol">
          <Icon name="volume" size={20} label="Volume" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={media.localVolume.video}
            aria-label="Volume da cena"
            onChange={(e) => controller.setLocalVolume('video', Number(e.target.value))}
          />
        </label>
      )}
      {isGm && controller && (
        <Button
          variant="secondary"
          size="sm"
          icon="close"
          className="cutscene-stop"
          onClick={() => void controller.stop('video')}
        >
          Parar cutscene
        </Button>
      )}
    </div>
  );
}

/** A thin glowing line along the bottom that follows the video's position. */
function Progress() {
  const controller = useMediaController();
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!controller) return;
    const el = controller.videoElement();
    let frame = requestAnimationFrame(function tick() {
      const pct = el.duration > 0 ? Math.min(1, el.currentTime / el.duration) : 0;
      if (bar.current) bar.current.style.scale = `${pct} 1`;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [controller]);
  return <span ref={bar} className="cutscene-progress" aria-hidden="true" />;
}
