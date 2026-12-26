import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import type { PlaybackRow } from './timeline';
import { useMedia, useMediaController } from './mediaContext';
import { VideoFollower } from './videoSync';
import { Button, Icon } from '../../ui';
import { ms } from '../../ui/motion/reducedMotion';
import { PHONE, useMediaQuery } from '../../ui/useMediaQuery';

/** Phones, upright or turned sideways (wider than PHONE), and other touch screens. */
const TOUCH_OR_PHONE = `${PHONE}, (hover: none) and (pointer: coarse)`;
import { DURATION } from '../../ui/motion/tokens';

/**
 * Material Symbols "screen_rotation" (outlined, weight 300; Apache 2.0, Google): the usual
 * "turn your phone" sign. Our own set has no glyph that means this.
 */
const ROTATE_PATH =
  'M519.08-212.54 211.77-519.85q-17.61-19.01-17.61-43.96 0-24.96 17.61-43.81l144.08-143.84q17.61-18.85 43.25-18.85 25.65 0 44.9 18.85l307.31 307.69q18.23 18.23 18.23 43.89 0 25.65-18.23 43.88L606.85-212.54q-17.62 19.23-43.28 19.23t-44.49-19.23Zm35.23-29.38q3.46 3.46 8.84 3.46 5.39 0 8.85-3.46l148.92-149.31q3.46-3.46 3.46-8.85 0-5.38-3.46-8.84L408.77-721.69q-3.46-3.46-8.85-3.46-5.38 0-8.84 3.46L241.77-572.77q-3.46 3.46-3.46 8.85 0 5.38 3.46 8.84l312.54 313.16ZM478.38-19.39q-94.37 0-177.87-35.89-83.49-35.89-146.04-98.57-62.55-62.69-98.51-146.34Q20-383.84 20-478.38h45.39q0 81.92 30.23 154.76 30.23 72.85 82.73 128.16t123.69 88.77q71.19 33.46 152.88 37.61l-140-139.61 32.62-32.62L560.15-29.08q-19.98 5.46-40.54 7.58-20.55 2.11-41.23 2.11Zm416.23-458.99q0-82.31-29.73-155.16T782.96-762q-52.19-55.62-123.08-89.58-70.88-33.96-152.57-38.11l138.38 138.38-32.61 32.62-212.23-212.23q19.15-4.85 38.57-6.96 19.43-2.12 38.96-2.12 95.77 0 179.62 36.27 83.85 36.27 146.65 99.08 62.81 62.8 99.08 146.65Q940-574.15 940-478.38h-45.39ZM481.85-482Z';

/**
 * Full-screen cutscene for everyone: fades in from black (and out when it ends), no title, no
 * progress bar, and a
 * volume pill that opens on hover/focus (on phones, a mute button). Shows the controller's single (gesture-unlocked)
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
  // Phones and touch screens: a mute button instead of the slider. Muted plays at 0; unmuting goes back to the
  // volume set in the media controls (that setting itself is never touched).
  const phone = useMediaQuery(TOUCH_OR_PHONE);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  useEffect(() => {
    mutedRef.current = phone && muted;
  }, [phone, muted]);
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
      getVolume: () => (mutedRef.current ? 0 : controller.engine.videoVolume()),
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
      {show && !leaving && (
        // Phones held upright: shown for 1s, then fades out over 1s (CSS; never blocks a tap).
        <p className="cutscene-rotate" aria-hidden="true">
          <svg width="40" height="40" viewBox="0 -960 960 960" fill="currentColor">
            <path d={ROTATE_PATH} />
          </svg>
          <span>Gire o celular para ver em tela cheia</span>
        </p>
      )}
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
      {controller && !leaving && phone && (
        <button
          type="button"
          className="cutscene-vol is-toggle"
          aria-pressed={muted}
          aria-label={muted ? 'Ativar o som da cena' : 'Tirar o som da cena'}
          onClick={() => {
            const next = !muted;
            setMuted(next);
            // At once, not on the follower's next tick.
            mutedRef.current = next;
            controller.videoElement().volume = next ? 0 : controller.engine.videoVolume();
          }}
        >
          <Icon name={muted ? 'volume-off' : 'volume'} size={20} />
        </button>
      )}
      {controller && !leaving && !phone && (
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
