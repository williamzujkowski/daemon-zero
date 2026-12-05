import { Component, useLayoutEffect, type PropsWithChildren } from 'react';
import { selectReady, useGameValue } from '../app/selectors';

const browser = globalThis as unknown as {
  document?: { getElementById(id: string): { hasAttribute(name: string): boolean } | null };
  dispatchEvent(event: object): void;
  Event: new (name: string) => object;
};

function signal(name: 'ready' | 'failed'): void {
  browser.dispatchEvent(new browser.Event('daemon:startup-' + name));
}

class StartupBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    if (browser.document?.getElementById('boot')?.hasAttribute('hidden') !== false) throw error;
    signal('failed');
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function CommittedTerminal({ children }: PropsWithChildren) {
  const ready = useGameValue(selectReady);
  useLayoutEffect(() => {
    // The terminal and any restoration notice have joined this React commit.
    if (ready && browser.document !== undefined) signal('ready');
  }, [ready]);
  return children;
}

/** Hand off only after restoration and the matching terminal or ending commit. */
export default function StartupHandoff({ children }: PropsWithChildren) {
  return <StartupBoundary><CommittedTerminal>{children}</CommittedTerminal></StartupBoundary>;
}
