import { Box, type Key, useInput } from "ink";
import type { Notice, Snapshot, TimerModel } from "./model.js";
import { Text } from "./text.js";

export const VIEWS = ["timer", "stats", "history", "settings"] as const;
export type View = (typeof VIEWS)[number];

export interface ScreenProps {
  model: TimerModel;
  snapshot: Snapshot;
  /** Space inside the frame. */
  width: number;
  /** Height of the whole terminal. */
  rows: number;
  /** False while the help covers the screen. */
  active: boolean;
  onNavigate: (view: View) => void;
  onHelp: () => void;
  onQuit: () => void;
}

/**
 * Keys of a screen. The ones that work everywhere (1-4, ? and q) are handled
 * here; turn it off while a panel with its own keys or text field is open.
 */
export function useScreenKeys(
  screen: ScreenProps,
  enabled: boolean,
  onKey: (input: string, key: Key) => void,
): void {
  useInput(
    (input, key) => {
      if (key.ctrl || key.meta) return;
      screen.model.clearNotice();
      const view = VIEWS[Number(input) - 1];
      if (view) screen.onNavigate(view);
      else if (input === "?") screen.onHelp();
      else if (input === "q") screen.onQuit();
      else onKey(input, key);
    },
    { isActive: screen.active && enabled },
  );
}

export function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <Text color={notice.tone === "error" ? "red" : "cyan"} wrap="truncate">
      {notice.text}
    </Text>
  );
}

/** A yes/no question; any key but y means no. */
export function Confirm({
  question,
  onAnswer,
}: {
  question: string;
  onAnswer: (yes: boolean) => void;
}) {
  useInput((input) => onAnswer(input === "y"));
  return (
    <Box>
      <Text color="yellow">{question} y yes · any other key no</Text>
    </Box>
  );
}
