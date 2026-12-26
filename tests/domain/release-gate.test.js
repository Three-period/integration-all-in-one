import { describe, expect, it } from 'vitest';
import {
  computeReleaseGate,
  releaseHistory,
  releaseStatus,
} from '../../src/domain/release-gate.js';

const published = { status: '已发布', version: 'V2.6', commit: 'c1' };
const anchor = (over = {}) => ({
  handoffVersion: 'V2.6',
  testReview: { status: '审核通过', commit: 'c1' },
  ...over,
});

describe('computeReleaseGate', () => {
  it('opening release requires successful testing for exactly the handoff Commit', () => {
    expect(computeReleaseGate(anchor(), 'c1')).toMatchObject({
      preTestPass: true,
      testPass: false,
      published: null,
    });
    const systemTestReview = { status: '审核通过', commit: 'c1' };
    expect(computeReleaseGate(anchor({ systemTestReview }), 'c1').testPass).toBe(true);
    expect(
      computeReleaseGate(anchor({ systemTestReview: { ...systemTestReview, commit: 'c2' } }), 'c1')
        .testPass,
    ).toBe(false);
    expect(computeReleaseGate(anchor({ systemTestReview, testReview: null }), 'c1').testPass).toBe(
      false,
    );
    expect(computeReleaseGate(anchor(), 'c2').testPass).toBe(false);
    expect(computeReleaseGate(anchor(), '').testPass).toBe(false);
  });

  it('keeps emergency dispatch and ECN separate from formal publication', () => {
    const record = { commit: 'c1', dispatch: { id: 'TMP-1' } };
    expect(releaseStatus(record)).toBe('待补 ECN');
    record.ecn = { submittedAt: '2026-11-30' };
    expect(releaseStatus(record)).toBe('待归档');
    expect(computeReleaseGate(anchor({ releases: [record] }), 'c1').published).toBeNull();
    record.published = published;
    expect(releaseStatus(record)).toBe('已补齐 · 正式发布');
    expect(computeReleaseGate(anchor({ releases: [record] }), 'c1').published).toEqual(published);
  });

  it('keeps closure independent of retrospectives for the published Commit', () => {
    const closure = { commit: 'c1', application: { submittedAt: '2026-11-30' }, retro: {} };
    const stored = anchor({ published, closures: [closure] });
    expect(computeReleaseGate(stored, 'c1').closingComplete).toBe(true);
    closure.retro.submittedAt = '2026-11-30';
    expect(computeReleaseGate(stored, 'c1').closingComplete).toBe(true);
    expect(computeReleaseGate(stored, 'c2').closingComplete).toBe(false);
  });

  it('retains older published records without creating missing archive facts', () => {
    const records = releaseHistory(anchor({ published }));
    expect(records).toEqual([{ ...published, published, legacy: true }]);
    expect(releaseHistory(anchor({ published, releases: records }))).toEqual(records);
  });
});
