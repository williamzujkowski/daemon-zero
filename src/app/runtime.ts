/**
 * Coordinates hydration, one live interval, explicit checkpoints and dormant resume.
 * Reference counting handles React effect remounts without duplicate loops or loads. A save from a newer build
 * leaves the runtime idle until the player's confirmed escape (#736).
 */
import { CONTENT } from '../content';
import { createInitialState, type ActionResult } from '../engine';
import type { Clock } from './clock';
import type { Lifecycle } from './platform';
import type { Persistence } from './storage';
import type { GameAction, GameStore } from './store';

const SAVE_INTERVAL_MS = 5000;
const WRITE_ERROR = 'The save could not be written. Autosave will retry; keep the app open.';
export const NEWER_SAVE_CHANGED = 'The save changed while this was open. Reload the game.';
/** The re-read failed: nothing says the save changed, only that it could not be checked (#747). */
export const NEWER_SAVE_UNREADABLE = 'The save could not be read again, so nothing was erased. Reload the game.';

export class GameRuntime {
  private users = 0;
  private activation = 0;
  private initialized = false;
  private loading: Promise<void> | null = null;
  private active = false;
  private backgroundAtMs: number | null = null;
  private lastMono = 0;
  private lastSaveMono = 0;
  private timer: ReturnType<Clock['every']> | null = null;
  private unsubscribe: (() => void) | null = null;
  private savingEnabled = true;
  /** The newer save's exact text while it is held: no timer, no write, until replaceNewerSave (#736). */
  private newerRaw: string | null = null;

  constructor(
    readonly game: GameStore,
    private readonly persistence: Persistence,
    private readonly lifecycle: Lifecycle,
    private readonly clock: Clock,
  ) {}

  start(): () => void {
    this.users += 1;
    if (this.users === 1) {
      const activation = ++this.activation;
      this.active = this.lifecycle.current();
      this.unsubscribe = this.lifecycle.subscribe((active) => { this.changeActivity(active); });
      void this.initialize().then(() => {
        if (this.users === 0 || this.activation !== activation) return;
        if (this.active) this.resume();
      });
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.users -= 1;
      if (this.users !== 0) return;
      this.activation += 1;
      this.suspend();
      this.unsubscribe?.();
      this.unsubscribe = null;
    };
  }

  dispatch(action: GameAction, restoring = false): ActionResult {
    if (!this.active || !this.initialized || this.users === 0 || this.newerRaw !== null) {
      return { ok: false, state: this.game.store.getState().game, reason: 'The game is not active.' };
    }
    const wiped = this.sampleLive();
    const result = this.game.dispatch(action, restoring);
    if (result.ok || wiped) this.checkpoint();
    return result;
  }

  /** Pauses or resumes time (#347). Time up to now is applied first, and the choice is saved at once. */
  setPaused(paused: boolean): void {
    if (!this.initialized || this.newerRaw !== null || this.game.store.getState().paused === paused) return;
    if (this.active) this.sampleLive();
    else if (this.backgroundAtMs !== null) {
      // Toggled while hidden (#397 panel): the time away until now counts as it ran (none if it was paused), and
      // the next resume counts only from this moment.
      const wall = this.clock.wall();
      this.game.step(Math.max(0, wall - this.backgroundAtMs) / 1000);
      this.backgroundAtMs = wall;
    }
    this.game.setPaused(paused);
    this.lastMono = this.clock.monotonic();
    this.checkpoint();
  }

  /**
   * The one escape from a held newer save: re-read the slot, refuse if anything else wrote to it, otherwise start a
   * fresh run whose first checkpoint is the only write. No backup is kept (maintainer decision on #736).
   */
  async replaceNewerSave(): Promise<{ ok: true } | { ok: false; reason: string }> {
    const held = this.newerRaw;
    if (held === null) return { ok: true };
    let current: string | null;
    try { current = await this.persistence.peek(); } catch { return { ok: false, reason: NEWER_SAVE_UNREADABLE }; }
    if (current !== held) return { ok: false, reason: NEWER_SAVE_CHANGED };
    if (this.newerRaw !== held) return { ok: true };
    this.newerRaw = null;
    this.game.initialize(createInitialState(CONTENT), 0, null);
    if (this.active && this.users > 0) {
      // No catch-up: the time the screen was up belongs to no run.
      this.backgroundAtMs = null;
      this.resume();
    } else {
      this.backgroundAtMs = this.clock.wall();
      this.checkpoint();
    }
    return { ok: true };
  }

  private initialize(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<void> {
    try {
      const saved = await this.persistence.load();
      if ('kind' in saved) {
        this.newerRaw = saved.raw;
        this.game.holdNewer(saved.saveVersion, saved.versionKind);
        this.initialized = true;
        return;
      }
      const elapsed = saved.savedAtMs === null ? 0 : Math.max(0, this.clock.wall() - saved.savedAtMs) / 1000;
      this.game.initialize(saved.game, elapsed, saved.notice, saved.paused);
    } catch {
      this.savingEnabled = false;
      this.game.initialize(createInitialState(CONTENT), 0,
        'The save could not be read or backed up. Autosave is disabled; reopen to retry.');
    }
    this.initialized = true;
    this.backgroundAtMs = this.clock.wall();
  }

  private changeActivity(next: boolean): void {
    if (next === this.active) return;
    if (!this.initialized) { this.active = next; return; }
    if (next) { this.active = true; this.resume(); }
    else this.suspend();
  }

  private sampleLive(): boolean {
    const now = this.clock.monotonic();
    const elapsed = Math.max(0, now - this.lastMono) / 1000;
    this.lastMono = now;
    const previous = this.game.store.getState().game.iteration;
    this.game.step(elapsed);
    return this.game.store.getState().game.iteration !== previous;
  }

  private tick(): void {
    const wiped = this.sampleLive();
    if (wiped || this.clock.monotonic() - this.lastSaveMono >= SAVE_INTERVAL_MS) this.checkpoint();
  }

  private resume(): void {
    if (this.newerRaw !== null) return;
    if (this.backgroundAtMs !== null) {
      this.game.step(Math.max(0, this.clock.wall() - this.backgroundAtMs) / 1000);
      this.backgroundAtMs = null;
    }
    this.lastMono = this.clock.monotonic();
    this.checkpoint();
    if (this.timer === null) this.timer = this.clock.every(() => { this.tick(); }, 1000 / CONTENT.balance.tickHz);
  }

  private suspend(): void {
    if (this.initialized && this.active) {
      this.sampleLive();
      this.backgroundAtMs = this.clock.wall();
      this.checkpoint();
    }
    this.active = false;
    if (this.timer !== null) this.clock.cancel(this.timer);
    this.timer = null;
  }

  private checkpoint(): void {
    if (!this.savingEnabled || this.newerRaw !== null) return;
    this.lastSaveMono = this.clock.monotonic();
    const { game, paused } = this.game.store.getState();
    void this.persistence.save(game, this.clock.wall(), paused).then(
      () => { if (this.game.store.getState().notice === WRITE_ERROR) this.game.notify(null); },
      () => { this.game.notify(WRITE_ERROR); },
    );
  }
}
