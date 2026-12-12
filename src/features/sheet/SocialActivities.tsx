import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { Button, EmptyState, Loading, SkeletonRows, Tip, useConfirm } from '../../ui';
import { useCalendar } from '../calendar/calendarContext';
import { shortDate } from '../calendar/calendar';
import { useSheetActions, useSheet } from './context';
import { SOCIAL_SKILLS, type SocialSkill } from './schema';

interface Activity {
  id: string;
  dia: string | null;
  atividade: string;
  habilidade: SocialSkill;
  pontos: number;
  created_at: string;
}

const COLUMNS = 'id, dia, atividade, habilidade, pontos, created_at';
const LABEL = Object.fromEntries(SOCIAL_SKILLS.map((s) => [s.key, s.label])) as Record<
  SocialSkill,
  string
>;
const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);

/** Points per skill over the whole log. */
function totalsBySkill(list: { habilidade: SocialSkill; pontos: number }[]) {
  const t = new Map<SocialSkill, number>();
  for (const a of list) t.set(a.habilidade, (t.get(a.habilidade) ?? 0) + a.pontos);
  return SOCIAL_SKILLS.filter((s) => t.get(s.key)).map((s) => ({ ...s, total: t.get(s.key)! }));
}

/**
 * GM only: what earned this character Social Skill points. Logging an activity adds its points
 * to the sheet; removing it takes them back.
 */
export function SocialActivities({ characterId }: { characterId: string }) {
  const confirm = useConfirm();
  const sheet = useSheet();
  const { set } = useSheetActions();
  const { state } = useCalendar();
  const [list, setList] = useState<Activity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [atividade, setAtividade] = useState('');
  const [habilidade, setHabilidade] = useState<SocialSkill>('conhecimento');
  const [pontos, setPontos] = useState('1');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from('social_activities')
      .select(COLUMNS)
      .eq('character_id', characterId)
      .order('created_at', { ascending: false })
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError(err.message);
        else setList(data as Activity[]);
      });
    return () => {
      cancelled = true;
    };
  }, [characterId]);

  /** Adds `n` to the skill's additional points on the sheet (synced like any other edit). */
  function addPoints(skill: SocialSkill, n: number) {
    const now = sheet.ficha.social[skill]?.adicionais ?? 0;
    set(['ficha', 'social', skill, 'adicionais'], Math.max(0, now + n));
  }

  const n = Number(pontos);
  const valid = atividade.trim() !== '' && Number.isInteger(n) && n !== 0 && Math.abs(n) <= 99;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !valid || busy) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('social_activities')
      .insert({
        character_id: characterId,
        dia: state?.hoje ?? null,
        atividade: atividade.trim(),
        habilidade,
        pontos: n,
      })
      .select(COLUMNS)
      .single();
    setBusy(false);
    if (err || !data) {
      setError(err?.message ?? 'Erro ao salvar');
      return;
    }
    addPoints(habilidade, n);
    setList((l) => [data as Activity, ...(l ?? [])]);
    setAtividade('');
    setPontos('1');
  }

  async function remove(a: Activity) {
    const ok = await confirm({
      title: `Apagar "${a.atividade}"?`,
      body: `Os ${signed(a.pontos)} pontos de ${LABEL[a.habilidade]} saem da ficha.`,
      tone: 'danger',
      confirmLabel: 'Apagar',
    });
    if (!ok || !supabase) return;
    const { error: err } = await supabase.from('social_activities').delete().eq('id', a.id);
    if (err) {
      setError(err.message);
      return;
    }
    addPoints(a.habilidade, -a.pontos);
    setList((l) => l?.filter((x) => x.id !== a.id) ?? l);
  }

  const totals = list ? totalsBySkill(list) : [];

  return (
    <section className="card social-log" aria-label="Atividades sociais">
      <h2 className="card-title card-title-tip">
        Atividades sociais
        <Tip label="Ajuda: registro de atividades">
          Só o mestre vê. Registrar uma atividade soma os pontos nos adicionais da habilidade
          social; apagar o registro tira os pontos de volta.
        </Tip>
      </h2>

      <form className="social-log-form" onSubmit={(e) => void add(e)} aria-label="Nova atividade">
        <label className="label social-log-what">
          Atividade
          <input
            className="input"
            value={atividade}
            maxLength={200}
            placeholder="Ex.: Estudou na biblioteca"
            onChange={(e) => setAtividade(e.target.value)}
          />
        </label>
        <label className="label">
          Habilidade
          <select
            className="input"
            value={habilidade}
            onChange={(e) => setHabilidade(e.target.value as SocialSkill)}
          >
            {SOCIAL_SKILLS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="label social-log-pts">
          Pontos
          <input
            className="input num"
            inputMode="numeric"
            value={pontos}
            onChange={(e) => setPontos(e.target.value.replace(/[^\d-]/g, ''))}
          />
        </label>
        <Button type="submit" variant="secondary" icon="plus" disabled={!valid || busy}>
          Registrar
        </Button>
      </form>
      {error && <p className="form-error">{error}</p>}

      {totals.length > 0 && (
        <p className="small social-log-totals" aria-label="Total por habilidade">
          {totals.map((t) => (
            <span key={t.key}>
              {t.label} <b>{signed(t.total)}</b>
            </span>
          ))}
        </p>
      )}

      {list === null ? (
        <Loading>
          <SkeletonRows rows={3} trail lines={1} />
        </Loading>
      ) : list.length === 0 ? (
        <EmptyState icon="lists" title="Nenhuma atividade registrada." />
      ) : (
        <ul className="plain-list social-log-list" aria-label="Atividades registradas">
          {list.map((a) => (
            <li key={a.id} className="social-log-item">
              <span className="data social-log-day">{a.dia ? shortDate(a.dia) : '—'}</span>
              <span className="social-log-name">{a.atividade}</span>
              <span className="social-log-gain">
                {LABEL[a.habilidade]} <b>{signed(a.pontos)}</b>
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                aria-label={`Apagar atividade ${a.atividade}`}
                onClick={() => void remove(a)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
