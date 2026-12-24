import { Button, Card, Field, Icon, Note, Select, Tip, useConfirm } from '../../ui';
import { useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { downloadJson, fileName, readSheetImport, replaceSheetPatches } from '../sheet/exportJson';
import { fullBackup } from './backup';
import { useParty } from './useParty';

const REPO = 'https://github.com/artur-vidal/noites-ermas-editor';

export function BackupPage() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function download() {
    setBusy(true);
    setMsg(null);
    try {
      if (!supabase) throw new Error('Servidor não configurado');
      const backup = await fullBackup(supabase);
      downloadJson(fileName('backup', 'noites-ermas'), backup);
      setMsg({
        ok: true,
        text: `Backup baixado: ${backup.fichas.length} ficha(s), ${backup.npcs.length} NPC(s), ${backup.handouts.length} handout(s), ${backup.midia.length} mídia(s).`,
      });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Cópias da campanha</p>
          <h1 className="page-title page-title-tip">
            Backup
            <Tip label="Ajuda: sobre esta página">
              Cópias de segurança das fichas e de tudo que a mesa criou.
            </Tip>
          </h1>
        </div>
      </header>

      <div className="page-grid">
        <Card
          title="Baixar agora"
          actions={
            <Tip label="Ajuda: o que vem no backup">
              Um arquivo JSON com o que a mesa criou: fichas, contas (sem senhas), listas,
              confidentes, notas do mestre, NPCs (com os segredos), handouts, calendário, atividades
              sociais, compêndio e a biblioteca de mídia (pontos, Início/Fim e pastas). Os arquivos
              em si (mídias e imagens) e os históricos não entram. Para trazer uma ficha de volta,
              use “Importar” aqui ao lado com este arquivo.
            </Tip>
          }
        >
          {/* The button fills the card and its label may wrap, so a narrow column never
              pushes it past the card's edge. */}
          <Button
            icon="backup"
            className="backup-download"
            disabled={busy}
            onClick={() => void download()}
          >
            {busy ? 'Preparando…' : 'Baixar backup (JSON)'}
          </Button>
          {msg &&
            (msg.ok ? (
              <Note tone="glow" write>
                {msg.text}
              </Note>
            ) : (
              <p className="form-error">{msg.text}</p>
            ))}
        </Card>

        <Card title="Backup semanal">
          <p className="body-strong backup-ok">
            <Icon name="check" size={18} />
            Automático, todo domingo às 3h
          </p>
          <div className="acts-row">
            <a
              href={`${REPO}/actions/workflows/backup.yml`}
              target="_blank"
              rel="noreferrer"
              className="small"
            >
              Ver os backups no GitHub
            </a>
            <Tip label="Ajuda: backup semanal">
              O GitHub copia o banco inteiro, inclusive o histórico e as contas, criptografado com a
              sua senha de backup, e guarda por 90 dias. Como restaurar: docs/SETUP.md, seção
              “Backups”. Os arquivos de mídia e as imagens das fichas não entram: guarde os
              originais.
            </Tip>
          </div>
        </Card>

        <ImportCard />
      </div>
    </>
  );
}

/** Puts a sheet from a file (one exported sheet, or a full backup) into a chosen sheet. */
function ImportCard() {
  const confirm = useConfirm();
  const { rows } = useParty();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const targetId = target || rows?.[0]?.id || '';

  async function pick(f: File | null) {
    setFile(f);
    setMsg(null);
    if (!f || !rows) return;
    // A sheet exported from this site goes back to its own sheet by default.
    try {
      const json = JSON.parse(await f.text()) as { id?: unknown };
      if (typeof json.id === 'string' && rows.some((r) => r.id === json.id)) setTarget(json.id);
    } catch {
      // Not JSON: the import below says so.
    }
  }

  async function run() {
    const row = rows?.find((r) => r.id === targetId);
    if (!file || !row || !supabase) return;
    setMsg(null);
    try {
      const imported = readSheetImport(await file.text(), row.id);
      const from = imported.personagem || 'sem nome';
      const ok = await confirm({
        title: imported.sameSheet
          ? `Voltar a ficha "${row.name}" para a versão do arquivo?`
          : `Substituir a ficha "${row.name}" pelos dados de "${from}"?`,
        body: 'A troca fica no Histórico e pode ser desfeita lá.',
        tone: 'danger',
        confirmLabel: 'Substituir',
      });
      if (!ok) return;
      setBusy(true);
      const { error } = await supabase.rpc('patch_character', {
        p_id: row.id,
        p_patches: replaceSheetPatches(row.data, imported.dados),
      });
      if (error) throw new Error(error.message);
      setMsg({ ok: true, text: `Ficha "${row.name}" importada de "${from}".` });
      setFile(null);
      if (input.current) input.current.value = '';
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Importar" tone="sunken" className="backup-import">
      <Field
        label="Arquivo"
        htmlFor="backup-import-file"
        hint="Aceita uma ficha exportada ou um backup completo."
      >
        <input
          id="backup-import-file"
          ref={input}
          className="vg-file"
          type="file"
          accept="application/json,.json"
          disabled={busy}
          onChange={(e) => void pick(e.target.files?.[0] ?? null)}
        />
      </Field>
      <Field label="Colocar na ficha de">
        <Select
          value={targetId}
          disabled={busy || !rows}
          onChange={(e) => setTarget(e.target.value)}
        >
          {(rows ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name || 'Sem nome'}
            </option>
          ))}
        </Select>
      </Field>
      <div>
        <Button variant="danger" disabled={busy || !file || !targetId} onClick={() => void run()}>
          {busy ? 'Importando…' : 'Importar e substituir'}
        </Button>
      </div>
      {msg &&
        (msg.ok ? (
          <Note tone="glow" write>
            {msg.text}
          </Note>
        ) : (
          <p className="form-error" role="alert">
            {msg.text}
          </p>
        ))}
    </Card>
  );
}
