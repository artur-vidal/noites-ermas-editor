import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { classDef, RESET_LABEL, usesMax } from '../../rules/classes';
import { Button, Card, EmptyState, Field, Input, Note, TextArea } from '../../ui';
import { useGameLists, useListRows, listsApi } from './gameListsContext';
import { classDescription, type ClassDescription } from './classDescription';
import './classDescription.css';

/**
 * The long reading page of a class ("Ver descrição" from a sheet). Listas → Classes shows the
 * same article beside the list. The book text is data typed in the app by the GM, never code.
 */
export function ClassDescriptionPage() {
  const { key = '' } = useParams();
  return (
    <Card>
      <ClassArticle classKey={key} asPage />
    </Card>
  );
}

/** One class: heading, the reading column and what the sheet does for it; the GM edits. */
export function ClassArticle({
  classKey,
  asPage = false,
  actions,
}: {
  classKey: string;
  /** The page's main heading (h1) instead of a section heading. */
  asPage?: boolean;
  /** More GM buttons beside "Editar" (Listas: hide, remove…). */
  actions?: ReactNode;
}) {
  const isGm = useAuth().profile?.role === 'gm';
  const lists = useGameLists();
  const rows = useListRows();
  const entry = lists.all.classes.find((c) => c.key === classKey);
  const row = rows.find((r) => r.kind === 'classe' && r.key === classKey);
  const desc = classDescription(row?.data);
  const def = entry ? classDef(entry.name) : null;
  const [editing, setEditing] = useState(false);
  const Heading = asPage ? 'h1' : 'h2';

  if (!entry) {
    return (
      <EmptyState icon="compendium" title="Essa classe não está nas listas.">
        <Link to="/">Voltar ao início</Link>
      </EmptyState>
    );
  }

  const empty = !desc.frase && !desc.descricao && desc.secoes.length === 0;
  const personas = entry.maxPersonas === null ? 'sem limite' : `até ${entry.maxPersonas}`;

  return (
    <article className="cd-article" aria-labelledby={`cd-${entry.key}`}>
      <header className="cd-head">
        <div className="cd-head-titles">
          <p className="eyebrow cd-eyebrow">
            {entry.source === 'livro' ? 'Classe do livro' : 'Classe da mesa'}
            {entry.hidden ? ' · escondida' : ''}
          </p>
          <Heading id={`cd-${entry.key}`} className="page-title cd-name">
            {entry.name}
          </Heading>
        </div>
        {isGm && !editing && (
          <div className="cd-head-actions">
            {actions}
            <Button variant="secondary" size="sm" icon="edit" onClick={() => setEditing(true)}>
              Editar
            </Button>
          </div>
        )}
      </header>

      {editing ? (
        <DescriptionEditor
          name={entry.name}
          classKey={entry.key}
          custom={entry.source === 'mesa'}
          rowId={row?.id}
          rowData={row?.data ?? {}}
          initial={desc}
          onClose={() => setEditing(false)}
        />
      ) : (
        <div className="cd-layout">
          <div className="cd-read">
            {desc.frase && <blockquote className="lore-quote cd-quote">“{desc.frase}”</blockquote>}
            {desc.descricao && (
              <section className="cd-section">
                <h3 className="cd-h">Descrição</h3>
                {paragraphs(desc.descricao)}
              </section>
            )}
            {desc.secoes.map((s, i) => (
              <section key={i} className="cd-section">
                {s.titulo && <h3 className="cd-h">{s.titulo}</h3>}
                {paragraphs(s.texto)}
              </section>
            ))}
            {empty && (
              <EmptyState icon="compendium" title="Sem descrição ainda.">
                {isGm
                  ? 'Escreva o texto da classe em “Editar”.'
                  : 'O mestre ainda não escreveu a descrição desta classe.'}
              </EmptyState>
            )}
          </div>

          <aside className="cd-side" aria-label="Na ficha">
            <dl className="cd-facts">
              <div className="cd-fact">
                <dt>Personas</dt>
                <dd>{personas}</dd>
              </div>
            </dl>
            {def && (def.info.length > 0 || def.uses.length > 0) && (
              <>
                <h3 className="eyebrow cd-side-title">Na ficha</h3>
                {def.uses.map((u) => (
                  <div key={u.id} className="cd-power">
                    <h4>{u.nome}</h4>
                    <Note>
                      {usesMax(u, 1)}× {RESET_LABEL[u.reset]}
                    </Note>
                    <p className="small">{u.resumo}</p>
                  </div>
                ))}
                {def.info.map((p) => (
                  <div key={p.nome} className="cd-power">
                    <h4>{p.nome}</h4>
                    <p className="small">{p.resumo}</p>
                  </div>
                ))}
              </>
            )}
          </aside>
        </div>
      )}
    </article>
  );
}

/** Blank lines separate paragraphs, like in the book. */
function paragraphs(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, i) => (
      <p key={i} className="lore cd-p">
        {p}
      </p>
    ));
}

function DescriptionEditor({
  name,
  classKey,
  custom,
  rowId,
  rowData,
  initial,
  onClose,
}: {
  name: string;
  classKey: string;
  custom: boolean;
  rowId: string | undefined;
  rowData: Record<string, unknown>;
  initial: ClassDescription;
  onClose: () => void;
}) {
  const [frase, setFrase] = useState(initial.frase);
  const [descricao, setDescricao] = useState(initial.descricao);
  const [secoes, setSecoes] = useState(initial.secoes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const desc = {
        frase: frase.trim(),
        descricao: descricao.trim(),
        secoes: secoes.filter((s) => s.titulo.trim() || s.texto.trim()),
      };
      await listsApi.saveClassDescription(classKey, custom, rowId, rowData, desc);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cd-editor" aria-label={`Descrição: ${name}`}>
      <Field
        label="Frase da classe"
        hint="A frase da própria classe, se o livro tiver uma. Vazia, o bloco não aparece."
      >
        <Input value={frase} onChange={(e) => setFrase(e.target.value)} />
      </Field>
      <Field label="Descrição" hint="Deixe uma linha em branco entre os parágrafos.">
        <TextArea rows={10} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </Field>
      {secoes.map((s, i) => (
        <div key={i} className="cd-edit-section">
          <Field label={`Título da seção ${i + 1}`}>
            <Input
              value={s.titulo}
              onChange={(e) =>
                setSecoes((l) => l.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))
              }
            />
          </Field>
          <Field label={`Texto da seção ${i + 1}`}>
            <TextArea
              rows={6}
              value={s.texto}
              onChange={(e) =>
                setSecoes((l) => l.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))
              }
            />
          </Field>
          <div>
            <Button
              variant="ghost"
              size="sm"
              icon="trash"
              onClick={() => setSecoes((l) => l.filter((_, j) => j !== i))}
            >
              Tirar seção
            </Button>
          </div>
        </div>
      ))}
      <div className="cd-edit-actions">
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          onClick={() => setSecoes((l) => [...l, { titulo: '', texto: '' }])}
        >
          Adicionar seção
        </Button>
        <span className="cd-spacer" />
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button icon="check" onClick={() => void save()} disabled={busy}>
          Salvar
        </Button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
