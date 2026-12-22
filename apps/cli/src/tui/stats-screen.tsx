import { addDays, type DaySummary, weekdayOf, weekStartOf } from "@open-pomodoro/core";
import { Box } from "ink";
import { useMemo, useState } from "react";
import { formatMinutes, formatPercent, WEEKDAYS } from "../format.js";
import { collectStats, currentStreak, daysIn } from "../stats.js";
import { goalBar, heatmap, heatmapStart } from "./charts.js";
import { NoticeLine, type ScreenProps, useScreenKeys } from "./screen.js";
import { Text } from "./text.js";

const BAR_WIDTH = 24;
const MAX_TAGS = 7;
const MAX_WEEKS = 53;
/** Rows needed to show the heatmap under the week. */
const HEATMAP_ROWS = 24;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function StatsScreen(screen: ScreenProps) {
  const { model, snapshot, width, rows } = screen;
  const { status, settings, notice } = snapshot;
  const [weeksBack, setWeeksBack] = useState(0);
  const { day: today, completedFocus } = status.today;
  const heatWeeks = Math.max(1, Math.min(MAX_WEEKS, Math.floor((width - 3) / 2)));

  // The snapshot changes every second; the numbers only when a session or a setting does.
  const version = [
    today,
    completedFocus,
    status.state,
    status.session?.id,
    JSON.stringify(status.session?.interruptions),
    JSON.stringify(settings),
  ].join();
  const { week, streak, heatDays } = useMemo(() => {
    const from = addDays(weekStartOf(today, settings.weekStartsOn), -7 * weeksBack);
    return {
      week: {
        from,
        to: addDays(from, 6),
        ...collectStats(model.ctx, { from, to: addDays(from, 6) }),
      },
      streak: currentStreak(model.ctx),
      heatDays: daysIn(model.ctx, {
        from: heatmapStart(today, heatWeeks, settings.weekStartsOn),
        to: today,
      }),
    };
    // `version` stands for everything read from the database.
  }, [version, weeksBack, heatWeeks]);

  useScreenKeys(screen, true, (_input, key) => {
    if (key.leftArrow) setWeeksBack(weeksBack + 1);
    else if (key.rightArrow) setWeeksBack(Math.max(0, weeksBack - 1));
  });

  const day = heatDays.at(-1) as DaySummary;
  const max = Math.max(settings.dailyGoal, ...week.days.map((d) => d.completedFocus));
  const heat = heatmap(heatDays);
  const { summary } = week;

  return (
    <>
      <Text wrap="truncate">
        <Text bold>Today </Text>
        {day.completedFocus}/{day.goal} · {formatMinutes(day.focusMs)} focus · {day.abandonedFocus}{" "}
        abandoned · interruptions {day.interruptionsInternal} internal, {day.interruptionsExternal}{" "}
        external
      </Text>
      <Text wrap="truncate">
        <Text bold>Streak </Text>
        {plural(streak.current, "day")} · longest {plural(streak.longest, "day")}
      </Text>
      <Text wrap="truncate">
        <Text bold>
          Week {week.from} – {week.to}{" "}
        </Text>
        · {summary.completedFocus} done · {formatMinutes(summary.focusMs)}
        {summary.completionRate !== null && ` · ${formatPercent(summary.completionRate)} completed`}
      </Text>
      <Box>
        <Box flexDirection="column" flexShrink={0} marginRight={2}>
          {week.days.map((d) => (
            <Text key={d.day} bold={d.day === today}>
              {WEEKDAYS[weekdayOf(d.day)]}{" "}
              <Text color={d.goalMet ? "green" : "red"}>
                {goalBar(d.completedFocus, d.goal, max, BAR_WIDTH)}
              </Text>{" "}
              {String(d.completedFocus).padStart(2)}
            </Text>
          ))}
        </Box>
        <Box flexDirection="column">
          {week.tags.slice(0, MAX_TAGS).map((t) => (
            <Text key={t.tag ?? ""} wrap="truncate">
              {String(t.completedFocus).padStart(3)} · {formatMinutes(t.focusMs)}{" "}
              {t.tag ?? <Text dimColor>no tag</Text>}
            </Text>
          ))}
        </Box>
      </Box>
      {rows >= HEATMAP_ROWS && (
        <Box flexDirection="column">
          <Text dimColor wrap="truncate">
            {"    "}
            {heat.months}
          </Text>
          {heat.rows.map((row, i) => (
            <Text key={i} wrap="truncate">
              <Text dimColor>{WEEKDAYS[(settings.weekStartsOn + i) % 7]} </Text>
              <Text color="green">{row}</Text>
            </Text>
          ))}
        </Box>
      )}
      {notice ? (
        <NoticeLine notice={notice} />
      ) : (
        <Text dimColor>←→ week · │ daily goal · ? help · q quit</Text>
      )}
    </>
  );
}
