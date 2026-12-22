import { Box, useApp, useInput, useWindowSize } from "ink";
import { type ComponentType, useEffect, useState, useSyncExternalStore } from "react";
import { formatClock, kindLabel } from "../format.js";
import type { Status } from "../timer.js";
import { HistoryScreen } from "./history-screen.js";
import type { TimerModel } from "./model.js";
import { type ScreenProps, type View, VIEWS } from "./screen.js";
import { SettingsScreen } from "./settings-screen.js";
import { StatsScreen } from "./stats-screen.js";
import { TimerScreen } from "./timer-screen.js";
import { noColor, Text } from "./text.js";

const SCREENS: Record<View, ComponentType<ScreenProps>> = {
  timer: TimerScreen,
  stats: StatsScreen,
  history: HistoryScreen,
  settings: SettingsScreen,
};

const TITLES: Record<View, string> = {
  timer: "Timer",
  stats: "Stats",
  history: "History",
  settings: "Settings",
};

const HELP: Record<View | "everywhere", [string, string][]> = {
  timer: [
    ["space", "start, pause or resume"],
    ["s", "skip the break"],
    ["x", "abandon the focus session; it won't count toward the goal"],
    ["i / e", "log an internal (your own) or external interruption"],
    ["t", "pick, create, rename or archive a tag"],
    ["n", "write a note for the current or last focus session"],
  ],
  stats: [["← →", "earlier or later week"]],
  history: [
    ["← →", "earlier or later day; page up and page down move by a week"],
    ["↑ ↓", "choose a session"],
    ["a", "add a focus session you forgot to time"],
    ["t / n", "change the tag or the note"],
    ["d", "delete the session"],
  ],
  settings: [
    ["↑ ↓", "choose a setting"],
    ["← →", "change it by one step"],
    ["enter", "type a value, or switch on and off"],
    ["r", "back to the default"],
  ],
  everywhere: [
    ["1-4", "timer, stats, history, settings"],
    ["q", "quit; a running session keeps counting"],
  ],
};

function Help({ view, onClose }: { view: View; onClose: () => void }) {
  useInput(onClose);
  return (
    <Box flexDirection="column" marginTop={1}>
      {[...HELP[view], ...HELP.everywhere].map(([key, text]) => (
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

/** The running session in a few words, for views other than the timer. */
function shortStatus({ state, session }: Status): string {
  if (!session) return "";
  const clock = `${kindLabel(session.kind)} ${formatClock(session.remainingMs)}`;
  return state === "paused" ? `${clock} paused` : clock;
}

export function App({ model }: { model: TimerModel }) {
  const { exit } = useApp();
  const { columns, rows } = useWindowSize();
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const [view, setView] = useState<View>("timer");
  const [help, setHelp] = useState(false);

  // Here rather than in the timer view, so it ticks and alerts in every view.
  useEffect(() => model.start(), [model]);

  const Screen = SCREENS[view];
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      paddingX={2}
      {...(noColor() ? {} : { borderColor: "gray" })}
    >
      <Box justifyContent="space-between">
        <Text wrap="truncate">
          {VIEWS.map((name, i) => (
            <Text key={name} {...(name === view ? { bold: true } : { dimColor: true })}>
              {/* Marked with more than style, for terminals without it. */}
              {name === view ? "›" : " "}
              {i + 1} {TITLES[name]}{" "}
            </Text>
          ))}
        </Text>
        {view !== "timer" && <Text>{shortStatus(snapshot.status)}</Text>}
      </Box>
      {help && <Help view={view} onClose={() => setHelp(false)} />}
      {/* Hidden rather than removed, so the screen keeps its place. */}
      <Box flexDirection="column" display={help ? "none" : "flex"}>
        <Screen
          model={model}
          snapshot={snapshot}
          // Border and padding take three columns on each side.
          width={Math.max(1, columns - 6)}
          rows={rows}
          active={!help}
          onNavigate={setView}
          onHelp={() => setHelp(true)}
          onQuit={() => exit()}
        />
      </Box>
    </Box>
  );
}
