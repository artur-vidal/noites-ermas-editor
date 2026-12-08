import { pool, withModifier, type Derived } from './derived';

export function DerivedRow({ d }: { d: Derived }) {
  return (
    <div className="derived-row">
      <span>
        Acerto <strong>{pool(d.attr.TEC.total)}</strong>
      </span>
      <span>
        Esquiva <strong>{pool(d.attr.AGI.total)}</strong>
      </span>
      <span>
        Iniciativa <strong>{withModifier('1d12', d.iniciativa)}</strong>
      </span>
      <span>
        Movimento <strong>{Math.max(0, d.movimento)}</strong>
      </span>
    </div>
  );
}
