import { Text as InkText, type TextProps } from "ink";

/** Whether the user asked for no colors: https://no-color.org. An empty value doesn't count. */
export const noColor = (env: NodeJS.ProcessEnv = process.env): boolean => Boolean(env.NO_COLOR);

/**
 * Ink's Text, but without colors when NO_COLOR is set, which Ink ignores. Bold,
 * dim and inverse stay: they aren't colors, and inverse shows the text cursor.
 */
export function Text({ color, backgroundColor, ...rest }: TextProps) {
  if (noColor()) return <InkText {...rest} />;
  return (
    <InkText
      {...rest}
      {...(color === undefined ? {} : { color })}
      {...(backgroundColor === undefined ? {} : { backgroundColor })}
    />
  );
}
