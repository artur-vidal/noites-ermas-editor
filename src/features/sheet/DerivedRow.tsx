import { formatPool, withModifier, type Derived } from './derived';

export function DerivedRow({ d }: { d: Derived }) {
  return (
    <div className="derived-row">
      <span>
        Acerto <strong>{formatPool(d.acerto)}</strong>
      </span>
      <span>
        Esquiva <strong>{formatPool(d.esquiva)}</strong>
      </span>
      <span>
        Iniciativa <strong>{withModifier('1d12', d.iniciativa)}</strong>
      </span>
      <span>
        Movimento <strong>{d.movimento}</strong>
      </span>
    </div>
  );
}
