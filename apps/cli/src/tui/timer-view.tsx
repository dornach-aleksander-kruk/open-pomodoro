import { plannedMsFor } from "@open-pomodoro/core";
import { Box } from "ink";
import { formatClock, kindLabel } from "../format.js";
import type { Status } from "../timer.js";
import { bigClock, goalDots, progressBar } from "./digits.js";
import type { Snapshot } from "./model.js";
import { Text } from "./text.js";

const MAX_BAR = 48;

function stateColor({ state, session }: Status): string {
  if (state === "idle") return "gray";
  if (state === "paused") return "yellow";
  return session?.kind === "focus" ? "red" : "green";
}

function heading({ state, session, next }: Status): string {
  if (!session) return `Next: ${kindLabel(next.kind).toLowerCase()}`;
  return state === "paused" ? `${kindLabel(session.kind)} · paused` : kindLabel(session.kind);
}

function cycleText({ next, session }: Status): string {
  if (session?.kind === "long_break" || next.kind === "long_break") return "";
  if (next.untilLongBreak === 0) return "";
  const sessions = next.untilLongBreak === 1 ? "session" : "sessions";
  return `Long break after ${next.untilLongBreak} more focus ${sessions}`;
}

export interface TimerViewProps {
  snapshot: Snapshot;
  width: number;
  /** Uses a one-line clock, to leave room for a panel below. */
  compact?: boolean;
}

export function TimerView({ snapshot, width, compact = false }: TimerViewProps) {
  const { status, settings, tag } = snapshot;
  const { session, today } = status;
  const color = stateColor(status);
  const clock = formatClock(session?.remainingMs ?? plannedMsFor(status.next.kind, settings));
  const rows = bigClock(clock);
  const bar = progressBar(
    session ? session.elapsedMs / session.plannedMs : 0,
    Math.max(1, Math.min(MAX_BAR, width)),
  );
  const { internal, external } = session?.interruptions ?? { internal: 0, external: 0 };
  const cycle = cycleText(status);

  return (
    <Box flexDirection="column">
      <Text bold color={color}>
        {heading(status)}
      </Text>
      <Box flexDirection="column" marginY={compact ? 0 : 1}>
        {!compact && (rows[0] ?? "").length <= width ? (
          rows.map((row, i) => (
            <Text key={i} color={color}>
              {row}
            </Text>
          ))
        ) : (
          <Text bold color={color}>
            {clock}
          </Text>
        )}
      </Box>
      <Text>
        <Text color={color}>{bar.done}</Text>
        <Text dimColor>{bar.left}</Text>
      </Text>
      <Text>
        Today {today.completedFocus}/{today.goal}{" "}
        <Text color="red">{goalDots(today.completedFocus, today.goal)}</Text>
      </Text>
      {cycle !== "" && <Text dimColor>{cycle}</Text>}
      <Text wrap="truncate">
        <Text dimColor>Tag </Text>
        {tag?.name ?? <Text dimColor>none</Text>}
      </Text>
      {session?.note && (
        <Text wrap="truncate">
          <Text dimColor>Note </Text>
          {session.note}
        </Text>
      )}
      {internal + external > 0 && (
        <Text>
          <Text dimColor>Interruptions </Text>
          {internal} internal, {external} external
        </Text>
      )}
    </Box>
  );
}
