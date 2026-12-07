export function PageHeader({ title, hint }: { title: string; hint: string }) {
  return (
    <header>
      <h1 className="page-title">{title}</h1>
      <p className="hint">{hint}</p>
    </header>
  );
}
