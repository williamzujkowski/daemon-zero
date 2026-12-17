/**
 * Focuses a blocking screen's heading on mount (#736, #745). On the web the boot shell may still be handing off,
 * so focus moves again once it has.
 */
import { useEffect, type ComponentRef, type RefObject } from 'react';
import { Platform, type View } from 'react-native';
import { focusHeading } from './focusHeading';

export function useInitialFocus(heading: RefObject<ComponentRef<typeof View> | null>): void {
  useEffect(() => {
    focusHeading(heading.current);
    if (Platform.OS !== 'web') return;
    const target = globalThis as unknown as { addEventListener?: (name: string, run: () => void) => void;
      removeEventListener?: (name: string, run: () => void) => void };
    const again = () => { focusHeading(heading.current); };
    target.addEventListener?.('daemon:startup-ready', again);
    return () => { target.removeEventListener?.('daemon:startup-ready', again); };
  }, [heading]);
}
