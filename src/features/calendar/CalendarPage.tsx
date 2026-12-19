import { Button, Card, Icon, Tip } from '../../ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import {
  blockOf,
  CAMPAIGN_START,
  longDate,
  NOTE_BLOCKS,
  type NoteBlock,
  MARK_COLORS,
  MONTHS,
  monthGrid,
  nextPeriod,
  parts,
  periodLabel,
  PERIODS,
  shiftMonth,
  toIso,
  WEEKDAYS_SHORT,
  type CalendarMark,
  type MarkColor,
  type Period,
} from './calendar';
import { useCalendar } from './calendarContext';
import './calendar.css';
import { useConfirm } from '../../ui';

const COLOR_LABEL: Record<MarkColor, string> = {
  verde: 'Verde',
  azul: 'Azul',
  amarelo: 'Amarelo',
  vermelho: 'Vermelho',
  roxo: 'Roxo',
};

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The in-game calendar. Everyone: today and marked days. GM: marks, today, private notes. */
export function CalendarPage() {
  const isGm = useAuth().profile?.role === 'gm';
  const { state, marks, loadMarks, patchState } = useCalendar();
  useEffect(loadMarks, [loadMarks]);
  const start = state?.hoje ? parts(state.hoje) : CAMPAIGN_START;
  const [view, setView] = useState<{ y: number; m: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const shown = view ?? { y: start.y, m: start.m };
  const day = selected ?? state?.hoje ?? toIso(shown.y, shown.m, 1);
  const notes = useMonthNotes(isGm, shown.y, shown.m);

  const byDay = new Map<string, CalendarMark[]>();
  for (const m of marks) byDay.set(m.dia, [...(byDay.get(m.dia) ?? []), m]);

  const now = state ? PERIODS.findIndex((p) => p.key === state.periodo) : -1;

  async function saveState(change: { hoje?: string | null; periodo?: Period }) {
    patchState(change);
    await supabase?.from('calendar_state').update(change).eq('id', 1);
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Calendário da campanha</p>
          <div className="cal-month-nav">
            <Button
              variant="ghost"
              icon="chevron-left"
              aria-label="Mês anterior"
              onClick={() => setView(shiftMonth(shown.y, shown.m, -1))}
            />
            <h1 className="page-title cal-month-title">
              {capitalize(MONTHS[shown.m - 1] ?? '')} de {shown.y}
            </h1>
            <Button
              variant="ghost"
              icon="chevron-right"
              aria-label="Próximo mês"
              onClick={() => setView(shiftMonth(shown.y, shown.m, 1))}
            />
            {state?.hoje && (view !== null || selected !== null) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setView(null);
                  setSelected(null);
                }}
              >
                Ir para hoje
              </Button>
            )}
          </div>
        </div>
        {isGm && state && (
          <div className="page-actions">
            <Button
              icon="moon"
              disabled={!state.hoje}
              onClick={() => state.hoje && void saveState(nextPeriod(state.hoje, state.periodo))}
            >
              Avançar período
            </Button>
          </div>
        )}
      </header>

      <Card className="cal-month">
        <table className="cal-grid" aria-label={`${MONTHS[shown.m - 1]} de ${shown.y}`}>
          <thead>
            <tr>
              {WEEKDAYS_SHORT.map((w) => (
                <th key={w} scope="col">
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(shown.y, shown.m).map((week, i) => (
              <tr key={i}>
                {week.map((iso, j) =>
                  iso ? (
                    <td key={iso}>
                      <button
                        type="button"
                        className={[
                          'cal-day',
                          iso === state?.hoje ? 'is-today' : '',
                          iso === day ? 'is-selected' : '',
                        ].join(' ')}
                        aria-label={`${longDate(iso)}${iso === state?.hoje ? ' (hoje)' : ''}`}
                        aria-pressed={iso === day}
                        onClick={() => setSelected(iso)}
                      >
                        <span className="cal-day-top">
                          <span className="cal-num">{parts(iso).d}</span>
                          {notes.has(iso) && (
                            <span className="cal-noted" title="Tem anotações">
                              <Icon name="edit" size={12} label="Tem anotações" />
                            </span>
                          )}
                        </span>
                        <span className="cal-marks">
                          {(byDay.get(iso) ?? []).map((m) => (
                            <span
                              key={m.id}
                              className={`cal-mark cor-${m.cor} ${m.oculta ? 'is-hidden' : ''}`}
                            >
                              {m.titulo}
                            </span>
                          ))}
                        </span>
                      </button>
                    </td>
                  ) : (
                    <td key={`x${j}`} />
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="cal-below">
        {state && (
          <Card
            tone="lit"
            eyebrow="Hoje na campanha"
            title={state.hoje ? longDate(state.hoje) : 'Sem dia definido'}
            className="cal-today"
          >
            <ol className="cal-periods" aria-label="Períodos do dia">
              {PERIODS.map((p, i) => {
                const label = i === now ? 'agora' : i < now ? 'passou' : '';
                return (
                  <li
                    key={p.key}
                    className={i === now ? 'is-now' : i < now ? 'is-past' : ''}
                    aria-current={i === now ? 'time' : undefined}
                  >
                    {isGm ? (
                      <button
                        type="button"
                        className="cal-period-btn"
                        onClick={() => void saveState({ periodo: p.key })}
                      >
                        <span>{p.label}</span>
                        <span className="small">{label}</span>
                      </button>
                    ) : (
                      <>
                        <span>{p.label}</span>
                        <span className="small">{label}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
        )}

        <DayPanel day={day} marks={byDay.get(day) ?? []} isGm={isGm} />

        {isGm && (
          <Card
            tone="sunken"
            eyebrow={longDate(day)}
            title="Notas do mestre"
            className="cal-notes-card"
          >
            <DayNotes key={day} day={day} onChanged={notes.refresh} />
          </Card>
        )}
      </div>
    </>
  );
}

/** GM: days of the shown month that have notes (for the ✎ in the grid). */
function useMonthNotes(isGm: boolean, y: number, m: number) {
  const [days, setDays] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!isGm || !supabase) return;
    let cancelled = false;
    void supabase
      .from('calendar_notes')
      .select('dia')
      .gte('dia', toIso(y, m, 1))
      .lte('dia', toIso(y, m + 1, 0))
      .then(({ data }) => {
        if (!cancelled && data) setDays(new Set((data as { dia: string }[]).map((r) => r.dia)));
      });
    return () => {
      cancelled = true;
    };
  }, [isGm, y, m, tick]);
  return { has: (d: string) => days.has(d), refresh: () => setTick((t) => t + 1) };
}

function DayPanel({ day, marks, isGm }: { day: string; marks: CalendarMark[]; isGm: boolean }) {
  const confirm = useConfirm();
  const me = useAuth().profile?.id ?? null;
  const canEdit = (m: CalendarMark) => isGm || (me !== null && m.autor === me);
  const { state, patchState, patchMarks } = useCalendar();
  const isToday = state?.hoje === day;

  async function removeMark(m: CalendarMark) {
    if (
      !(await confirm({
        title: `Apagar a marcação "${m.titulo}"?`,
        tone: 'danger',
        confirmLabel: 'Apagar',
      }))
    )
      return;
    patchMarks((l) => l.filter((x) => x.id !== m.id));
    await supabase?.from('calendar_marks').delete().eq('id', m.id);
  }

  async function toggleHidden(m: CalendarMark) {
    patchMarks((l) => l.map((x) => (x.id === m.id ? { ...x, oculta: !x.oculta } : x)));
    await supabase?.from('calendar_marks').update({ oculta: !m.oculta }).eq('id', m.id);
  }

  return (
    <Card
      aria-label="Dia selecionado"
      className="cal-day-panel"
      eyebrow={isToday && state ? `Hoje · ${periodLabel(state.periodo)}` : 'Dia escolhido'}
      title={longDate(day)}
      actions={
        isGm &&
        !isToday && (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              patchState({ hoje: day });
              await supabase?.from('calendar_state').update({ hoje: day }).eq('id', 1);
            }}
          >
            Marcar como hoje
          </Button>
        )
      }
    >
      {marks.length === 0 ? (
        <p className="small cal-empty">Nada marcado neste dia.</p>
      ) : (
        <ul className="plain-list cal-mark-list">
          {marks.map((m) => (
            <li key={m.id} className={`cal-mark-item cor-${m.cor} ${m.oculta ? 'is-hidden' : ''}`}>
              <div className="cal-mark-head">
                <strong>{m.titulo}</strong>
                {m.oculta && <span className="hint"> · oculta dos jogadores</span>}
                {m.autor_nome && <span className="hint"> · por {m.autor_nome}</span>}
              </div>
              {m.descricao && <p className="cal-mark-desc">{m.descricao}</p>}
              {canEdit(m) && (
                <div className="row-wrap">
                  {isGm && (
                    <button
                      type="button"
                      className="vg-btn vg-btn-secondary vg-btn-sm"
                      onClick={() => void toggleHidden(m)}
                    >
                      {m.oculta ? 'Mostrar aos jogadores' : 'Ocultar dos jogadores'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="vg-btn vg-btn-ghost is-danger vg-btn-sm"
                    aria-label={`Apagar ${m.titulo}`}
                    onClick={() => void removeMark(m)}
                  >
                    Apagar
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <MarkForm day={day} isGm={isGm} />
    </Card>
  );
}

/** Everyone marks days; the GM can also hide a mark from the players. */
function MarkForm({ day, isGm }: { day: string; isGm: boolean }) {
  const { patchMarks } = useCalendar();
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [cor, setCor] = useState<MarkColor>('verde');
  const [oculta, setOculta] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !titulo.trim()) return;
    const mark = {
      dia: day,
      titulo: titulo.trim(),
      descricao: descricao.trim(),
      cor,
      oculta: isGm && oculta,
    };
    // Clear right away so the next mark can be typed while this one saves.
    setTitulo('');
    setDescricao('');
    setOculta(false);
    setError(null);
    const { data, error: err } = await supabase
      .from('calendar_marks')
      .insert(mark)
      .select('id, dia, titulo, descricao, cor, oculta, autor, autor_nome')
      .single();
    if (err || !data) {
      setError(err?.message ?? 'Erro ao salvar');
      setTitulo((t) => t || mark.titulo);
      setDescricao((t) => t || mark.descricao);
      return;
    }
    patchMarks((l) => [...l.filter((m) => m.id !== data.id), data as CalendarMark]);
  }

  return (
    <form className="cal-mark-form" onSubmit={(e) => void submit(e)} aria-label="Nova marcação">
      <h3 className="sub cal-form-title">
        Marcar este dia
        {!isGm && <Tip label="Ajuda: quem vê">Todos na mesa veem as marcações.</Tip>}
      </h3>
      <label className="label">
        Título
        <input
          className="input"
          value={titulo}
          maxLength={80}
          placeholder="Ex.: Prova de meio de ano"
          onChange={(e) => setTitulo(e.target.value)}
        />
      </label>
      <label className="label">
        Descrição
        <input
          className="input"
          value={descricao}
          maxLength={1000}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </label>
      <div className="cal-colors" role="radiogroup" aria-label="Cor">
        {MARK_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={cor === c}
            aria-label={COLOR_LABEL[c]}
            className={`cal-swatch cor-${c}`}
            onClick={() => setCor(c)}
          />
        ))}
      </div>
      {isGm ? (
        <label className="dice-check">
          <input type="checkbox" checked={oculta} onChange={(e) => setOculta(e.target.checked)} />
          Oculta dos jogadores
        </label>
      ) : null}
      {error && <p className="form-error">{error}</p>}
      <button type="submit" className="vg-btn vg-btn-primary vg-btn-md" disabled={!titulo.trim()}>
        Marcar
      </button>
    </form>
  );
}

type NoteKey = 'dia' | NoteBlock;
const NOTE_FIELDS: { key: NoteKey; label: string }[] = [
  { key: 'dia', label: 'O dia todo' },
  ...NOTE_BLOCKS.map((b) => ({ key: b.key as NoteKey, label: b.label })),
];

/** GM-only notes for a day: one for the whole day and one per period. Saved as you type. */
function DayNotes({ day, onChanged }: { day: string; onChanged: () => void }) {
  const { state } = useCalendar();
  const [texts, setTexts] = useState<Partial<Record<NoteKey, string>> | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const timers = useRef<Partial<Record<NoteKey, ReturnType<typeof setTimeout>>>>({});

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from('calendar_notes')
      .select('periodo, texto')
      .eq('dia', day)
      .then(({ data }) => {
        if (cancelled) return;
        setTexts(
          Object.fromEntries(
            ((data ?? []) as { periodo: NoteKey; texto: string }[]).map((r) => [
              r.periodo,
              r.texto,
            ]),
          ),
        );
      });
    const pending = timers.current;
    return () => {
      cancelled = true;
      Object.values(pending).forEach((t) => clearTimeout(t));
    };
  }, [day]);

  function change(key: NoteKey, value: string) {
    setTexts((t) => ({ ...t, [key]: value }));
    setStatus('saving');
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(async () => {
      if (!supabase) return;
      const { error } = value.trim()
        ? await supabase
            .from('calendar_notes')
            .upsert({ dia: day, periodo: key, texto: value, updated_at: new Date().toISOString() })
        : await supabase.from('calendar_notes').delete().eq('dia', day).eq('periodo', key);
      setStatus(error ? 'error' : 'saved');
      onChanged();
    }, 700);
  }

  return (
    <section className="cal-notes" aria-label="Anotações do mestre">
      <div className="cal-notes-head">
        <span className="small" role="status">
          {texts === null
            ? 'Carregando…'
            : status === 'saving'
              ? 'Salvando…'
              : status === 'error'
                ? 'Erro ao salvar'
                : 'Só você vê · salvo'}
        </span>
      </div>
      {texts !== null &&
        NOTE_FIELDS.map((f) => (
          <label
            key={f.key}
            className={`label cal-note ${state?.hoje === day && blockOf(state.periodo) === f.key ? 'is-now' : ''}`}
          >
            {f.label}
            <textarea
              className="input"
              rows={f.key === 'dia' ? 3 : 2}
              value={texts[f.key] ?? ''}
              placeholder={f.key === 'dia' ? 'Resumo do dia…' : 'O que aconteceu…'}
              onChange={(e) => change(f.key, e.target.value)}
            />
          </label>
        ))}
    </section>
  );
}
