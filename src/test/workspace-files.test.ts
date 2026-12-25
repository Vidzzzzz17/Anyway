import { describe, expect, it } from 'vitest';
import { sampleFiles, themeProposal } from '@/lib/workspace-files';

describe('Theme proposals', () => {
  it('preserves the original and creates a system-theme proposal', () => {
    const css = sampleFiles.find(f => f.name === 'styles.css');
    expect(css).toBeDefined();
    if (!css) return;
    const after = themeProposal(css.content, true);
    expect(after).toContain('prefers-color-scheme: dark');
    expect(after).toContain('background: var(--bg)');
    expect(css.content).toBe(css.saved);
  });
  it('uses the existing alt class for light-by-default mode', () => {
    const after = themeProposal('body { background: #fff; }', false);
    expect(after).toContain('body.alt');
    expect(after).not.toContain('prefers-color-scheme');
  });
});