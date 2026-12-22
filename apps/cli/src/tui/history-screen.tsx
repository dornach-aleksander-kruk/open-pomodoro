import { addDays, type DayKey, elapsedMs, type Session, weekdayOf } from "@open-pomodoro/core";
import { Box, useInput } from "ink";
import { useState } from "react";
import { formatMinutes, formatTime, kindLabel, WEEKDAYS } from "../format.js";
import { addPastSession, deleteSession, type PastSession, sessionsOn } from "../history.js";
import { findOrCreateTag, tagSession } from "../timer.js";
import type { TimerModel } from "./model.js";
import { NoteEditor } from "./note-editor.js";
import { Confirm, NoticeLine, type ScreenProps, useScreenKeys } from "./screen.js";
import { TagPicker, visibleRange } from "./tag-picker.js";
import { TextField, useTextInput } from "./text-input.js";
import { Text } from "./text.js";

type Panel =
  | { type: "add" }
  | { type: "delete"; session: Session }
  | { type: "note"; session: Session }
  | { type: "tags"; session: Session };

/** Rows taken by everything but the list, for each panel. */
const CHROME: Record<Panel["type"] | "none", number> = {
  none: 9,
  delete: 10,
  note: 14,
  add: 15,
  tags: 18,
};

const FIELDS = ["time", "minutes", "tag", "note"] as const;
type Field = (typeof FIELDS)[number];
const FIELD_LABELS: Record<Field, string> = {
  time: "Start (HH:MM)",
  minutes: "Minutes",
  tag: "Tag",
  note: "Note",
};

interface AddFormProps {
  model: TimerModel;
  day: DayKey;
  onClose: () => void;
}

function AddForm({ model, day, onClose }: AddFormProps) {
  const [values, setValues] = useState<Record<Field, string>>({
    time: "",
    minutes: String(model.getSnapshot().settings.focusMinutes),
    tag: "",
    note: "",
  });
  const [index, setIndex] = useState(0);
  const field = FIELDS[index] as Field;
  const { value, text, reset } = useTextInput("");

  const move = (to: number) => {
    setValues({ ...values, [field]: text });
    setIndex(to);
    reset(values[FIELDS[to] as Field]);
  };
  useInput((_input, key) => {
    if (key.escape) return onClose();
    if (key.upArrow || (key.tab && key.shift)) return move(Math.max(0, index - 1));
    const last = index === FIELDS.length - 1;
    if (key.downArrow || key.tab) return move(last ? index : index + 1);
    if (!key.return) return;
    if (!last) return move(index + 1);
    const input: PastSession = { day, ...values, [field]: text };
    let saved = false;
    model.act(() => {
      const session = addPastSession(model.ctx, input);
      saved = true;
      return `Focus session from ${formatTime(session.startedAt)} added`;
    });
    if (saved) onClose();
  });

  return (
    <Box flexDirection="column">
      <Text bold>Add a completed focus session on {day}</Text>
      {FIELDS.map((name, i) => (
        <Box key={name}>
          <Box width={18} flexShrink={0}>
            <Text {...(i === index ? { color: "cyan" } : {})}>
              {i === index ? "› " : "  "}
              {FIELD_LABELS[name]}
            </Text>
          </Box>
          {i === index ? <TextField value={value} /> : <Text wrap="truncate">{values[name]}</Text>}
        </Box>
      ))}
      <Text dimColor>enter next, then save · ↑↓ move · esc cancel</Text>
    </Box>
  );
}

function SessionRow(props: { session: Session; selected: boolean; tag: string; now: number }) {
  const { session, selected, tag, now } = props;
  const end = session.endedAt === null ? "now  " : formatTime(session.endedAt);
  const columns = [
    `${formatTime(session.startedAt)}–${end}`,
    kindLabel(session.kind).padEnd(11),
    session.status.padEnd(9),
    formatMinutes(elapsedMs(session, now)).padStart(6),
    tag,
    session.note ?? "",
  ];
  return (
    <Text wrap="truncate" {...(selected ? { color: "cyan" } : {})}>
      {selected ? "› " : "  "}
      {columns.filter((column) => column !== "").join("  ")}
    </Text>
  );
}

