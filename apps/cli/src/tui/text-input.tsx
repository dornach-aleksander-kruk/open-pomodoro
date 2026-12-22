import { useInput, usePaste } from "ink";
import { useState } from "react";
import { Text } from "./text.js";

export interface TextValue {
  /** Whole characters, so an emoji is never cut in half. */
  chars: string[];
  cursor: number;
}

export const textValue = (text: string): TextValue => {
  const chars = [...text];
  return { chars, cursor: chars.length };
};

/** Inserts typed or pasted text at the cursor, on one line and without control characters. */
export function insertText({ chars, cursor }: TextValue, text: string): TextValue {
  const added = [...text.replace(/\s+/g, " ").replace(/\p{Cc}/gu, "")];
  return {
    chars: [...chars.slice(0, cursor), ...added, ...chars.slice(cursor)],
    cursor: cursor + added.length,
  };
}

/** State and key handling of a one-line text field. Enter, Escape and other keys are up to the caller. */
export function useTextInput(initial = "", onChange: () => void = () => {}) {
  const [value, setValue] = useState(() => textValue(initial));
  const edit = (change: (value: TextValue) => TextValue) => {
    setValue(change);
    onChange();
  };

  usePaste((text) => edit((v) => insertText(v, text)));
  useInput((input, key) => {
    if (key.leftArrow) setValue((v) => ({ ...v, cursor: Math.max(0, v.cursor - 1) }));
    else if (key.rightArrow)
      setValue((v) => ({ ...v, cursor: Math.min(v.chars.length, v.cursor + 1) }));
    else if (key.home) setValue((v) => ({ ...v, cursor: 0 }));
    else if (key.end) setValue((v) => ({ ...v, cursor: v.chars.length }));
    else if (key.backspace)
      edit(({ chars, cursor }) => ({
        chars: chars.filter((_, i) => i !== cursor - 1),
        cursor: Math.max(0, cursor - 1),
      }));
    else if (key.delete)
      edit(({ chars, cursor }) => ({ chars: chars.filter((_, i) => i !== cursor), cursor }));
    else if (key.ctrl && input === "u") edit(() => textValue(""));
    else if (input && !key.ctrl && !key.meta && !key.return && !key.escape && !key.tab)
      edit((v) => insertText(v, input));
  });

  return { value, text: value.chars.join(""), reset: (text: string) => setValue(textValue(text)) };
}

export function TextField({ value }: { value: TextValue }) {
  const { chars, cursor } = value;
  return (
    <Text>
      {chars.slice(0, cursor).join("")}
      <Text inverse>{chars[cursor] ?? " "}</Text>
      {chars.slice(cursor + 1).join("")}
    </Text>
  );
}
