import {
  type InterruptionKind,
  parseTagName,
  type Session,
  type SessionKind,
  type Settings,
  type Tag,
} from "@open-pomodoro/core";
import type { Alert } from "../alerts.js";
import type { Context } from "../context.js";
import { CliError, isUserError } from "../errors.js";
import { formatTime, kindLabel } from "../format.js";
import {
  changeTimer,
  findOrCreateTag,
  getStatus,
  logInterruption,
  noteSession,
  pollTimer,
  skipDueBreak,
  startTimer,
  type Status,
  tagSession,
  todaysSessions,
} from "../timer.js";

export interface Notice {
  text: string;
  tone: "info" | "error";
}

export interface Snapshot {
  status: Status;
  settings: Settings;
  notice: Notice | null;
  /** The running focus session's tag, or the one the next focus session will get. */
  tag: Tag | null;
}

/** A session that ended longer ago than this is only mentioned: no alert, no auto-start. */
const FRESH_MS = 60_000;
const SECOND = 1000;

const lower = (kind: SessionKind) => kindLabel(kind).toLowerCase();

function autoStarts(kind: SessionKind, settings: Settings): boolean {
  return kind === "focus" ? settings.autoStartFocus : settings.autoStartBreaks;
}

/**
 * The state behind the timer view. The database is the source of truth: it's
 * read again every second, so changes made by `pomo` in another terminal show up.
 */
export class TimerModel {
  /** For views that read more than the snapshot holds. */
  readonly ctx: Context;
  #alert: Alert;
  #watchedId: string | null = null;
  #nextTagId: string | null;
  #notice: Notice | null = null;
  #snapshot: Snapshot;
  #listeners = new Set<() => void>();

  constructor(ctx: Context, alert: Alert) {
    this.ctx = ctx;
    this.#alert = alert;
    const focus = todaysSessions(ctx, ctx.store.settings.load()).filter((s) => s.kind === "focus");
    this.#nextTagId = focus.at(-1)?.tagId ?? null;
    this.#snapshot = this.#read();
  }

  getSnapshot = (): Snapshot => this.#snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Keeps the snapshot current until the returned function is called. */
  start = (): (() => void) => {
    let timeout: NodeJS.Timeout;
    const schedule = () => {
      const { status } = this.#snapshot;
      // Wake up just as the countdown reaches the next whole second.
      const partial = status.state === "running" ? (status.session?.remainingMs ?? 0) % SECOND : 0;
      timeout = setTimeout(() => {
        this.poll();
        schedule();
      }, partial || SECOND);
    };
    schedule();
    return () => clearTimeout(timeout);
  };

