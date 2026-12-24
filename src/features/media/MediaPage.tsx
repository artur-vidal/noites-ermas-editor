import { useState } from 'react';
import { Tip } from '../../ui';
import { SubTabs } from '../../ui/Tabs/SubTabs';
import { AmbienceTab } from './AmbienceTab';
import { useMedia, useMediaController } from './mediaContext';
import { MEDIA_TAB_KEY as TAB_KEY } from './mediaRoutes';
import { MusicTab } from './MusicTab';
import { SfxTab } from './SfxTab';
import { VideoTab } from './VideoTab';
import { Equalizer } from './Waveform';
import './media.css';

type TabId = 'music' | 'ambience' | 'sfx' | 'video';
const TABS: { id: TabId; label: string }[] = [
  { id: 'music', label: 'Música' },
  { id: 'ambience', label: 'Ambiente' },
  { id: 'sfx', label: 'Efeitos' },
  { id: 'video', label: 'Cutscenes' },
];

function initialTab(): TabId {
  try {
    const t = sessionStorage.getItem(TAB_KEY);
    if (TABS.some((x) => x.id === t)) return t as TabId;
  } catch {
    // storage unavailable
  }
  return 'music';
}

/** GM: music, ambience, sound effects and cutscenes, one tab each. */
export function MediaPage() {
  const controller = useMediaController();
  const media = useMedia();
  const [tab, setTabState] = useState<TabId>(initialTab);
  if (!controller) return null;

  const setTab = (t: string) => {
    setTabState(t as TabId);
    try {
      sessionStorage.setItem(TAB_KEY, t);
    } catch {
      // storage unavailable
    }
  };
  const on = (id: TabId) =>
    id !== 'sfx' && media.rows[id === 'video' ? 'video' : id]?.status === 'playing';
  const items = TABS.map((t) => ({ ...t, badge: on(t.id) ? <Equalizer /> : undefined }));

  return (
    <>
      <header className="page-head media-head">
        <div>
          <p className="eyebrow page-eyebrow">Toca para todos os jogadores</p>
          <h1 className="page-title page-title-tip">
            Mídia
            <Tip label="Ajuda: sobre esta página">
              Música e cutscenes começam quando você aperta Começar, depois que todos que entraram
              na sessão carregarem. Ambiente e efeitos tocam na hora. Relógio sincronizado com ±
              {Number.isFinite(controller.clock.error) ? Math.round(controller.clock.error) : '…'}{' '}
              ms.
            </Tip>
          </h1>
        </div>
        <SubTabs items={items} value={tab} onChange={setTab} label="Canais de mídia" />
      </header>
      {!media.joined && (
        <p className="form-notice">
          Para ouvir também, clique em “Entrar na sessão” no canto da tela (opcional para
          controlar).
        </p>
      )}
      {media.error && <p className="form-error">{media.error}</p>}
      <div key={tab} className="media-tab" role="tabpanel">
        {tab === 'music' && <MusicTab />}
        {tab === 'ambience' && <AmbienceTab />}
        {tab === 'sfx' && <SfxTab />}
        {tab === 'video' && <VideoTab />}
      </div>
    </>
  );
}
