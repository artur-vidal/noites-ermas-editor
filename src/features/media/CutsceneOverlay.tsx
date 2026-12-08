import { useEffect, useRef } from 'react';
import { useAuth } from '../../app/auth/context';
import { driftCorrection, positionAt } from './timeline';
import { useMedia, useMediaController } from './mediaContext';

const CORRECT_EVERY_MS = 250;

/**
 * Full-screen cutscene for everyone. The <video> follows the shared timeline: it starts at the
 * scheduled instant and keeps correcting drift (small: playback rate; large: jump).
 * Only the GM can stop it.
 */
export function CutsceneOverlay() {
  const controller = useMediaController();
  const media = useMedia();
  const { profile } = useAuth();
  const ref = useRef<HTMLVideoElement>(null);
  const video = media.video;
  const isGm = profile?.role === 'gm';

  useEffect(() => {
    const el = ref.current;
    if (!el || !controller || !video?.url) return;
    const row = video.row;
    el.volume = Math.min(1, Math.max(0, controller.engine.videoVolume()));

    const step = () => {
      const now = controller.clock.now();
      const durationMs = Number.isFinite(el.duration) ? el.duration * 1000 : null;
      const pos = positionAt(row, now, durationMs);
      if (!pos.active || row.status === 'paused') {
        if (!el.paused) el.pause();
        if (row.status === 'paused') el.currentTime = row.offset_ms / 1000;
        return;
      }
      if (pos.waitMs > 0) {
        // Hold on the first frame until the scheduled start.
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime * 1000 - pos.positionMs) > 30)
          el.currentTime = pos.positionMs / 1000;
        return;
      }
      if (el.paused) {
        el.currentTime = pos.positionMs / 1000;
        void el.play().catch(() => {});
        return;
      }
      const fix = driftCorrection(pos.positionMs, el.currentTime * 1000);
      if (fix.seekTo !== null) el.currentTime = fix.seekTo / 1000;
      if (el.playbackRate !== fix.rate) el.playbackRate = fix.rate;
    };

    // Precise start: also schedule a step right at the start instant.
    const wait = positionAt(row, controller.clock.now(), null).waitMs;
    const t0 = wait > 0 ? setTimeout(step, wait) : null;
    const id = setInterval(step, CORRECT_EVERY_MS);
    step();
    return () => {
      clearInterval(id);
      if (t0) clearTimeout(t0);
    };
  }, [controller, video?.url, video?.row]);

  if (!video) return null;
  const title = video.asset?.title ?? 'Cutscene';

  return (
    <div className="cutscene" role="dialog" aria-label={`Cutscene: ${title}`}>
      {video.url && media.joined ? (
        <video ref={ref} src={video.url} className="cutscene-video" playsInline preload="auto" />
      ) : (
        <p className="cutscene-wait">
          {media.joined ? 'Carregando a cutscene…' : 'Clique em “Entrar na sessão” para assistir.'}
        </p>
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
