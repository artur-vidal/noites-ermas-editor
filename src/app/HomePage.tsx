import { useEffect, useState } from 'react';
import { Link } from 'react-router';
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
      <header>
        <h1 className="page-title">Olá, {profile?.display_name || profile?.username}</h1>
        <p className="hint">
          {isGm ? 'Você é o mestre de Noites Ermas.' : 'Bem-vindo a Noites Ermas.'}
        </p>
      </header>

      <section className="card">
        <h2 className="card-title">{isGm ? 'Fichas do grupo' : 'Sua ficha'}</h2>
        {!characters ? (
          <p className="hint">Carregando…</p>
        ) : characters.length === 0 ? (
          <p className="hint">
            {isGm
              ? 'Nenhuma ficha ainda. Crie contas em Jogadores; cada uma já vem com uma ficha.'
              : 'Você ainda não tem ficha. Fale com o mestre.'}
          </p>
        ) : (
          <ul className="plain-list">
            {characters.map((c) => (
              <li key={c.id}>
                <Link to={`/ficha/${c.id}/ficha`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isGm && (
        <p>
          <Link to="/mestre/jogadores">Gerenciar jogadores →</Link>
        </p>
      )}
    </>
  );
}
