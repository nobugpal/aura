import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('project hygiene', () => {
  it('does not reference a missing root stylesheet in index.html', () => {
    const indexHtml = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');

    expect(indexHtml).not.toContain('href="/index.css"');
  });
});
