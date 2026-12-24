import { describe, expect, it } from 'vitest';
import { matchesProjectStatus, matchesProjectPeriod, projectPeriodRange, PROJECT_STATUS_FILTERS } from '../../src/domain/portfolio-filters.js';

const today = new Date(2026, 11, 24, 15);
const p = {status: '进行中', progress: 60, start: '2026-12-01', end: '2026-12-25'};
describe('项目集状态和周期筛选', () => {
  it('六项状态互斥，完成项目不进入未完成或逾期', () => {
    expect(PROJECT_STATUS_FILTERS).toEqual(['全部', '待开始', '进行中', '即将逾期', '已完成', '已逾期']);
    for (const [row, label] of [
      [{...p,progress:0,end:'2027-01-10'},'待开始'],
      [{...p,end:'2027-01-10'},'进行中'],
      [p,'即将逾期'],
      [{...p, status:'已发布',end:'2026-12-23'},'已完成'],
      [{...p, progress:100,end:'2026-12-23'},'已完成'],
      [{...p,end:'2026-12-23'},'已逾期'],
    ]) expect(PROJECT_STATUS_FILTERS.filter(x=>x!=='全部' && matchesProjectStatus(row,x,today))).toEqual([label]);
  });
  it('项目临期采用七个自然日，截止当天未逾期', () => {
    expect(matchesProjectStatus({...p,end:'2026-12-31'},'即将逾期',today)).toBe(true);
    expect(matchesProjectStatus({...p,end:'2027-01-01'},'即将逾期',today)).toBe(false);
    expect(matchesProjectStatus({...p,end:'2026-12-24'},'已逾期',today)).toBe(false);
    expect(matchesProjectStatus({...p,status:'已延期'},'已逾期',today)).toBe(true);
  });
  it('本周、本月依据项目周期交集，支持跨年', () => {
    expect(projectPeriodRange('week',today)).toEqual(['2026-12-21','2026-12-27']);
    expect(projectPeriodRange('month',today)).toEqual(['2026-12-01','2026-12-31']);
    expect(projectPeriodRange('week',new Date(2027,0,1))).toEqual(['2026-12-28','2027-01-03']);
    expect(matchesProjectPeriod({...p,end:'2027-02-01'},'week',today)).toBe(true);
    expect(matchesProjectPeriod({...p,start:'2026-12-28',end:'2026-12-30'},'week',today)).toBe(false);
    expect(matchesProjectPeriod({...p,end:'2026-12-20'},'week',today)).toBe(false);
    expect(matchesProjectPeriod({...p,end:''},'month',today)).toBe(false);
    expect(matchesProjectPeriod(p,'',today)).toBe(true);
  });
});
