import type { Hover, MarkedString, MarkupContent } from 'vscode-languageserver-protocol';
import type { LanguageRouter } from '../lsp/types.js';

export interface HoverParams {
  language: string;
  file: string;
  line: number;
  column: number;
}

export interface HoverResult {
  content: string;
  range?: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
}

/**
 * Convert LSP hover contents to a single markdown string.
 * Hover contents can be MarkupContent, MarkedString, or MarkedString[].
 */
export function formatHoverContents(
  contents: MarkupContent | MarkedString | MarkedString[],
): string {
  if (isMarkupContent(contents)) {
    return contents.value;
  }

  if (Array.isArray(contents)) {
    return contents.map(formatMarkedString).join('\n\n---\n\n');
  }

  return formatMarkedString(contents);
}

function isMarkupContent(
  value: MarkupContent | MarkedString | MarkedString[],
): value is MarkupContent {
  return (
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'kind' in value &&
    'value' in value
  );
}

function formatMarkedString(marked: MarkedString): string {
  if (typeof marked === 'string') {
    return marked;
  }
  return `\`\`\`${marked.language}\n${marked.value}\n\`\`\``;
}

/**
 * Execute a hover tool request.
 * Sends textDocument/hover to the appropriate language server and returns
 * markdown-formatted type info and documentation.
 */
export async function handleHover(
  params: HoverParams,
  router: LanguageRouter,
): Promise<HoverResult | null> {
  const client = await router.getClient(params.language);
  // Convert 1-indexed tool API positions to 0-indexed LSP positions
  const hover: Hover | null = await client.hover(
    params.file,
    params.line - 1,
    params.column - 1,
  );

  if (!hover) {
    return null;
  }

  const content = formatHoverContents(hover.contents);

  const result: HoverResult = { content };

  if (hover.range) {
    result.range = {
      start: {
        line: hover.range.start.line + 1,
        column: hover.range.start.character + 1,
      },
      end: {
        line: hover.range.end.line + 1,
        column: hover.range.end.character + 1,
      },
    };
  }

  return result;
}
