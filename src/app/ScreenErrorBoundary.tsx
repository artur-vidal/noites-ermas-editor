import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Card, EmptyState } from '../ui';
import { isChunkError } from './recovery';

/**
 * A screen that breaks stays a broken screen: the bookmarks and the rest of the app keep
 * working, with a way to try again. `resetKey` (the path) clears the error on navigation.
 */
export class ScreenErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { error: Error | null; key: string }
> {
  state = { error: null as Error | null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(
    props: { resetKey: string },
    state: { error: Error | null; key: string },
  ) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Card>
        <EmptyState
          icon="alert"
          title="Esta tela não abriu."
          action={
            <Button icon="history" onClick={() => window.location.reload()}>
              Recarregar
            </Button>
          }
        >
          {isChunkError(this.state.error)
            ? 'O site foi atualizado. Recarregue para usar a versão nova.'
            : 'Algo deu errado aqui. Recarregar costuma resolver; o resto do app continua funcionando.'}
        </EmptyState>
      </Card>
    );
  }
}
