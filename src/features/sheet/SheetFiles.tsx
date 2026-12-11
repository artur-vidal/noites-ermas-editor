import { useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../app/auth/context';
import { useSheetSnapshot } from './context';
import {
  downloadJson,
  fileName,
  readSheetImport,
  replaceSheetPatches,
  sheetFile,
} from './exportJson';
import { useConfirm } from '../../ui';

/** Sidebar: download this sheet as JSON; the GM can also replace it from a file. */
export function SheetFiles({ characterId }: { characterId: string }) {
  const confirm = useConfirm();
  const { sheet, row, status } = useSheetSnapshot();
  const isGm = useAuth().profile?.role === 'gm';
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const name = sheet.ficha.identidade.personagem || row?.name || 'ficha';

  function exportSheet() {
    // The sheet as shown (unsaved edits included), with every field present.
    downloadJson(fileName('ficha', name), sheetFile({ id: characterId, name, data: sheet }));
  }

  async function importFile(file: File) {
    setMsg(null);
    try {
      if (!supabase || !row) throw new Error('A ficha ainda não carregou.');
      if (status !== 'saved') throw new Error('Espere a ficha terminar de salvar e tente de novo.');
      const imported = readSheetImport(await file.text(), characterId);
      const from = imported.personagem || 'sem nome';
      const question = imported.sameSheet
        ? `Voltar a ficha "${name}" para a versão do arquivo (${from})?`
        : `Substituir a ficha "${name}" pelos dados de "${from}" (de outra ficha)?`;
      const ok = await confirm({
        title: question,
        body: 'A troca fica no Histórico e pode ser desfeita lá.',
        confirmLabel: 'Substituir',
      });
      if (!ok) return;
      setBusy(true);
      const { error } = await supabase.rpc('patch_character', {
        p_id: characterId,
        p_patches: replaceSheetPatches(row.data, imported.dados),
      });
      if (error) throw new Error(error.message);
      setMsg({ ok: true, text: `Ficha importada de "${from}".` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="sheet-files">
      <button type="button" className="btn-ghost" onClick={exportSheet}>
        Exportar ficha (JSON)
      </button>
      {isGm && (
        <>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? 'Importando…' : 'Importar ficha (JSON)'}
          </button>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="Arquivo da ficha"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
            }}
          />
        </>
      )}
      {msg && (
        <p className={msg.ok ? 'form-notice' : 'form-error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
