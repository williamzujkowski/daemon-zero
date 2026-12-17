import { Component, useEffect, type PropsWithChildren } from 'react';
import { selectReady, useGameValue } from '../app/selectors';
import { forgetUpdateAttempt, stripFreshParameter } from '../app/webUpdateBrowser';

const browser = globalThis as unknown as {
  document?: { getElementById(id: string): { hasAttribute(name: string): boolean } | null };
  dispatchEvent(event: object): void;
  Event: new (name: string) => object;
  MessageChannel: new () => {
    port1: { onmessage: (() => void) | null; close(): void };
    port2: { postMessage(message: null): void; close(): void };
  };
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
  const loaded = useGameValue(selectReady);
  useEffect(() => { if (loaded && browser.document !== undefined) forgetUpdateAttempt(); }, [loaded]);
  // A save from a newer build (#736), or a copy that stopped for another copy's save (#745), commits its blocking
  // screen instead of the terminal, and hands off the same way.
  const ready = useGameValue((state) => state.ready || state.newerSave !== null || state.saveYielded);
  useEffect(() => {
    if (!ready || browser.document === undefined) return;
    // Let React finish handling descendant commit failures. An abandoned
    // terminal unmounts and cancels the pending handoff before the next task.
    const { port1, port2 } = new browser.MessageChannel();
    const cancel = () => {
      port1.onmessage = null;
      port1.close();
      port2.close();
    };
    port1.onmessage = () => {
      cancel();
      signal('ready');
      stripFreshParameter();
    };
    port2.postMessage(null);
    return cancel;
  }, [ready]);
  return children;
}

/** Hand off only after restoration and the matching terminal or ending commit. */
export default function StartupHandoff({ children }: PropsWithChildren) {
  return <StartupBoundary><CommittedTerminal>{children}</CommittedTerminal></StartupBoundary>;
}
