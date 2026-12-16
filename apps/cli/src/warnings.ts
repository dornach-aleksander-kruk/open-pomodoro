/**
 * node:sqlite still prints "ExperimentalWarning: SQLite is an experimental
 * feature" on every run. Hide that one warning from users; others still show.
 */
export function hideSqliteWarning(target: NodeJS.Process = process): void {
  const emitWarning = target.emitWarning.bind(target);
  target.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const first = rest[0];
    const type = typeof first === "string" ? first : (first as { type?: string } | undefined)?.type;
    const text = typeof warning === "string" ? warning : warning.message;
    if (type === "ExperimentalWarning" && text.includes("SQLite")) return;
    (emitWarning as (...args: unknown[]) => void)(warning, ...rest);
  }) as typeof target.emitWarning;
}
