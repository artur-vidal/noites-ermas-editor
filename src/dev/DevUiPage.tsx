import { useState, type ReactNode } from 'react';
import {
  Banner,
  Button,
  Card,
  CardLink,
  EmptyState,
  Field,
  FileInput,
  Icon,
  Input,
  Meter,
  Note,
  NumberInput,
  Select,
  Sidebar,
  Skeleton,
  Stamp,
  StampList,
  SubTabs,
  Tabs,
  TextArea,
  Tip,
  useAlert,
  useConfirm,
  useToast,
  type IconName,
  type SidebarItem,
  type StampTone,
} from '../ui';
import { ICON_LABELS, ICONS } from '../ui/icons';
import {
  motionScale,
  setForcedReducedMotion,
  setMotionScale,
  switchTheme,
  useAnimatedNumber,
  useFlip,
  useReducedMotion,
} from '../ui/motion';
import { storedTheme, resolveTheme } from '../ui/theme';
import './devui.css';

/**
 * /dev/ui — every Vagalumes component in both themes, plus the motion lab (replay, slow motion,
 * reduced motion). Only in dev builds and the redesign preview (VITE_DEV_UI=1).
 */
export function DevUiPage() {
  const [split, setSplit] = useState(false);
  const [slow, setSlow] = useState(motionScale() !== 1);
  const reduced = useReducedMotion();
  const [theme, setThemeState] = useState(resolveTheme(storedTheme()));

  return (
    <div className="devui">
      <header className="devui-bar">
        <div>
          <p className="eyebrow devui-eyebrow">Vagalumes · /dev/ui</p>
          <h1 className="display-l devui-title">Componentes e movimento</h1>
        </div>
        <div className="devui-controls">
          <Button
            variant="secondary"
            size="sm"
            icon={theme === 'dark' ? 'sun' : 'moon'}
            onClick={(e) => {
              const next = theme === 'dark' ? 'light' : 'dark';
              setThemeState(next);
              void switchTheme(next, { x: e.clientX, y: e.clientY });
            }}
          >
            {theme === 'dark' ? 'Dia' : 'Noite'}
          </Button>
          <Toggle
            on={split}
            onChange={setSplit}
            label="Os dois temas lado a lado"
            text="lado a lado"
          />
          <Toggle
            on={slow}
            onChange={(on) => {
              setSlow(on);
              setMotionScale(on ? 5 : 1);
            }}
            label="Câmera lenta (×5)"
            text="câmera lenta ×5"
          />
          <Toggle
            on={reduced}
            onChange={setForcedReducedMotion}
            label="Movimento reduzido"
            text="movimento reduzido"
          />
        </div>
      </header>
      {split ? (
        <div className="devui-split">
          <div data-theme="dark" className="devui-pane">
            <Gallery />
          </div>
          <div data-theme="light" className="devui-pane">
            <Gallery />
          </div>
        </div>
      ) : (
        <Gallery />
      )}
    </div>
  );
}

function Toggle({
  on,
  onChange,
  label,
  text,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  text: string;
}) {
  return (
    <label className="devui-toggle" title={label}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>{text}</span>
    </label>
  );
}

/** A gallery section; "repetir" remounts it so its entrance animations play again. */
function Section({ title, children }: { title: string; children: (n: number) => ReactNode }) {
  const [n, setN] = useState(0);
  return (
    <section className="devui-section">
      <div className="devui-section-head">
        <h2 className="heading devui-h2">{title}</h2>
        <Button variant="ghost" size="sm" icon="history" onClick={() => setN((x) => x + 1)}>
          repetir
        </Button>
      </div>
      <div key={n} className="devui-section-body">
        {children(n)}
      </div>
    </section>
  );
}

