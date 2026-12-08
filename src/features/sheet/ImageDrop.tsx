import { useRef, useState } from 'react';
import { useField } from './context';
import { deleteSheetImage, uploadSheetImage, useSheetImageUrl } from './images';
import type { Path } from './path';

/** Click or drop an image; it's shrunk, uploaded, and its storage path saved at `path`. */
export function ImageDrop({
  characterId,
  path,
  name,
  label,
  height = 168,
}: {
  characterId: string;
  path: Path;
  name: string;
  label: string;
  height?: number;
}) {
  const [stored, setStored] = useField<string | null>(path);
  const url = useSheetImageUrl(stored);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const previous = stored;
      const next = await uploadSheetImage(characterId, file, name);
      setStored(next, 0);
      if (previous) void deleteSheetImage(previous);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className={`drop ${over ? 'is-over' : ''}`}
        style={{ height }}
        aria-label={`Enviar ${label.toLowerCase()}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void handle(e.dataTransfer.files[0]);
        }}
      >
        {url ? (
          <img src={url} alt={label} className="drop-img" />
        ) : (
          <span>{busy ? 'Enviando…' : label}</span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