  poll = (): void => {
    this.#snapshot = this.#read();
    for (const listener of this.#listeners) listener();
  };

  clearNotice(): void {
    if (!this.#notice) return;
    this.#notice = null;
    this.poll();
  }

  /** Starts the next session, or pauses or resumes the current one. */
  toggle(): void {
    this.act(() => {
      const { state, next } = getStatus(this.ctx);
      // It ran out just now; let the poll announce it instead of starting the next one.
      if (state === "idle" && this.#watchedId !== null) return;
      if (state === "idle") this.#startNext(next.kind);
      else changeTimer(this.ctx, state === "running" ? "pause" : "resume");
    });
  }

  skip(): void {
    this.act(() => {
      const { state } = getStatus(this.ctx);
      const { kind } = state === "idle" ? skipDueBreak(this.ctx) : changeTimer(this.ctx, "skip");
      return `${kindLabel(kind)} skipped`;
    });
  }

  abandon(): void {
    this.act(() => {
      const { kind } = changeTimer(this.ctx, "abandon");
      return `${kindLabel(kind)} abandoned. It doesn't count toward today's goal.`;
    });
  }

  interrupt(kind: InterruptionKind): void {
    this.act(() => {
      logInterruption(this.ctx, kind);
      return `${kind === "internal" ? "Internal" : "External"} interruption logged`;
    });
  }

  /** The running focus session or, between them, today's last one. */
  noteTarget(): Session | undefined {
    const running = this.tagTarget();
    if (running !== null) return this.ctx.store.sessions.findById(running);
    return todaysSessions(this.ctx, this.#snapshot.settings)
      .filter((s) => s.kind === "focus")
      .at(-1);
  }

  setNote(sessionId: string, note: string): void {
    this.act(() => (noteSession(this.ctx, sessionId, note).note ? "Note saved" : "Note removed"));
  }

  /** Stops an action with a message for the user. */
  fail(text: string): never {
    throw new CliError(text);
  }

  showError(text: string): void {
    this.act(() => this.fail(text));
  }

  tags(includeArchived = false): Tag[] {
    return this.ctx.store.tags.list({ includeArchived });
  }

  /** The focus session a tag picked now belongs to; null when it's for the next one. */
  tagTarget(): string | null {
    const { session } = this.#snapshot.status;
    return session?.kind === "focus" ? session.id : null;
  }

  /** Tags the given session and the focus sessions after it. An archived tag is restored. */
  pickTag(tag: Tag | null, sessionId: string | null): void {
    this.act(() => {
      if (tag?.archived) this.ctx.store.tags.update({ ...tag, archived: false });
      if (sessionId !== null) tagSession(this.ctx, sessionId, tag?.id ?? null);
      this.#nextTagId = tag?.id ?? null;
    });
  }

  createTag(name: string, sessionId: string | null): void {
    this.act(() => {
      const { tag } = findOrCreateTag(this.ctx, name);
      this.pickTag(tag, sessionId);
    });
  }

  renameTag(tag: Tag, name: string): void {
    this.act(() => {
      const parsed = parseTagName(name);
      if (!parsed.ok) throw new CliError(parsed.error);
      this.ctx.store.tags.update({ ...tag, name: parsed.value });
      return `Renamed ${tag.name} to ${parsed.value}`;
    });
  }

  /** Archives a tag, or restores an archived one. */
  toggleArchived(tag: Tag): void {
    this.act(() => {
      this.ctx.store.tags.update({ ...tag, archived: !tag.archived });
      return `${tag.name} ${tag.archived ? "restored" : "archived"}`;
    });
  }

  /** Runs an action; a problem the user can fix becomes a notice instead of a crash. */
  act(action: () => string | void): void {
    this.#notice = null;
    try {
      const text = action();
      if (text) this.#notice = { text, tone: "info" };
    } catch (error) {
      if (!isUserError(error)) throw error;
      this.#notice = { text: error.message, tone: "error" };
    }
    this.poll();
  }

  #startNext(kind: SessionKind): void {
    startTimer(this.ctx, { kind, tagId: kind === "focus" ? (this.#nextTag()?.id ?? null) : null });
  }

  #nextTag(): Tag | null {
    const tag =
      this.#nextTagId === null ? undefined : this.ctx.store.tags.findById(this.#nextTagId);
    return tag && !tag.archived ? tag : null;
  }

  #read(): Snapshot {
    const { status: polled, finished } = pollTimer(this.ctx, this.#watchedId);
    const settings = this.ctx.store.settings.load();
    const status = finished ? this.#onFinished(finished, polled, settings) : polled;

    const { session } = status;
    this.#watchedId = session?.id ?? null;
    if (session?.kind === "focus") this.#nextTagId = session.tagId;
    const tag =
      session?.kind === "focus" && session.tagId !== null
        ? (this.ctx.store.tags.findById(session.tagId) ?? null)
        : this.#nextTag();
    return { status, settings, notice: this.#notice, tag };
  }

  /** Announces a session that ran out and starts the next one if the settings say so. */
  #onFinished(finished: Session, status: Status, settings: Settings): Status {
    const endedAt = finished.endedAt as number;
    const { completedFocus, goal } = status.today;
    if (this.ctx.now() - endedAt > FRESH_MS) {
      const text = `${kindLabel(finished.kind)} ended at ${formatTime(endedAt)}, while you were away`;
      this.#notice = { text, tone: "info" };
      return status;
    }

    const title = finished.kind === "focus" ? "Focus done" : "Break over";
    const next =
      status.next.kind === "focus" ? "Time to focus." : `Time for a ${lower(status.next.kind)}.`;
    const reached = finished.kind === "focus" && completedFocus === goal;
    const message = reached ? `Daily goal reached! ${next}` : next;
    this.#notice = { text: `${title}. ${message}`, tone: "info" };
    void this.#alert(title, `${message} ${completedFocus}/${goal} today.`, settings);

    if (status.session || !autoStarts(status.next.kind, settings)) return status;
    try {
      this.#startNext(status.next.kind);
    } catch (error) {
      // Another pomo got there first; show its session.
      if (!isUserError(error)) throw error;
    }
    return getStatus(this.ctx);
  }
}
