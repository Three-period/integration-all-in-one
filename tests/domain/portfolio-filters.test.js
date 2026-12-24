import { describe, expect, it } from 'vitest';
import { matchesProjectStatus, matchesProjectPeriod, projectPeriodRange, PROJECT_STATUS_FILTERS } from '../../src/domain/portfolio-filters.js';

const today = new Date(2026, 11, 24, 15);
const p = {status: '进行中', start: '2026-12-01', end: '2026-12-25'};
describe('项目集状态和周期筛选', () => {
  it('显示六项状态，待开始与未完成按实际状态筛选', () => {
    expect(PROJECT_STATUS_FILTERS).toEqual(['全部', '待开始', '未完成', '进行中', '即将逾期', '已逾期']);
    expect(matchesProjectStatus({...p,status:'待立项'}, '待开始',today)).toBe(true);
    expect(matchesProjectStatus({...p,start:'2026-12-25'}, '待开始',today)).toBe(true);
    expect(matchesProjectStatus(p,'进行中',today)).toBe(true);
    expect(matchesProjectStatus({...p,status:'已发布'},'未完成',today)).toBe(true);
    expect(matchesProjectStatus({...p,status:'已结项'},'未完成',today)).toBe(false);
  });
  it('临期按一个工作日、截止当天不误报逾期、结项不报风险', () => {
    expect(matchesProjectStatus(p,'即将逾期',today)).toBe(true);
    expect(matchesProjectStatus({...p,end:'2026-12-24'},'即将逾期',today)).toBe(true);
    expect(matchesProjectStatus({...p,end:'2026-12-24'},'已逾期',today)).toBe(false);
    expect(matchesProjectStatus({...p,end:'2026-12-23'},'已逾期',today)).toBe(true);
    expect(matchesProjectStatus({...p,status:'已延期'},'已逾期',today)).toBe(true);
    expect(matchesProjectStatus({...p,status:'已结项',end:'2026-12-23'},'已逾期',today)).toBe(false);
  });
  it('本周周一至周日，本月自然月，筛选计划截止日期并支持跨年', () => {
    expect(projectPeriodRange('week',today)).toEqual(['2026-12-21','2026-12-27']);
    expect(projectPeriodRange('month',today)).toEqual(['2026-12-01','2026-12-31']);
    expect(projectPeriodRange('week',new Date(2027,0,1))).toEqual(['2026-12-28','2027-01-03']);
    expect(matchesProjectPeriod(p,'week',today)).toBe(true);
    expect(matchesProjectPeriod({...p,end:'2026-12-30'},'week',today)).toBe(false);
    expect(matchesProjectPeriod({...p,end:'2026-12-30'},'month',today)).toBe(true);
    expect(matchesProjectPeriod({...p,end:''},'month',today)).toBe(false);
    expect(matchesProjectPeriod(p,'',today)).toBe(true);
  });
});
