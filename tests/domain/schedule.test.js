import { describe, it, expect } from 'vitest';
import { validate, advance, timing, workdays } from '../../src/domain/schedule.js';
import { isCut, REQUIRED_NODES } from '../../src/domain/flow-cuts.js';
import { isTestKindEnabled } from '../../src/domain/testing.js';
import { designDocTypes } from '../../src/domain/stages.js';
import { MANUAL_CHECKS, reviewApprovalState } from '../../src/domain/review-gates.js';
import { nextVersion } from '../../src/domain/release-gate.js';
const make = () => [
  {
    key: 'a',
    owner: 'pm',
    title: '需求',
    deps: [],
    start: '2026-01-05T09:00',
    end: '2026-01-05T18:00',
  },
  {
    key: 'b',
    owner: 'dev',
    title: '开发',
    deps: ['a'],
    start: '2026-01-06T09:00',
    end: '2026-01-07T18:00',
  },
];
describe('T02 流程路径', () => {
  it.each([
    ['I', '软件规格书 软件架构设计 概要设计 详细设计'],
    ['II', '软件规格书 概要设计 详细设计'],
    ['III', '软件规格书 详细设计'],
    ['IV', '软件规格书'],
  ])('%s 类', (type, order) => {
    expect(designDocTypes(type)).toEqual(order.split(' '));
    for (const single of [true, false])
      for (const long of [true, false]) {
        const p = { needsSingleTest: single ? '是' : '否', needsLongTest: long ? '是' : '否' };
        expect(['smoke', 'single', 'long'].map((key) => isTestKindEnabled(p, key))).toEqual([
          true,
          single,
          long,
        ]);
      }
  });
  it('ignores old cuts without input or with mandatory approval', () => {
    expect(REQUIRED_NODES).toEqual(['requirements', 'coding', 'versionHandoff', 'testing']);
    for (const key of [
      ...REQUIRED_NODES,
      'requirements-delivery',
    ])
      expect(isCut({ [key]: true }, key)).toBe(false);
    // Configured optional design delivery and test-plan cuts remain valid.
    expect(isCut({'design-delivery:概要设计':true},'design-delivery:概要设计')).toBe(true);
    expect(isCut({testPlan:true},'testPlan')).toBe(true);
  });
});
describe('T03 排期', () => {
  it('提前完成立即派发，重放不改激活时间', () => {
    const rows = make(),
      early = new Date('2026-01-02T12:00');
    advance(rows, { a: 'v1', b: '' }, early);
    advance(rows, { a: 'v1', b: '' }, new Date('2026-01-05T12:00'));
    expect(rows[1]).toMatchObject({
      active: true,
      activated: early.toISOString(),
      reschedule: false,
    });
  });
  it('超期移交保护下游', () => {
    const rows = make(),
      now = new Date('2026-01-09T12:00');
    advance(rows, { a: '', b: '' }, now);
    expect(timing(rows[1], now)).toBe('等待前置');
    advance(rows, { a: 'v1', b: '' }, now);
    expect(timing(rows[1], now)).toBe('待重新排期');
    expect(rows[1].active).toBe(true);
  });
  it('周末、临期、过期与完成', () => {
    const now = new Date('2026-01-02T12:00'),
      [a] = make();
    expect(workdays(now, a.end)).toBe(1);
    expect(timing(a, now)).toBe('即将开始');
    a.active = true;
    expect(timing(a, now)).toBe('即将逾期');
    expect(timing(a, new Date('2026-01-06T12:00'))).toBe('逾期 1 个工作日');
    a.done = true;
    expect(timing(a)).toBe('已完成');
  });
  it('无主责、依赖成环、无效日期或前置缺失均拦截', () => {
    const rows = make(),
      check = () => validate(rows, () => true);
    expect(check()).toBe('');
    rows[0].deps = ['b'];
    expect(check()).toContain('依赖成环');
    rows[0].deps = ['z'];
    expect(check()).toContain('前置缺失');
    rows[0].end = '';
    expect(check()).toContain('起止日期');
    rows[0].owner = '';
    expect(check()).toContain('主责');
  });
});
it('T06 旧提交的检视过程不得批准新提交', () => {
  const dev = {
    commit: 'new',
    issues: [],
    runs: [{ commit: 'new', result: '完成', checks: [{ result: '通过' }] }],
  };
  const process = {
    currentCommit: 'old',
    firstFormalTaskId: '1',
    manualChecks: Object.fromEntries(MANUAL_CHECKS.map((k) => [k, { completed: true }])),
  };
  expect(reviewApprovalState(dev, { process }, 'reviewer').passed).toBe(false);
  process.currentCommit = 'new';
  expect(reviewApprovalState(dev, { process }, 'reviewer').passed).toBe(true);
});
it('T08 退回升主版本且避开已冻结版本', () => {
  expect(nextVersion('V1.0.0', {})).toBe('V2.0.0');
  expect(nextVersion('V1.0.0', { frozenMaterials: [{ version: 'V2.0.0' }] })).toBe('V3.0.0');
});

it('定位未生效的依赖、重复项和缺少交付说明的临时任务', () => {
  const rows = make();
  const invalid = [];
  const check = () =>
    validate(
      rows,
      () => true,
      (key) => invalid.push(key),
    );
  rows[0].invalid = true;
  expect(check()).toContain('前置缺失');
  rows[0].invalid = false;
  rows.push({ ...rows[0] });
  expect(check()).toContain('重复');
  rows.pop();
  rows[1].custom = true;
  expect(check()).toContain('交付要求');
  expect(invalid).toEqual(['b', 'a', 'b']);
});
