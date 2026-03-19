/**
 * URI ↔ file path conversion utilities.
 * Shared across tool handlers and LSP client code.
 */

/** Convert an absolute file path to a file:// URI. */
export function fileToUri(filePath: string): string {
  return `file://${filePath}`;
}

/** Convert a file:// URI back to an absolute file path. */
export function uriToFile(uri: string): string {
  if (uri.startsWith('file://')) {
    return uri.slice(7);
  }
  return uri;
}
