import { it, expect } from 'vitest';
import { timeline } from '../../src/domain/gantt.js';

const task = (start, end, stage = 'design') => ({ start, end, stage });
it('每月四周，月底全部落入第四格，首尾日都计入', () => {
  const rows = [
    task('2026-04-01', '2026-04-07'),
    task('2026-04-08', '2026-04-21'),
    task('2026-04-22', '2026-04-30'),
  ];
  const { stages, months } = timeline(rows);
  expect(months).toEqual([{ year: 2026, month: 4, days: 30 }]);
  expect(stages.get('design').map(({ left, width }) => [left, width])).toEqual([
    [0, 25],
    [25, 50],
    [75, 25],
  ]);
});
it('跨年、闰年、单日、阶段合并和未排期', () => {
  const rows = [
    task('2027-12-22T09:00', '2028-01-07T18:00'),
    task('2028-02-29', '2028-02-29', 'testing'),
    task('2028-02-30', '2028-03-01'),
  ];
  const { stages, months } = timeline(rows);
  expect(months.map((m) => m.month)).toEqual([12, 1, 2]);
  expect(stages.get('design')).toHaveLength(2);
  expect(stages.get('design')[0].left).toBe(25);
  expect(stages.get('design')[0].width).toBeCloseTo(100 / 6);
  expect(stages.get('design')[1].width).toBeUndefined();
  const day = stages.get('testing')[0];
  expect(day.width).toBeGreaterThan(0);
  expect(day.width + day.left).toBeCloseTo(100);
});
it('忽略失效任务和空排期', () => {
  const result = timeline([{ ...task('2026-01-01', '2026-02-02'), invalid: true }]);
  expect(result.months).toEqual([]);
  expect(result.stages.size).toBe(0);
  expect(timeline([task('2026-04-11', '2026-04-08')]).months).toEqual([]);
});
