import { MAX_NOTE_LENGTH, type Session } from "@open-pomodoro/core";
import { Box, useInput } from "ink";
import { formatTime } from "../format.js";
import { TextField, useTextInput } from "./text-input.js";
import { Text } from "./text.js";

export interface NoteEditorProps {
  session: Session;
  onSave: (note: string) => void;
  onCancel: () => void;
}

export function NoteEditor({ session, onSave, onCancel }: NoteEditorProps) {
  const { value, text } = useTextInput(session.note ?? "");
  const tooLong = text.trim().length > MAX_NOTE_LENGTH;
  useInput((_input, key) => {
    if (key.escape) onCancel();
    else if (key.return && !tooLong) onSave(text);
  });
  return (
    <Box flexDirection="column">
      <Text bold>Note for the focus session from {formatTime(session.startedAt)}</Text>
      <TextField value={value} />
      {tooLong && (
        <Text color="red">
          {text.trim().length}/{MAX_NOTE_LENGTH} characters: too long to save
        </Text>
      )}
      <Text dimColor>enter save · esc cancel</Text>
    </Box>
  );
}
