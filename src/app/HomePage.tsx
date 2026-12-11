import { useEffect, useState } from 'react';
import { Card, CardLink, EmptyState, Icon, Loading, SkeletonCards } from '../ui';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth/context';
import { PartyOverview } from '../features/gm/PartyOverview';

interface CharacterRow {
  id: string;
  name: string;
  owner_id: string;
}

export function HomePage() {
  const { profile } = useAuth();
  if (profile?.role === 'gm') return <PartyOverview />;
  return <PlayerHome />;
}

function PlayerHome() {
  const { profile } = useAuth();
  const [characters, setCharacters] = useState<CharacterRow[] | null>(null);

  useEffect(() => {
    if (!supabase) return;
    // RLS returns only the player's own sheet, or every sheet for the GM.
    void supabase
      .from('characters')
      .select('id, name, owner_id')
      .order('created_at')
      .then(({ data }) => setCharacters(data ?? []));
  }, []);

  const isGm = profile?.role === 'gm';

  return (
    <>
      <header className="page-head">
        <div>
          <p className="note page-note">{isGm ? 'você é o mestre' : 'bem-vindo de volta'}</p>
          <h1 className="page-title">Olá, {profile?.display_name || profile?.username}</h1>
        </div>
      </header>

      {!characters ? (
        <Loading>
          <SkeletonCards count={2} min={280} />
        </Loading>
      ) : characters.length === 0 ? (
        <Card>
          <EmptyState icon="sheet" title="Você ainda não tem ficha.">
            O mestre cria a ficha e ela aparece aqui.
          </EmptyState>
        </Card>
      ) : (
        <div className="home-sheets">
          {characters.map((c, i) => (
            <CardLink key={c.id} to={`/ficha/${c.id}/ficha`} aria-label={`Abrir ${c.name}`}>
              <Card appear={i} eyebrow="Sua ficha" title={c.name}>
                <span className="small home-open">
                  Abrir a ficha <Icon name="chevron-right" size={14} />
                </span>
              </Card>
            </CardLink>
          ))}
        </div>
      )}
    </>
  );
}