function Gallery() {
  return (
    <div className="devui-gallery">
      <Section title="Botões">
        {() => (
          <div className="devui-row">
            <Button icon="dice">Rolar dados</Button>
            <Button variant="secondary" icon="plus">
              Adicionar
            </Button>
            <Button variant="ghost">Cancelar</Button>
            <Button variant="danger" icon="trash">
              Apagar
            </Button>
            <Button size="sm">Pequeno</Button>
            <Button variant="secondary" size="sm" icon="edit" aria-label="Editar" />
            <Button variant="ghost" icon="close" aria-label="Fechar" />
            <Button disabled>Desativado</Button>
          </div>
        )}
      </Section>

      <Section title="Cartões">
        {() => (
          <div className="devui-grid">
            <Card appear={0} eyebrow="Ficha" title="Vitais" actions={<Button size="sm">Ok</Button>}>
              <p className="body devui-p">Folha padrão sobre a mesa.</p>
            </Card>
            <Card appear={1} tone="lit" title="Aceso" note="sua vez">
              <p className="body devui-p">Tom “lit”: em destaque.</p>
            </Card>
            <Card appear={2} tone="sunken" title="Escondido">
              <p className="body devui-p">Tom “sunken”: NPC oculto, rascunho.</p>
            </Card>
            <CardLink to="/dev/ui" aria-label="Abrir ficha da Ayumi" className="vg-appear">
              <Card eyebrow="Card inteiro clicável" title="Ayumi Kurose">
                <p className="body devui-p">Passe o mouse: a folha levanta.</p>
              </Card>
            </CardLink>
            <Card appear={4} tape title="Handout">
              <p className="lore devui-p">Só a folha principal da tela leva fita.</p>
            </Card>
          </div>
        )}
      </Section>

      <Section title="Abas">{() => <TabsDemo />}</Section>
      <Section title="Campos">{() => <FieldsDemo />}</Section>
      <Section title="Medidores e números">{() => <MetersDemo />}</Section>
      <Section title="Carimbos">{() => <StampsDemo />}</Section>

      <Section title="Notas">
        {(n) => (
          <div className="devui-row">
            <Note write key={n}>
              salvo agora
            </Note>
            <Note tone="pencil">a lápis</Note>
            <Note tone="glow" arrow="left">
              aceso
            </Note>
            <Note tone="blood" arrow="right">
              cuidado
            </Note>
            <span className="small">
              Explicação atrás do “?”{' '}
              <Tip label="Ajuda: exemplo">Texto da dica, nunca embaixo do campo.</Tip>
            </span>
          </div>
        )}
      </Section>

      <Section title="Diálogos e avisos">{() => <OverlaysDemo />}</Section>
      <Section title="Lista (FLIP)">{() => <FlipDemo />}</Section>
      <Section title="Marcadores">{() => <SidebarDemo />}</Section>

      <Section title="Estados">
        {() => (
          <div className="devui-grid">
            <Card>
              <EmptyState title="Ninguém por aqui ainda.">
                Os NPCs aparecem quando o mestre os revela.
              </EmptyState>
            </Card>
            <Card>
              <div className="devui-skeleton" aria-busy="true" aria-label="Carregando">
                <div className="devui-row">
                  <Skeleton width={96} height={120} />
                  <div className="devui-stack devui-grow">
                    <Skeleton width="70%" height={36} />
                    <Skeleton width="40%" height={14} />
                  </div>
                </div>
                <Skeleton />
                <Skeleton width="85%" />
                <Skeleton width="60%" />
              </div>
            </Card>
            <div className="devui-stack devui-wide">
              <Banner
                title="Sem conexão"
                action={
                  <Button variant="secondary" size="sm">
                    Tentar agora
                  </Button>
                }
              >
                3 mudanças esperando. Vão sozinhas quando voltar.
              </Banner>
              <Banner tone="blood" title="Não salvou">
                O mestre mudou este campo ao mesmo tempo.
              </Banner>
              <Banner tone="tide" icon="media" title="Tocando agora">
                Plataforma abandonada
              </Banner>
            </div>
          </div>
        )}
      </Section>

      <Section title="Tipografia">
        {() => (
          <div className="devui-stack">
            <span className="display-xl">Noites Ermas</span>
            <span className="display-l">Ayumi Kurose</span>
            <span className="title">Título de cartão</span>
            <span className="heading">Cabeçalho</span>
            <span className="note">nota à mão</span>
            <span className="field-label">rótulo de campo</span>
            <span className="body-l">Texto grande da interface.</span>
            <span className="body">Texto da interface, o padrão.</span>
            <span className="body-strong">Texto forte.</span>
            <span className="small">Texto pequeno, legendas.</span>
            <span className="eyebrow">SOBRANCELHA · RÓTULO</span>
            <span className="stat">42</span>
            <span className="data">1d20 + 4</span>
            <p className="lore devui-p">
              Texto de lore, para as páginas de descrição de classe e os handouts.
            </p>
            <p className="lore-quote devui-p">
              “A frase da própria classe, quando o livro tem uma.”
            </p>
          </div>
        )}
      </Section>

      <Section title="Ícones">
        {() => (
          <div className="devui-icons">
            {(Object.keys(ICONS) as IconName[]).map((name) => (
              <div key={name} className="devui-icon">
                <Icon name={name} size={24} />
                <span className="small">{name}</span>
                <span className="small devui-muted">{ICON_LABELS[name]}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function TabsDemo() {
  const [tab, setTab] = useState('ficha');
  const [sub, setSub] = useState('progresso');
  return (
    <div className="devui-stack">
      <div>
        <Tabs
          label="Seções da ficha"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'ficha', label: 'Ficha', icon: 'sheet' },
            { id: 'combate', label: 'Combate', icon: 'combat' },
            { id: 'persona', label: 'Persona', icon: 'persona', count: 3 },
            { id: 'classe', label: 'Classe', icon: 'actions' },
            { id: 'informacoes', label: 'Informações', icon: 'lists' },
          ]}
        >
          <Card>
            <p className="body devui-p">
              Painel <b>{tab}</b>. Use ← → no teclado: o painel vem do lado da aba escolhida.
            </p>
          </Card>
        </Tabs>
      </div>
      <SubTabs
        label="Informações"
        value={sub}
        onChange={setSub}
        items={[
          { id: 'progresso', label: 'Progresso' },
          { id: 'inventario', label: 'Inventário' },
          { id: 'vinculos', label: 'Vínculos' },
          { id: 'biografia', label: 'Biografia' },
        ]}
      />
    </div>
  );
}

function FieldsDemo() {
  return (
    <div className="devui-grid">
      <Field label="Nome" hint="Como aparece para o grupo.">
        <Input placeholder="Ayumi Kurose" />
      </Field>
      <Field label="PV atual">
        <NumberInput defaultValue={30} />
      </Field>
      <Field label="Classe">
        <Select options={['Emergente', 'Carta-Coringa', 'Sombra', 'Supressor', 'Tocha']} />
      </Field>
      <Field label="Defesa" edited>
        <NumberInput defaultValue={14} />
      </Field>
      <Field label="PV atual" error="Não salvou. O mestre mudou este campo ao mesmo tempo.">
        <NumberInput defaultValue={38} />
      </Field>
      <Field label="Retrato">
        <FileInput accept="image/*" />
      </Field>
      <Field label="Biografia" className="devui-wide">
        <TextArea rows={3} defaultValue={'Linhas pautadas embaixo do texto.\nComo num caderno.'} />
      </Field>
      <Field label="Desativado">
        <Input disabled defaultValue="só o mestre muda" />
      </Field>
    </div>
  );
}

function MetersDemo() {
  const [pv, setPv] = useState(30);
  const [en, setEn] = useState(9);
  const [bond, setBond] = useState(45);
  const [doors, setDoors] = useState(2);
  const total = useAnimatedNumber(pv + en);
  return (
    <div className="devui-grid">
      <div className="devui-stack">
        <Meter label="PV" value={pv} max={42} marks={doors} />
        <div className="devui-row">
          <Button variant="secondary" size="sm" onClick={() => setPv((v) => Math.max(0, v - 8))}>
            Dano 8
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setPv((v) => Math.min(42, v + 6))}>
            Cura 6
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDoors((d) => (d + 2) % 4)}>
            portas
          </Button>
        </div>
      </div>
      <div className="devui-stack">
        <Meter label="Energia" tone="tide" value={en} max={12} />
        <div className="devui-row">
          <Button variant="secondary" size="sm" onClick={() => setEn((v) => Math.max(0, v - 3))}>
            Gastar 3
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setEn((v) => Math.min(12, v + 2))}>
            Recuperar 2
          </Button>
        </div>
      </div>
      <div className="devui-stack">
        <Meter label="Vínculo" tone="glow" value={bond} max={100} />
        <div className="devui-row">
          <Button variant="secondary" size="sm" onClick={() => setBond((v) => Math.max(0, v - 10))}>
            −10
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setBond((v) => Math.min(100, v + 10))}
          >
            +10 (passa de 50: brilha)
          </Button>
        </div>
      </div>
      <div className="devui-stack">
        <Meter label="Usos" tone="ember" value={2} max={4} compact />
        <p className="small devui-p">
          Total que rola: <span className="stat">{total}</span>
        </p>
      </div>
    </div>
  );
}

