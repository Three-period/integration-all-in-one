import { describe, expect, it } from 'vitest';
import { isTestKindEnabled, reportReadiness } from '../../src/domain/testing.js';

describe('isTestKindEnabled', () => {
  it('lets projects turn off single-board and long-run tests', () => {
    expect(isTestKindEnabled({ needsSingleTest: '否' }, 'single')).toBe(false);
    expect(isTestKindEnabled({ needsLongTest: '否' }, 'long')).toBe(false);
    expect(isTestKindEnabled({}, 'single')).toBe(true);
    expect(isTestKindEnabled({ needsSingleTest: '否' }, 'system')).toBe(true);
  });
});

describe('reportReadiness', () => {
  it('skips disabled test kinds', () => {
    expect(reportReadiness(false, [], 'c1')).toEqual({ ready: true, skipped: true });
  });

  it('needs a submitted report with a conclusion for the handoff commit', () => {
    const row = { status: '待评审', commit: 'c1', conclusion: '通过' };
    expect(reportReadiness(true, [row], 'c1')).toEqual({ ready: true, row });
    expect(reportReadiness(true, [{ ...row, status: '草稿' }], 'c1').ready).toBe(false);
    expect(reportReadiness(true, [{ ...row, conclusion: '  ' }], 'c1').ready).toBe(false);
    expect(reportReadiness(true, [{ ...row, commit: 'c0' }], 'c1')).toEqual({
      ready: false,
      row: null,
    });
  });
});

import { finalFrontTestKind, testReviewSource, testDecisionReportIds } from '../../src/domain/testing.js';
describe('测试审核来源与退回路径', () => {
  const rows = ['smoke', 'single', 'long', 'system'].map(kind => ({kind, row:{id:kind+'-1'}}));
  for (const [single,long,expected] of [
    [false,false,'smoke'],[true,false,'single'],[false,true,'long'],[true,true,'long'],
  ]) {
    it(`单板=${single} 长运=${long} 时仅退回 ${expected}`, () => {
      const enabled = kind => kind === 'smoke' || (kind === 'single' && single) || (kind === 'long' && long);
      const items = rows.map(item => ({...item, skipped:!enabled(item.kind)}));
      const source = testReviewSource(items,'testing');
      const reportIds = items.filter(i=>!i.skipped).map(i=>i.row.id);
      expect(finalFrontTestKind(enabled)).toBe(expected);
      expect(source).toEqual({kind:expected,reportId:expected+'-1'});
      expect(testDecisionReportIds({reportIds,source},false)).toEqual([expected+'-1']);
      expect(testDecisionReportIds({reportIds,source},true)).toEqual(reportIds);
    });
  }
  it('历史审核可用原送审ID定位，找不到时不能批量退回；整机独立',()=>{
    expect(testReviewSource(rows.filter(i=>i.kind!=='long'),'testing')).toEqual({kind:'single',reportId:'single-1'});
    expect(testReviewSource(rows,'systemTesting')).toEqual({kind:'system',reportId:'system-1'});
    expect(testDecisionReportIds({reportIds:['smoke-1']},false)).toEqual([]);
    expect(testDecisionReportIds({reportIds:['smoke-1'],source:{kind:'single',reportId:'single-1'}},false)).toEqual([]);
  });
});