export function HistoryScreen(screen: ScreenProps) {
  const { model, snapshot, rows } = screen;
  const today = snapshot.status.today.day;
  const [daysBack, setDaysBack] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);

  const day = addDays(today, -daysBack);
  const sessions = sessionsOn(model.ctx, day);
  const found = sessions.findIndex((s) => s.id === selectedId);
  // The latest session, until the user picks another.
  const index = found === -1 ? sessions.length - 1 : found;
  const selected = sessions[index];
  const tags = new Map(model.tags(true).map((t) => [t.id, t.name]));
  const close = () => setPanel(null);

  const go = (back: number) => {
    setDaysBack(Math.max(0, back));
    setSelectedId(null);
  };
  const select = (to: number) => setSelectedId(sessions[to]?.id ?? selectedId);

  useScreenKeys(screen, panel === null, (input, key) => {
    if (key.leftArrow) return go(daysBack + 1);
    if (key.rightArrow) return go(daysBack - 1);
    if (key.pageUp) return go(daysBack + 7);
    if (key.pageDown) return go(daysBack - 7);
    if (key.upArrow) return select(index - 1);
    if (key.downArrow) return select(index + 1);
    if (input === "a") return setPanel({ type: "add" });
    if (!selected) return;
    if (input === "d") return setPanel({ type: "delete", session: selected });
    if (input !== "t" && input !== "n") return;
    if (selected.kind !== "focus")
      return model.showError("Only focus sessions have tags and notes");
    setPanel({ type: input === "t" ? "tags" : "note", session: selected });
  });

  const size = Math.max(3, rows - CHROME[panel?.type ?? "none"]);
  const [from, to] = visibleRange(index, sessions.length, size);
  const done = sessions.filter((s) => s.kind === "focus" && s.status === "completed").length;

  return (
    <>
      <Text wrap="truncate">
        <Text bold>
          {WEEKDAYS[weekdayOf(day)]} {day}
        </Text>
        {day === today && " (today)"} · {done} completed
        {sessions.length > size && ` · ${from + 1}–${to} of ${sessions.length}`}
      </Text>
      <Box flexDirection="column" marginY={1}>
        {sessions.length === 0 && <Text dimColor>No sessions on this day</Text>}
        {sessions.slice(from, to).map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            selected={session === selected}
            tag={session.tagId === null ? "" : (tags.get(session.tagId) ?? "")}
            now={model.ctx.now()}
          />
        ))}
      </Box>
      <NoticeLine notice={snapshot.notice} />
      {panel === null && (
        <Text dimColor>
          ←→ day · ↑↓ choose · a add · t tag · n note · d delete · ? help · q quit
        </Text>
      )}
      {panel?.type === "add" && <AddForm model={model} day={day} onClose={close} />}
      {panel?.type === "delete" && (
        <Confirm
          question={`Delete the ${kindLabel(panel.session.kind).toLowerCase()} from ${formatTime(panel.session.startedAt)}?`}
          onAnswer={(yes) => {
            if (yes) {
              model.act(() => {
                deleteSession(model.ctx, panel.session.id);
                return "Session deleted";
              });
            }
            close();
          }}
        />
      )}
      {panel?.type === "note" && (
        <NoteEditor
          session={panel.session}
          onSave={(note) => {
            model.setNote(panel.session.id, note);
            close();
          }}
          onCancel={close}
        />
      )}
      {panel?.type === "tags" && (
        <TagPicker
          model={model}
          currentId={panel.session.tagId}
          title={`Tag for the focus session from ${formatTime(panel.session.startedAt)}`}
          onPick={(tag) =>
            model.act(() => void tagSession(model.ctx, panel.session.id, tag?.id ?? null))
          }
          onCreate={(name) =>
            model.act(() => {
              const { tag } = findOrCreateTag(model.ctx, name);
              tagSession(model.ctx, panel.session.id, tag.id);
            })
          }
          onClose={close}
        />
      )}
    </>
  );
}