const STAMPS: { label: string; tone: StampTone }[] = [
  { label: 'Atordoado', tone: 'blood' },
  { label: 'Abençoado', tone: 'glow' },
  { label: 'Queimando', tone: 'ember' },
  { label: 'Congelado', tone: 'tide' },
  { label: 'Marcado', tone: 'neutral' },
];

function StampsDemo() {
  const [list, setList] = useState([{ ...STAMPS[0]!, id: 0, fresh: false }]);
  const [next, setNext] = useState(1);
  return (
    <div className="devui-stack">
      <StampList label="Condições">
        {list.map((s) => (
          <Stamp
            key={s.id}
            tone={s.tone}
            appear={s.fresh}
            onRemove={() => setList((l) => l.filter((x) => x.id !== s.id))}
          >
            {s.label}
          </Stamp>
        ))}
      </StampList>
      <div>
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          onClick={() => {
            setList((l) => [...l, { ...STAMPS[next % STAMPS.length]!, id: next, fresh: true }]);
            setNext((n) => n + 1);
          }}
        >
          Aplicar condição
        </Button>
      </div>
    </div>
  );
}

function OverlaysDemo() {
  const confirm = useConfirm();
  const alert = useAlert();
  const toast = useToast();
  const [answer, setAnswer] = useState<string>('');
  return (
    <div className="devui-stack">
      <div className="devui-row">
        <Button
          variant="secondary"
          onClick={async () =>
            setAnswer(
              (await confirm({ title: 'Aplicar aos selecionados?', body: 'Três personagens.' }))
                ? 'confirmou'
                : 'cancelou',
            )
          }
        >
          Confirmar
        </Button>
        <Button
          variant="danger"
          onClick={async () =>
            setAnswer(
              (await confirm({
                title: 'Encerrar o combate?',
                body: 'A lista de inimigos é apagada.',
                tone: 'danger',
                confirmLabel: 'Encerrar',
              }))
                ? 'encerrou'
                : 'cancelou',
            )
          }
        >
          Perigo
        </Button>
        <Button
          variant="ghost"
          onClick={() => void alert({ title: 'Arquivo grande demais', body: 'Máximo 5 MB.' })}
        >
          Alerta
        </Button>
        {answer && <Note tone="pencil">{answer}</Note>}
      </div>
      <div className="devui-row">
        <Button variant="secondary" size="sm" onClick={() => toast.show({ content: 'Salvo.' })}>
          Aviso simples
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            toast.show({
              tone: 'glow',
              content: <RollToast who="Renato" what="Acerto" dice={[6, 6, 4, 2]} total={18} crit />,
            })
          }
        >
          Rolagem crítica
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            toast.show({
              content: <RollToast who="Mestre" what="Dano da Sombra" dice={[5, 3]} total={8} />,
            })
          }
        >
          Rolagem comum
        </Button>
      </div>
    </div>
  );
}

