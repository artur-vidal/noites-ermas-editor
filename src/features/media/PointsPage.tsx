import { Link, useNavigate, useParams } from 'react-router';
import { useMedia, useMediaController } from './mediaContext';
import { MEDIA_PATH, rememberMediaTab } from './mediaRoutes';
import { PointsEditor } from './PointsEditor';
import './media.css';

/** GM: the playback-points editor of one track, on its own page (/mestre/midia/pontos/:id). */
export function PointsPage() {
  const { id = '' } = useParams();
  const controller = useMediaController();
  const media = useMedia();
  const navigate = useNavigate();
  if (!controller) return null;

  // Back to the media page, on the Música tab (the editor belongs to it).
  const back = () => {
    rememberMediaTab('music');
    void navigate(MEDIA_PATH);
  };

  return (
    <>
      <header className="page-head media-head">
        <div>
          <p className="eyebrow page-eyebrow">
            <Link to={MEDIA_PATH} onClick={() => rememberMediaTab('music')}>
              Mídia
            </Link>{' '}
            · Música
          </p>
          <h1 className="page-title">Pontos de reprodução</h1>
        </div>
      </header>
      {media.error && <p className="form-error">{media.error}</p>}
      <PointsEditor key={id} assetId={id} onClose={back} />
    </>
  );
}
