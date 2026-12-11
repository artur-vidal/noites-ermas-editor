import { Button, Card, Icon, Note, Tip } from '../../ui';
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  BACKUP_FORMAT,
  FORMAT_VERSION,
  downloadJson,
  fileName,
  sheetFile,
} from '../sheet/exportJson';

const REPO = 'https://github.com/artur-vidal/noites-ermas-editor';

/** Everything the table made, in one JSON file (the media files themselves stay in storage). */
async function fullBackup() {
  if (!supabase) throw new Error('Servidor não configurado');
  const q = async <T,>(table: string, columns: string) => {
    const { data, error } = await supabase!.from(table).select(columns);
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []) as T[];
  };
  const [characters, profiles, lists, confidants, notes, media] = await Promise.all([
    q<{ id: string; name: string; owner_id: string; data: unknown; updated_at: string }>(
      'characters',
      'id, name, owner_id, data, updated_at',
    ),
    q<{ id: string; username: string }>('profiles', 'id, username, display_name, role'),
    q('list_items', 'kind, key, custom, hidden, data, updated_at'),
    q('confidants', 'arcana, nome, rank, updated_at'),
    q('gm_notes', 'character_id, body, updated_at'),
    q('media_assets', 'id, kind, title, storage_path, duration_ms, size_bytes'),
  ]);
  const owner = new Map(profiles.map((p) => [p.id, p.username]));
  const now = new Date();
  return {
    formato: BACKUP_FORMAT,
    versao: FORMAT_VERSION,
    exportadoEm: now.toISOString(),
    fichas: characters.map((c) => ({
      ...sheetFile(c, now),
      dono: owner.get(c.owner_id) ?? null,
      atualizadaEm: c.updated_at,
    })),
    contas: profiles,
    listas: lists,
    confidentes: confidants,
    notasDoMestre: notes,
    midia: media,
  };
}

export function BackupPage() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function download() {
    setBusy(true);
    setMsg(null);
    try {
      const backup = await fullBackup();
      downloadJson(fileName('backup', 'noites-ermas'), backup);
      setMsg({ ok: true, text: `Backup baixado: ${backup.fichas.length} ficha(s).` });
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
        <Card title="Baixar agora">
          <div className="acts-row">
            <Button icon="backup" disabled={busy} onClick={() => void download()}>
              {busy ? 'Preparando…' : 'Baixar backup completo (JSON)'}
            </Button>
            <Tip label="Ajuda: o que vem no arquivo">
              Um arquivo JSON com todas as fichas, contas (sem senhas), listas, confidentes, notas
              do mestre e a lista de mídias. Para trazer uma ficha de volta, abra a ficha e use
              “Importar ficha (JSON)” com este arquivo.
            </Tip>
          </div>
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
      </div>
    </>
  );
}
