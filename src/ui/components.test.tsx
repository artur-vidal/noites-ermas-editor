// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Banner,
  Button,
  Card,
  CardLink,
  EmptyState,
  Field,
  Input,
  Meter,
  NumberInput,
  Select,
  Sidebar,
  Stamp,
  SubTabs,
  Tabs,
  Tip,
} from '.';

afterEach(cleanup);

describe('Button', () => {
  it('is a button with its text as name, type=button by default', () => {
    render(<Button>Salvar</Button>);
    const b = screen.getByRole('button', { name: 'Salvar' });
    expect(b.getAttribute('type')).toBe('button');
    expect(b.className).toContain('vg-btn-primary');
  });
  it('icon-only uses its aria-label', () => {
    render(<Button icon="close" variant="ghost" aria-label="Fechar" />);
    expect(screen.getByRole('button', { name: 'Fechar' }).className).toContain('vg-btn-icon');
  });
  it('disabled does not fire onClick', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        X
      </Button>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Card', () => {
  it('renders title as a heading, eyebrow and actions', () => {
    render(
      <Card eyebrow="Ficha" title="Vitais" actions={<Button>Editar</Button>} tone="lit">
        corpo
      </Card>,
    );
    expect(screen.getByRole('heading', { name: 'Vitais' })).toBeTruthy();
    expect(screen.getByText('Ficha')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy();
    expect(screen.getByText('corpo').closest('.vg-card')?.className).toContain('vg-card-lit');
  });
  it('appear with a number sets the stagger index', () => {
    const { container } = render(<Card appear={3}>x</Card>);
    const card = container.querySelector<HTMLElement>('.vg-card')!;
    expect(card.className).toContain('vg-appear');
    expect(card.style.getPropertyValue('--i')).toBe('3');
  });
  it('CardLink is a link around the card', () => {
    render(
      <MemoryRouter>
        <CardLink to="/ficha/1" aria-label="Abrir Ayumi">
          <Card title="Ayumi">x</Card>
        </CardLink>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Abrir Ayumi' }).getAttribute('href')).toBe('/ficha/1');
  });
});

describe('Tabs', () => {
  const items = [
    { id: 'ficha', label: 'Ficha' },
    { id: 'combate', label: 'Combate', count: 2 },
    { id: 'persona', label: 'Persona' },
  ];
  function Harness() {
    const [v, setV] = useState('ficha');
    return (
      <Tabs items={items} value={v} onChange={setV} label="Seções da ficha">
        <p>painel {v}</p>
      </Tabs>
    );
  }
  it('has a labelled tablist, one selected tab and a labelled panel', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Seções da ficha' })).toBeTruthy();
    const ficha = screen.getByRole('tab', { name: 'Ficha' });
    expect(ficha.getAttribute('aria-selected')).toBe('true');
    expect(ficha.tabIndex).toBe(0);
    expect(screen.getByRole('tab', { name: /Combate/ }).tabIndex).toBe(-1);
    expect(screen.getByRole('tabpanel', { name: 'Ficha' }).textContent).toBe('painel ficha');
  });
  it('arrow keys move, select and focus; the panel comes from the right', () => {
    render(<Harness />);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Ficha' }), { key: 'ArrowRight' });
    const combate = screen.getByRole('tab', { name: /Combate/ });
    expect(combate.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(combate);
    expect(screen.getByRole('tabpanel').getAttribute('data-from')).toBe('right');
    fireEvent.keyDown(combate, { key: 'ArrowLeft' });
    expect(screen.getByRole('tabpanel').getAttribute('data-from')).toBe('left');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Ficha' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Persona' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('SubTabs', () => {
  it('selects on click', () => {
    const onChange = vi.fn();
    render(
      <SubTabs
        label="Informações"
        value="progresso"
        onChange={onChange}
        items={[
          { id: 'progresso', label: 'Progresso' },
          { id: 'inventario', label: 'Inventário' },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Inventário' }));
    expect(onChange).toHaveBeenCalledWith('inventario');
    expect(screen.getByRole('tab', { name: 'Progresso' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });
});

describe('Field', () => {
  it('links the label to the control and shows the hint as a Tip', () => {
    render(
      <Field label="Nome" hint="Como aparece no grupo.">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Nome');
    expect(input.tagName).toBe('INPUT');
    expect(screen.getByRole('button', { name: 'Ajuda: Nome' })).toBeTruthy();
    expect(screen.getByRole('tooltip').textContent).toBe('Como aparece no grupo.');
  });
  it('marks the control invalid and describes it with the error', () => {
    render(
      <Field label="PV atual" error="Não salvou.">
        <NumberInput defaultValue={38} />
      </Field>,
    );
    const input = screen.getByLabelText('PV atual');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('type')).toBe('number');
    const alert = screen.getByRole('alert');
    expect(input.getAttribute('aria-describedby')).toContain(alert.id);
  });
  it('Select renders string and object options', () => {
    render(
      <Field label="Classe" htmlFor="cls">
        <Select options={['Emergente', { value: 'tocha', label: 'Tocha' }]} />
      </Field>,
    );
    const select = screen.getByLabelText('Classe') as HTMLSelectElement;
    expect(select.id).toBe('cls');
    expect([...select.options].map((o) => o.value)).toEqual(['Emergente', 'tocha']);
  });
});

describe('Tip', () => {
  it('describes its button with the tooltip', () => {
    render(<Tip label="Ajuda: PR">Pontos de resistência.</Tip>);
    const btn = screen.getByRole('button', { name: 'Ajuda: PR' });
    expect(btn.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);
  });
});

describe('Meter', () => {
  it('exposes value and max as a meter', () => {
    render(<Meter label="PV" value={30} max={42} />);
    const m = screen.getByRole('meter', { name: 'PV' });
    expect(m.getAttribute('aria-valuenow')).toBe('30');
    expect(m.getAttribute('aria-valuemax')).toBe('42');
  });
  it('cells when max ≤ 12; ticks per 5 past 50; glow past half is strong', () => {
    const { container, rerender } = render(<Meter label="Usos" value={2} max={4} />);
    const root = () => container.querySelector<HTMLElement>('.vg-meter')!;
    expect(root().className).toContain('is-few');
    rerender(<Meter label="Vínculo" value={60} max={100} tone="glow" />);
    expect(root().className).toContain('is-strong');
    expect(root().style.getPropertyValue('--tick')).toBe('5');
  });
  it('records the direction of a change (damage drains, healing glows)', () => {
    const { container, rerender } = render(<Meter label="PV" value={30} max={42} />);
    const root = () => container.querySelector<HTMLElement>('.vg-meter')!;
    rerender(<Meter label="PV" value={20} max={42} />);
    expect(root().dataset.dir).toBe('down');
    rerender(<Meter label="PV" value={25} max={42} />);
    expect(root().dataset.dir).toBe('up');
    expect(container.querySelector('.vg-meter-pulse')).toBeTruthy();
  });
  it('shows the Portas da Morte at 0', () => {
    render(<Meter label="PV" value={0} max={42} marks={2} />);
    expect(screen.getByRole('img', { name: '2 de 3 restantes' })).toBeTruthy();
    expect(screen.getByText('portas da morte')).toBeTruthy();
  });
});

describe('Stamp', () => {
  it('remove button is named after the stamp and calls onRemove', () => {
    const onRemove = vi.fn();
    render(<Stamp onRemove={onRemove}>Atordoado</Stamp>);
    fireEvent.click(screen.getByRole('button', { name: 'Remover Atordoado' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe('Sidebar', () => {
  it('marks the active link as the current page and hides labels only visually', () => {
    render(
      <MemoryRouter>
        <Sidebar
          collapsed
          onToggle={() => {}}
          items={[
            { id: 'home', icon: 'home', label: 'Início', to: '/' },
            { section: 'Mundo' },
            { id: 'npcs', icon: 'npcs', label: 'NPCs', to: '/npcs', active: true, badge: 2 },
          ]}
        />
      </MemoryRouter>,
    );
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const npcs = screen.getByRole('link', { name: 'NPCs' });
    expect(nav.contains(npcs)).toBe(true);
    expect(npcs.getAttribute('aria-current')).toBe('page');
    expect(
      screen.getByRole('button', { name: 'Abrir marcadores' }).getAttribute('aria-expanded'),
    ).toBe('false');
  });
});

describe('States', () => {
  it('EmptyState and Banner render their text; Banner is a status', () => {
    render(
      <>
        <EmptyState title="Ninguém por aqui ainda.">Aparecem quando revelados.</EmptyState>
        <Banner title="Sem conexão">3 mudanças esperando.</Banner>
      </>,
    );
    expect(screen.getByText('Ninguém por aqui ainda.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Sem conexão');
  });
});
