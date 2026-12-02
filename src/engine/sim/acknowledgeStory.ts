/** The harness acknowledges mandatory reading with zero simulated time and no policy changes. */
import { acknowledgeStoryNotice, pendingStoryNotice } from '../storyNotice';
import type { GameState } from '../state';

export function acknowledgeStory(state: GameState): GameState {
  let current = state;
  for (let notice = pendingStoryNotice(current); notice !== null; notice = pendingStoryNotice(current)) {
    current = acknowledgeStoryNotice(current, notice).state;
  }
  return current;
}
