/** A location inside the sheet JSON: object keys, or array indexes as strings. */
export type Path = readonly string[];

export function pathKey(path: Path): string {
  return path.join('\u0000');
}

export function getAt(doc: unknown, path: Path): unknown {
  let cur: unknown = doc;
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

/** Immutable set that creates missing parents (objects, or arrays for numeric keys). */
export function setAt<T>(doc: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T;
  const [head, ...rest] = path as [string, ...string[]];
  const container: unknown = doc;
  if (Array.isArray(container)) {
    const copy = container.slice();
    copy[Number(head)] = setAt(copy[Number(head)], rest, value);
    return copy as T;
  }
  const obj =
    container !== null && typeof container === 'object'
      ? (container as Record<string, unknown>)
      : {};
  return { ...obj, [head]: setAt(obj[head], rest, value) } as T;
}

/** True when `prefix` is `path` or one of its ancestors. */
export function isPrefix(prefix: Path, path: Path): boolean {
  return prefix.length <= path.length && prefix.every((k, i) => path[i] === k);
}