/** Sample roll toast content (the real one comes in Phase 2). */
function RollToast({
  who,
  what,
  dice,
  total,
  crit = false,
}: {
  who: string;
  what: string;
  dice: number[];
  total: number;
  crit?: boolean;
}) {
  const shown = useAnimatedNumber(total, 400);
  return (
    <div className="devui-roll">
      <div className="devui-stack devui-grow devui-tight">
        <span className="small devui-muted">
          <b className="devui-ink">{who}</b> · {what}
        </span>
        <div className="devui-row devui-tight">
          {dice.map((d, i) => (
            <span key={i} className="devui-die">
              {d}
            </span>
          ))}
        </div>
      </div>
      <div className="devui-roll-total">
        <span className={crit ? 'stat devui-glow' : 'stat'}>{shown}</span>
        {crit && <Note tone="glow">crítico!</Note>}
      </div>
    </div>
  );
}

function FlipDemo() {
  const [rows, setRows] = useState(['Renato 14', 'Ayumi 12', 'Sombra A 10', 'Tomás 9', 'Clara 6']);
  const flipRef = useFlip(rows.join());
  return (
    <div className="devui-stack">
      <div className="devui-row">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setRows((r) => [...r].sort(() => Math.random() - 0.5))}
        >
          Embaralhar
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setRows((r) => [...r.slice(1), r[0]!])}
        >
          Passar turno
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          onClick={() => setRows((r) => [`Sombra ${r.length + 1}`, ...r])}
        >
          Adicionar
        </Button>
      </div>
      <ol className="devui-list">
        {rows.map((r, i) => (
          <li key={r} ref={flipRef(r)} className={i === 0 ? 'is-now' : undefined}>
            {r}
          </li>
        ))}
      </ol>
    </div>
  );
}

function SidebarDemo() {
  const [active, setActive] = useState('grupo');
  const [collapsed, setCollapsed] = useState(false);
  const link = (id: string, icon: IconName, label: string, badge?: number) => ({
    id,
    icon,
    label,
    badge,
    active: active === id,
    onClick: () => setActive(id),
  });
  const items: SidebarItem[] = [
    { section: 'Sessão' },
    link('grupo', 'home', 'Grupo'),
    link('combate', 'combat', 'Combate'),
    link('midia', 'media', 'Mídia'),
    link('handouts', 'handouts', 'Handouts', 2),
    { section: 'Mundo' },
    link('npcs', 'npcs', 'NPCs'),
    link('calendario', 'calendar', 'Calendário'),
  ];
  return (
    <div className="devui-sidebar-box">
      <Sidebar
        items={items}
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
        brandTo="/dev/ui"
        subtitle="mestre"
        footer={[link('conta', 'account', 'Minha conta'), link('sair', 'logout', 'Sair')]}
      />
      <p className="small devui-muted devui-sidebar-note">
        Clique nos marcadores: a fita acesa desliza. A seta no topo recolhe: os rótulos somem
        primeiro.
      </p>
    </div>
  );
}
