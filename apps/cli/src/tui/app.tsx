import type { Session } from "@open-pomodoro/core";
import { Box, Text, useApp, useInput, useWindowSize } from "ink";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Status } from "../timer.js";
import type { TimerModel } from "./model.js";
import { NoteEditor } from "./note-editor.js";
import { TagPicker } from "./tag-picker.js";
import { TimerView } from "./timer-view.js";

type Panel =
  | { type: "keys" }
  | { type: "help" }
  | { type: "abandon" }
  | { type: "note"; session: Session }
  | { type: "tags"; sessionId: string | null };

/** Rows needed for the large clock together with the tag picker or the help. */
const ROOMY = 30;

const KEYS: Panel = { type: "keys" };

/** The keys that do something right now. */
export function keyHints({ state, session, next }: Status): string {
  const space = { idle: "start", running: "pause", paused: "resume" }[state];
  const hints = [`space ${space}`];
  if (session?.kind === "focus") hints.push("x abandon", "i/e interrupt");
  else if (session || next.kind !== "focus") hints.push("s skip break");
  return [...hints, "t tag", "n note", "? help", "q quit"].join(" · ");
}

const HELP: [string, string][] = [
  ["space", "start, pause or resume"],
  ["s", "skip the break"],
  ["x", "abandon the focus session; it won't count toward the goal"],
  ["i / e", "log an internal (your own) or external interruption"],
  ["t", "pick, create, rename or archive a tag"],
  ["n", "write a note for the current or last focus session"],
  ["q", "quit; a running session keeps counting"],
];

function Help() {
  return (
    <Box flexDirection="column">
      {HELP.map(([key, text]) => (
        <Box key={key}>
          <Box width={8} flexShrink={0}>
            <Text bold>{key}</Text>
          </Box>
          <Text>{text}</Text>
        </Box>
      ))}
      <Text dimColor>any key closes this help</Text>
    </Box>
  );
}

export function App({ model }: { model: TimerModel }) {
  const { exit } = useApp();
  const { columns, rows } = useWindowSize();
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const [panel, setPanel] = useState<Panel>(KEYS);
  const { status, notice, tag } = snapshot;
  const focusing = status.session?.kind === "focus";

  useEffect(() => model.start(), [model]);

  const onKey = (input: string) => {
    switch (input) {
      case " ":
        return model.toggle();
      case "s":
        return model.skip();
      case "x":
        if (focusing) setPanel({ type: "abandon" });
        else model.showError("Only a focus session can be abandoned");
        return;
      case "i":
        return model.interrupt("internal");
      case "e":
        return model.interrupt("external");
      case "t":
        return setPanel({ type: "tags", sessionId: model.tagTarget() });
      case "n": {
        const session = model.noteTarget();
        if (session) setPanel({ type: "note", session });
        else model.showError("No focus session to note yet today");
        return;
      }
      case "?":
        return setPanel({ type: "help" });
      case "q":
        return exit();
    }
  };

  useInput(
    (input, key) => {
      if (panel.type === "help") return setPanel(KEYS);
      if (panel.type === "abandon") {
        if (input === "y") model.abandon();
        return setPanel(KEYS);
      }
      if (key.ctrl || key.meta) return;
      model.clearNotice();
      onKey(input);
    },
    { isActive: panel.type !== "note" && panel.type !== "tags" },
  );

  // Border and padding take three columns on each side.
  const width = Math.max(1, columns - 6);
  const tallPanel = panel.type === "tags" || panel.type === "help";
  const close = () => setPanel(KEYS);

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={2}>
      <TimerView snapshot={snapshot} width={width} compact={tallPanel && rows < ROOMY} />
      <Box flexDirection="column" marginTop={1}>
        {notice && <Text color={notice.tone === "error" ? "red" : "cyan"}>{notice.text}</Text>}
        {panel.type === "keys" && <Text dimColor>{keyHints(status)}</Text>}
        {panel.type === "help" && <Help />}
        {panel.type === "abandon" && (
          <Text color="yellow">
            Abandon this focus session? It won't count toward the goal. y yes · any other key no
          </Text>
        )}
        {panel.type === "note" && (
          <NoteEditor
            session={panel.session}
            onSave={(note) => {
              model.setNote(panel.session.id, note);
              close();
            }}
            onCancel={close}
          />
        )}
        {panel.type === "tags" && (
          <TagPicker
            model={model}
            currentId={tag?.id ?? null}
            sessionId={panel.sessionId}
            onClose={close}
          />
        )}
      </Box>
    </Box>
  );
}
