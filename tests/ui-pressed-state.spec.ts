/**
 * Toggle buttons keep their pressed state for each platform's screen reader without an ARIA attribute axe forbids
 * (#809): web reads aria-pressed and gets no `selected`; native has no aria-pressed and gets `selected`.
 */
import { expect, it } from 'vitest';
import { pressedState } from '../src/ui/pressedState';

it('leaves selected out on web, where react-native-web 0.22 would emit aria-selected on a button', () => {
  expect(pressedState(true, undefined, 'web')).toEqual({});
  expect(pressedState(false, true, 'web')).toEqual({ disabled: true });
});

it('keeps selected on Android and iOS, which have no aria-pressed', () => {
  expect(pressedState(true, undefined, 'android')).toEqual({ selected: true });
  expect(pressedState(false, false, 'ios')).toEqual({ selected: false, disabled: false });
});

it('defaults to the running platform, web under the unit harness', () => {
  expect(pressedState(true)).toEqual({});
});
