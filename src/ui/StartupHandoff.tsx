import type { PropsWithChildren } from 'react';

/** Native opens the terminal directly. The web export owns a document shell. */
export default function StartupHandoff({ children }: PropsWithChildren) {
  return children;
}
