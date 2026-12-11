import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { classDef, RESET_LABEL, usesMax } from '../../rules/classes';
import { Button, Card, EmptyState, Field, Input, Note, TextArea } from '../../ui';
import { useGameLists, useListRows, listsApi } from './gameListsContext';
import { classDescription, type ClassDescription } from './classDescription';
import './classDescription.css';

/**
 * The long reading page of a class (Listas → Classes, and "Ver descrição" from a sheet).
 * The book text is data typed in the app by the GM, never part of the code.
 */
export function ClassDescriptionPage() {
  const { key = '' } = useParams();
  const isGm = useAuth().profile?.role === 'gm';
  const lists = useGameLists();
  const rows = useListRows();
  const entry = lists.all.classes.find((c) => c.key === key);
  const row = rows.find((r) => r.kind === 'classe' && r.key === key);
  const desc = classDescription(row?.data);
  const def = entry ? classDef(entry.name) : null;
  const [editing, setEditing] = useState(false);

  if (!entry) {
    return (
      <Card>
        <EmptyState icon="compendium" title="Essa classe não está nas listas.">
          <Link to="/">Voltar ao início</Link>
        </EmptyState>
      </Card>
    );
  }

  const empty = !desc.frase && !desc.descricao && desc.secoes.length === 0;

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">
            {entry.source === 'livro' ? 'Classe do livro' : 'Classe da mesa'}
          </p>
          <h1 className="page-title">{entry.name}</h1>
        </div>
        {isGm && !editing && (
          <div className="page-actions">
            <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
              Editar descrição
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
        <Card>
          <div className="cd-layout">
            <article className="cd-read">
              {desc.frase && (
                <blockquote className="lore-quote cd-quote">“{desc.frase}”</blockquote>
              )}
              {desc.descricao && (
                <section className="cd-section">
                  <h2 className="heading">Descrição</h2>
                  {paragraphs(desc.descricao)}
                </section>
              )}
              {desc.secoes.map((s, i) => (
                <section key={i} className="cd-section">
                  {s.titulo && <h2 className="heading">{s.titulo}</h2>}
                  {paragraphs(s.texto)}
                </section>
              ))}
              {empty && (
                <EmptyState icon="compendium" title="Sem descrição ainda.">
                  {isGm
                    ? 'Escreva o texto da classe em “Editar descrição”.'
                    : 'O mestre ainda não escreveu a descrição desta classe.'}
                </EmptyState>
              )}
            </article>

            {def && (def.info.length > 0 || def.uses.length > 0) && (
              <aside className="cd-side" aria-label="Na ficha">
                <h2 className="eyebrow cd-side-title">Na ficha</h2>
                {def.uses.map((u) => (
                  <div key={u.id} className="cd-power">
                    <h3>{u.nome}</h3>
                    <Note>
                      {usesMax(u, 1)}× {RESET_LABEL[u.reset]}
                    </Note>
                    <p className="small">{u.resumo}</p>
                  </div>
                ))}
                {def.info.map((p) => (
                  <div key={p.nome} className="cd-power">
                    <h3>{p.nome}</h3>
                    <p className="small">{p.resumo}</p>
                  </div>
                ))}
              </aside>
            )}
          </div>
        </Card>
      )}
    </>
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
    <Card title={`Descrição: ${name}`} tone="lit">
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
    </Card>
  );
}
