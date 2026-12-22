import type { Session } from "@open-pomodoro/core";
import { Box } from "ink";
import { useState } from "react";
import type { Status } from "../timer.js";
import { NoteEditor } from "./note-editor.js";
import { Confirm, NoticeLine, type ScreenProps, useScreenKeys } from "./screen.js";
import { TagPicker } from "./tag-picker.js";
import { TimerView } from "./timer-view.js";
import { Text } from "./text.js";

type Panel =
  | { type: "abandon" }
  | { type: "note"; session: Session }
  | { type: "tags"; sessionId: string | null };

/** Rows needed for the large clock together with the tag picker. */
const ROOMY = 30;

/** The keys that do something right now. */
export function keyHints({ state, session, next }: Status): string {
  const space = { idle: "start", running: "pause", paused: "resume" }[state];
  const hints = [`space ${space}`];
  if (session?.kind === "focus") hints.push("x abandon", "i/e interrupt");
  else if (session || next.kind !== "focus") hints.push("s skip break");
  return [...hints, "t tag", "n note", "? help", "q quit"].join(" · ");
}

export function TimerScreen(screen: ScreenProps) {
  const { model, snapshot, width, rows } = screen;
  const { status, notice, tag } = snapshot;
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);

  useScreenKeys(screen, panel === null, (input) => {
    switch (input) {
      case " ":
        return model.toggle();
      case "s":
        return model.skip();
      case "x":
        if (status.session?.kind === "focus") setPanel({ type: "abandon" });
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
      }
    }
  });

  return (
    <>
      <TimerView
        snapshot={snapshot}
        width={width}
        compact={panel?.type === "tags" && rows < ROOMY}
      />
      <Box flexDirection="column" marginTop={1}>
        <NoticeLine notice={notice} />
        {panel === null && <Text dimColor>{keyHints(status)}</Text>}
        {panel?.type === "abandon" && (
          <Confirm
            question="Abandon this focus session? It won't count toward the goal."
            onAnswer={(yes) => {
              if (yes) model.abandon();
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
            currentId={tag?.id ?? null}
            title={
              panel.sessionId === null ? "Tag for the next focus session" : "Tag for this session"
            }
            onPick={(picked) => model.pickTag(picked, panel.sessionId)}
            onCreate={(name) => model.createTag(name, panel.sessionId)}
            onClose={close}
          />
        )}
      </Box>
    </>
  );
}
