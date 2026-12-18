import { findTagByName, type Tag } from "@open-pomodoro/core";
import { Box, Text, useInput } from "ink";
import { useState } from "react";
import type { TimerModel } from "./model.js";
import { TextField, useTextInput } from "./text-input.js";

export type TagRow =
  { type: "none" } | { type: "tag"; tag: Tag } | { type: "create"; name: string };

/** The rows to choose from: matching tags, then an offer to create what was typed. */
export function tagRows(all: readonly Tag[], query: string, showArchived: boolean): TagRow[] {
  const wanted = query.trim().replace(/\s+/g, " ");
  const exact = findTagByName(all, wanted);
  const rows: TagRow[] = all
    .filter(
      (tag) =>
        // An archived tag typed in full is offered, since its name is taken.
        tag === exact ||
        ((showArchived || !tag.archived) &&
          tag.name.toLocaleLowerCase().includes(wanted.toLocaleLowerCase())),
    )
    .map((tag) => ({ type: "tag", tag }));
  if (wanted === "") return [{ type: "none" }, ...rows];
  return exact ? rows : [...rows, { type: "create", name: wanted }];
}

/** The part of a long list to show, keeping the selected row in view. */
export function visibleRange(selected: number, total: number, size: number): [number, number] {
  const start = Math.max(0, Math.min(selected - Math.floor(size / 2), total - size));
  return [start, Math.min(total, start + size)];
}

const VISIBLE_ROWS = 6;

function rowLabel(row: TagRow): string {
  if (row.type === "none") return "No tag";
  if (row.type === "create") return `Create "${row.name}"`;
  return row.tag.archived ? `${row.tag.name} (archived)` : row.tag.name;
}

export interface TagPickerProps {
  model: TimerModel;
  currentId: string | null;
  /** The session to tag; null tags only the next one. */
  sessionId: string | null;
  onClose: () => void;
}

export function TagPicker({ model, currentId, sessionId, onClose }: TagPickerProps) {
  const [showArchived, setShowArchived] = useState(false);
  const [renaming, setRenaming] = useState<Tag | null>(null);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      tagRows(model.tags(true), "", false).findIndex(
        (row) => row.type === "tag" && row.tag.id === currentId,
      ),
    ),
  );
  const { value, text, reset } = useTextInput("", () => setIndex(0));

  const rows = tagRows(model.tags(true), renaming ? "" : text, showArchived);
  const selected = Math.min(index, rows.length - 1);
  const row = rows[selected];

  useInput((input, key) => {
    if (renaming) {
      if (key.return) model.renameTag(renaming, text);
      if (key.return || key.escape) {
        setRenaming(null);
        reset("");
        setIndex(0);
      }
      return;
    }
    if (key.escape) onClose();
    else if (key.upArrow) setIndex(Math.max(0, selected - 1));
    else if (key.downArrow) setIndex(Math.min(rows.length - 1, selected + 1));
    else if (key.tab) setShowArchived(!showArchived);
    else if (key.return && row) {
      if (row.type === "create") model.createTag(row.name, sessionId);
      else model.pickTag(row.type === "tag" ? row.tag : null, sessionId);
      onClose();
    } else if (key.ctrl && row?.type === "tag") {
      if (input === "r") {
        setRenaming(row.tag);
        reset(row.tag.name);
      } else if (input === "x") model.toggleArchived(row.tag);
    }
  });

  if (renaming) {
    return (
      <Box flexDirection="column">
        <Text bold>Rename {renaming.name}</Text>
        <TextField value={value} />
        <Text dimColor>enter save · esc cancel</Text>
      </Box>
    );
  }

  const [from, to] = visibleRange(selected, rows.length, VISIBLE_ROWS);
  return (
    <Box flexDirection="column">
      <Text bold>
        {sessionId === null ? "Tag for the next focus session" : "Tag for this session"}
      </Text>
      <Text>
        <Text dimColor>Find or create: </Text>
        <TextField value={value} />
      </Text>
      {rows.slice(from, to).map((item, i) => (
        <Text
          key={item.type === "tag" ? item.tag.id : item.type}
          wrap="truncate"
          {...(from + i === selected ? { color: "cyan" } : {})}
        >
          {from + i === selected ? "› " : "  "}
          {rowLabel(item)}
        </Text>
      ))}
      <Text dimColor>
        ↑↓ choose · enter pick · ctrl+r rename · ctrl+x archive/restore · tab{" "}
        {showArchived ? "hide" : "show"} archived · esc cancel
      </Text>
    </Box>
  );
}
