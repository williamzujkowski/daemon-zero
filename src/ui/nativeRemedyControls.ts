import { createContext, useCallback, useContext, type ComponentRef } from 'react';
import type { View } from 'react-native';

export type NativeRemedyControl = `allocation:${string}` | `operative:${string}`;
export type NativeControlHost = ComponentRef<typeof View>;

export const NativeControlRegistry = createContext<Map<NativeRemedyControl, NativeControlHost> | null>(null);

export function useNativeControlRef(control: NativeRemedyControl | undefined, enabled: boolean) {
  const registry = useContext(NativeControlRegistry);
  return useCallback((node: NativeControlHost | null) => {
    if (control === undefined || registry === null || !enabled) return;
    if (node === null) registry.delete(control);
    else registry.set(control, node);
  }, [control, enabled, registry]);
}
