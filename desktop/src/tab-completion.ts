export type TabContext = { prefix: string; suffix: string };

export const TAB_IDLE_MS = 350;

/** Only the newest focused editor snapshot can complete. */
export class TabCompletionQueue<T extends TabContext> {
  private work: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private readonly provider: (context: T, signal: AbortSignal) => Promise<string>;
  private readonly show: (context: T, text: string) => void;
  private readonly idleMs: number;

  constructor(
    provider: (context: T, signal: AbortSignal) => Promise<string>,
    show: (context: T, text: string) => void,
    idleMs = TAB_IDLE_MS,
  ) {
    this.provider = provider;
    this.show = show;
    this.idleMs = idleMs;
  }

  schedule(context: T, local: string | null = null) {
    this.cancel();
    const next = new AbortController();
    this.work = next;
    if (local !== null) {
      queueMicrotask(() => {
        if (this.work !== next || next.signal.aborted) return;
        this.work = null;
        if (local) this.show(context, local);
      });
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.complete(context, next);
    }, this.idleMs);
  }

  cancel() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const pending = this.work;
    this.work = null;
    pending?.abort();
  }

  private async complete(context: T, active: AbortController) {
    try {
      const text = await this.provider(context, active.signal);
      if (text && active === this.work && !active.signal.aborted) this.show(context, text);
    } catch {
      // Inline suggestions are optional. A cancelled or unavailable provider leaves normal typing alone.
    } finally {
      if (this.work === active) this.work = null;
    }
  }
}
