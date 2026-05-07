/**
 * Structured JSON logger for Lambda handlers.
 *
 * CloudWatch Logs Insights can query JSON fields directly, e.g.:
 *   fields @timestamp, level, handler, message
 *   | filter level = "ERROR"
 *   | sort @timestamp desc
 */

type LogLevel = "INFO" | "WARN" | "ERROR";

interface LogEntry {
  level: LogLevel;
  handler: string;
  message: string;
  [key: string]: unknown;
}

function emit(entry: LogEntry): void {
  const output = JSON.stringify({
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (entry.level === "ERROR") {
    process.stderr.write(output + "\n");
  } else {
    process.stdout.write(output + "\n");
  }
}

export function createLogger(handler: string) {
  return {
    info: (message: string, extra?: Record<string, unknown>) =>
      emit({ level: "INFO", handler, message, ...extra }),
    warn: (message: string, extra?: Record<string, unknown>) =>
      emit({ level: "WARN", handler, message, ...extra }),
    error: (message: string, err?: unknown, extra?: Record<string, unknown>) =>
      emit({
        level: "ERROR",
        handler,
        message,
        error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : String(err),
        ...extra,
      }),
  };
}
