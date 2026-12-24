import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import type { PlaybackRow } from './timeline';
import { useMedia, useMediaController } from './mediaContext';
import { VideoFollower } from './videoSync';
import { Button, Icon } from '../../ui';
import { ms } from '../../ui/motion/reducedMotion';
import { DURATION } from '../../ui/motion/tokens';

/**
 * Full-screen cutscene for everyone: fades in from black (and out when it ends), no title, no
 * progress bar, and a
 * volume pill that opens on hover/focus. Shows the controller's single (gesture-unlocked)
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
  // When the cutscene ends (or the GM stops it), keep the last frame a moment and fade out.
  const [last, setLast] = useState(media.video);
  const [leaving, setLeaving] = useState(false);
  if (media.video && media.video !== last) {
    setLast(media.video);
    if (leaving) setLeaving(false);
  }
  if (!media.video && last && !leaving) setLeaving(true);
  useEffect(() => {
    if (!leaving) return;
    followerRef.current?.stop();
    controller?.videoElement().pause();
    const t = setTimeout(() => {
      setLeaving(false);
      setLast(null);
    }, ms(DURATION.moment));
    return () => clearTimeout(t);
  }, [leaving, controller]);

  const video = media.video ?? (leaving ? last : null);
  const isGm = profile?.role === 'gm';
  const show = Boolean(video?.loaded && media.joined);
  const row = media.video?.row ?? null;
  useEffect(() => {
    if (row) rowRef.current = row;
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
    <div
      className={`cutscene ${leaving ? 'is-leaving' : ''}`}
      role="dialog"
      aria-label={`Cutscene: ${title}`}
      aria-hidden={leaving || undefined}
    >
      {show ? (
        <div ref={hostRef} className="cutscene-host" />
      ) : (
        <p className="cutscene-wait">
          {media.joined ? 'Carregando a cutscene…' : 'Clique em “Entrar na sessão” para assistir.'}
        </p>
      )}
      {mutedByBrowser && !leaving && (
        <Button
          icon="volume"
          className="cutscene-unmute"
          onClick={() => followerRef.current?.unmute()}
        >
          Ativar som
        </Button>
      )}
      {controller && !leaving && (
        <label
          className="cutscene-vol"
          // A mouse click leaves focus on the slider, which kept the pill open after the mouse
          // left. Drop that focus on leave (keyboard focus, :focus-visible, stays).
          onPointerLeave={(e) => {
            const input = e.currentTarget.querySelector('input');
            if (input && document.activeElement === input && !input.matches(':focus-visible'))
              input.blur();
          }}
        >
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
      {isGm && controller && !leaving && (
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
