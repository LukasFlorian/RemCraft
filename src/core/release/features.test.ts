import { describe, expect, it } from 'vitest';
import { betaFeatures, isFeatureEnabled, parseChannel } from './features';

describe('feature flags', () => {
  it('shows beta features only in the beta channel', () => {
    expect(isFeatureEnabled('taskcraft', 'beta')).toBe(true);
    expect(isFeatureEnabled('taskcraft', 'stable')).toBe(false);
    expect(betaFeatures().map((f) => f.name)).toContain('taskcraft');
  });

  it('shows stable features in both channels', () => {
    expect(isFeatureEnabled('habits', 'stable')).toBe(true);
    expect(isFeatureEnabled('focus', 'stable')).toBe(true);
    expect(isFeatureEnabled('fileDrop', 'stable')).toBe(true);
    expect(betaFeatures().map((f) => f.name)).toEqual(['taskcraft', 'remLabels', 'splitLayout']);
  });

  it('parses the channel', () => {
    expect(parseChannel('beta')).toBe('beta');
    expect(parseChannel(undefined)).toBe('stable');
    expect(parseChannel('prod')).toBe('stable');
  });
});
