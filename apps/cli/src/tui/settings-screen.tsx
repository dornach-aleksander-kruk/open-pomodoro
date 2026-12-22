import {
  DEFAULT_SETTINGS,
  parseSettingValue,
  SETTING_KEYS,
  type SettingKey,
  type Settings,
} from "@open-pomodoro/core";
import { Box, useInput } from "ink";
import { useState } from "react";
import { WEEKDAYS } from "../format.js";
import { NoticeLine, type ScreenProps, useScreenKeys } from "./screen.js";
import { TextField, useTextInput } from "./text-input.js";
import { Text } from "./text.js";

const LABELS: Record<SettingKey, string> = {
  focusMinutes: "Focus session (minutes)",
  shortBreakMinutes: "Short break (minutes)",
  longBreakMinutes: "Long break (minutes)",
  longBreakEvery: "Long break after (sessions)",
  dailyGoal: "Daily goal (sessions)",
  autoStartBreaks: "Start breaks automatically",
  autoStartFocus: "Start focus automatically",
  sound: "Sound",
  notifications: "Desktop notifications",
  dayStartsAt: "Day starts at",
  weekStartsOn: "Week starts on",
};
const LABEL_WIDTH = 30;

export function formatSetting<K extends SettingKey>(key: K, value: Settings[K]): string {
  if (typeof value === "boolean") return value ? "on" : "off";
  if (key === "weekStartsOn") return WEEKDAYS[value as number] as string;
  return String(value);
}

/** The value one step up or down, or undefined for settings that are only typed in. */
export function stepSetting(key: SettingKey, settings: Settings, step: 1 | -1): string | undefined {
  const value = settings[key];
  if (typeof value === "boolean") return String(!value);
  if (key === "weekStartsOn") return String(((value as number) + step + 7) % 7);
  if (typeof value === "number") return String(value + step);
  return undefined;
}

function ValueEditor(props: {
  initial: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const { value, text } = useTextInput(props.initial);
  useInput((_input, key) => {
    if (key.return) props.onSave(text);
    else if (key.escape) props.onCancel();
  });
  return <TextField value={value} />;
}

export function SettingsScreen(screen: ScreenProps) {
  const { model, snapshot } = screen;
  const { settings, notice } = snapshot;
  const [index, setIndex] = useState(0);
  const [editing, setEditing] = useState(false);
  const selected = SETTING_KEYS[index] as SettingKey;

  const save = (raw: string): void =>
    model.act(() => {
      const parsed = parseSettingValue(selected, raw);
      if (!parsed.ok) return model.fail(parsed.error);
      model.ctx.store.settings.set(selected, parsed.value);
    });

  useScreenKeys(screen, !editing, (input, key) => {
    if (key.upArrow) return setIndex(Math.max(0, index - 1));
    if (key.downArrow) return setIndex(Math.min(SETTING_KEYS.length - 1, index + 1));
    if (input === "r") {
      return model.act(() => {
        model.ctx.store.settings.reset(selected);
        return `${LABELS[selected]} is back to ${formatSetting(selected, DEFAULT_SETTINGS[selected])}`;
      });
    }
    const typed = typeof settings[selected] !== "boolean" && selected !== "weekStartsOn";
    if (key.return && typed) return setEditing(true);
    if (key.leftArrow || key.rightArrow || key.return || input === " ") {
      const next = stepSetting(selected, settings, key.leftArrow ? -1 : 1);
      if (next !== undefined) save(next);
    }
  });

  return (
    <>
      <Box flexDirection="column" marginY={1}>
        {SETTING_KEYS.map((key, i) => {
          const value = formatSetting(key, settings[key]);
          const standard = formatSetting(key, DEFAULT_SETTINGS[key]);
          return (
            <Box key={key}>
              <Box width={LABEL_WIDTH} flexShrink={0}>
                <Text {...(i === index ? { color: "cyan" } : {})}>
                  {i === index ? "› " : "  "}
                  {LABELS[key]}
                </Text>
              </Box>
              {editing && i === index ? (
                <ValueEditor
                  initial={value}
                  onSave={(text) => {
                    save(text);
                    setEditing(false);
                  }}
                  onCancel={() => setEditing(false)}
                />
              ) : (
                <Text>
                  <Text bold>{value}</Text>
                  {value !== standard && <Text dimColor> (default {standard})</Text>}
                </Text>
              )}
            </Box>
          );
        })}
      </Box>
      <NoticeLine notice={notice} />
      <Text dimColor>
        {editing
          ? "enter save · esc cancel"
          : "↑↓ choose · ←→ change · enter edit · r default · ? help · q quit"}
      </Text>
    </>
  );
}
