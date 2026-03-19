import { describe, it, expect } from 'vitest';
import { fileToUri, uriToFile } from '../uri.js';

describe('fileToUri', () => {
  it('prepends file:// to an absolute path', () => {
    expect(fileToUri('/Users/dev/project/foo.ts')).toBe('file:///Users/dev/project/foo.ts');
  });

  it('handles root path', () => {
    expect(fileToUri('/')).toBe('file:///');
  });
});

describe('uriToFile', () => {
  it('strips file:// prefix', () => {
    expect(uriToFile('file:///Users/dev/project/foo.ts')).toBe('/Users/dev/project/foo.ts');
  });

  it('returns path as-is if no file:// prefix', () => {
    expect(uriToFile('/some/path.ts')).toBe('/some/path.ts');
  });

  it('handles file:// with just root', () => {
    expect(uriToFile('file:///')).toBe('/');
  });
});
