import type { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-protocol';
import type { LanguageRouter } from '../lsp/types.js';

export type SeverityFilter = 'error' | 'warning' | 'info' | 'hint';

export interface DiagnosticsParams {
  language: string;
  file?: string;
  severity?: SeverityFilter;
}

export interface DiagnosticEntry {
  file: string;
  severity: string;
  message: string;
  range: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
  source?: string;
  code?: string | number;
}

export interface DiagnosticsResult {
  entries: DiagnosticEntry[];
  fileCount: number;
  totalCount: number;
}

/** Map LSP DiagnosticSeverity (1-4) to human-readable names. */
const SEVERITY_NAMES: Record<number, string> = {
  1: 'error',
  2: 'warning',
  3: 'info',
  4: 'hint',
};

/** Map severity filter strings to LSP DiagnosticSeverity numeric thresholds. */
const SEVERITY_THRESHOLD: Record<SeverityFilter, number> = {
  error: 1,
  warning: 2,
  info: 3,
  hint: 4,
};

export function severityName(severity: DiagnosticSeverity | undefined): string {
  if (severity === undefined) {
    return 'unknown';
  }
  return SEVERITY_NAMES[severity] ?? 'unknown';
}

/**
 * Check if a diagnostic passes the severity filter.
 * LSP severity is 1=Error, 2=Warning, 3=Info, 4=Hint (lower = more severe).
 * A filter of "warning" means we include error (1) and warning (2).
 */
export function passesSeverityFilter(
  diagnostic: Diagnostic,
  filter?: SeverityFilter,
): boolean {
  if (!filter) {
    return true;
  }
  const threshold = SEVERITY_THRESHOLD[filter];
  const severity = diagnostic.severity ?? 4; // default to hint if unset
  return severity <= threshold;
}

/**
 * Format a single LSP Diagnostic into a DiagnosticEntry.
 * Converts 0-indexed LSP positions to 1-indexed tool API positions.
 */
export function formatDiagnostic(
  file: string,
  diagnostic: Diagnostic,
): DiagnosticEntry {
  const entry: DiagnosticEntry = {
    file,
    severity: severityName(diagnostic.severity),
    message: diagnostic.message,
    range: {
      start: {
        line: diagnostic.range.start.line + 1,
        column: diagnostic.range.start.character + 1,
      },
      end: {
        line: diagnostic.range.end.line + 1,
        column: diagnostic.range.end.character + 1,
      },
    },
  };

  if (diagnostic.source) {
    entry.source = diagnostic.source;
  }

  if (diagnostic.code !== undefined) {
    entry.code = diagnostic.code;
  }

  return entry;
}

/**
 * Execute a diagnostics tool request.
 * Queries the diagnostics store for current diagnostics, optionally filtered
 * by file and severity level.
 */
export async function handleDiagnostics(
  params: DiagnosticsParams,
  router: LanguageRouter,
): Promise<DiagnosticsResult> {
  const client = await router.getClient(params.language);
  const diagnosticsMap = await client.diagnostics(params.file);

  const entries: DiagnosticEntry[] = [];

  for (const [file, diagnostics] of diagnosticsMap) {
    for (const diag of diagnostics) {
      if (passesSeverityFilter(diag, params.severity)) {
        entries.push(formatDiagnostic(file, diag));
      }
    }
  }

  return {
    entries,
    fileCount: new Set(entries.map((e) => e.file)).size,
    totalCount: entries.length,
  };
}
