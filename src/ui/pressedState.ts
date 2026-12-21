/**
 * The accessibility state of a toggle button. Web announces it through `aria-pressed`; react-native-web 0.22 turns
 * `accessibilityState.selected` into `aria-selected`, which axe forbids on a button (#809), so web leaves it out.
 * React Native has no `aria-pressed`, so on Android and iOS `selected` is what the screen reader announces.
 */
import { Platform, type AccessibilityState } from 'react-native';

export function pressedState(pressed: boolean, disabled?: boolean, platform: string = Platform.OS): AccessibilityState {
  return {
    ...(platform === 'web' ? {} : { selected: pressed }),
    ...(disabled === undefined ? {} : { disabled }),
  };
}
