// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider, Dialog, ToastProvider, useConfirm, useToast } from '.';

// Reduced motion: overlays close at once, so tests don't wait for animations.
beforeEach(() => {
  document.documentElement.dataset.motion = 'reduce';
});
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.motion;
});

describe('Dialog', () => {
  it('is a modal dialog named by its title; Esc cancels', () => {
    const onCancel = vi.fn();
    render(
      <Dialog open title="Encerrar o combate?" onConfirm={() => {}} onCancel={onCancel}>
        <p>A lista de inimigos é apagada.</p>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Encerrar o combate?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it('focuses Confirm normally and Cancel for danger', () => {
    const { rerender } = render(
      <Dialog open title="Aplicar?" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(document.activeElement?.textContent).toBe('Confirmar');
    rerender(<Dialog open={false} title="Aplicar?" onConfirm={() => {}} onCancel={() => {}} />);
    rerender(
      <Dialog open tone="danger" title="Apagar?" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(screen.getByRole('alertdialog', { name: 'Apagar?' })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Cancelar');
  });
  it('renders nothing when closed', () => {
    render(<Dialog open={false} title="X" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('useConfirm', () => {
  function Asker({ onResult }: { onResult: (ok: boolean) => void }) {
    const confirm = useConfirm();
    return (
      <button
        onClick={async () =>
          onResult(await confirm({ title: 'Apagar a marcação?', tone: 'danger' }))
        }
      >
        apagar
      </button>
    );
  }
  it('resolves true on confirm and false on cancel', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <Asker onResult={onResult} />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByText('apagar'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    });
    expect(onResult).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByText('apagar'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    });
    expect(onResult).toHaveBeenLastCalledWith(false);
  });
});

describe('useToast', () => {
  function Shower() {
    const toast = useToast();
    return <button onClick={() => toast.show({ content: 'Salvo.', duration: 0 })}>mostrar</button>;
  }
  it('shows a toast in the live region and closes it', () => {
    render(
      <ToastProvider>
        <Shower />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('mostrar'));
    const region = screen.getByRole('region', { name: 'Avisos' });
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.textContent).toContain('Salvo.');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    });
    expect(region.textContent).not.toContain('Salvo.');
  });
});
