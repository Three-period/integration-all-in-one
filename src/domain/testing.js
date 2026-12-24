/** 测试阶段规则：测试项是否启用与测试报告是否就绪。 */

/** 单板、长运测试可按项目配置关闭；其余测试项始终启用。 */
export function isTestKindEnabled(project, kind) {
  if (['single', 'long', 'system'].includes(kind) && project.flowCuts?.['test:' + kind])
    return false;
  if (kind === 'single') return project.needsSingleTest !== '否';
  if (kind === 'long') return project.needsLongTest !== '否';
  return true;
}

/** 已提交的报告状态。 */
const SUBMITTED_REPORT_STATUSES = ['待评审', '审核通过', '已提交'];

/**
 * 某类测试报告是否就绪：未启用视为跳过；
 * 否则需要一份绑定当前提测 Commit、已提交且填写了结论的报告。
 */
export function reportReadiness(enabled, rows, commit) {
  if (!enabled) return { ready: true, skipped: true };
  const matching = rows.find(
    (r) =>
      SUBMITTED_REPORT_STATUSES.includes(r.status) &&
      r.commit === commit &&
      !!String(r.conclusion || '').trim(),
  );
  return { ready: !!matching, row: matching || null };
}

/** 测试审核的直接前驱与送审来源共用这一顺序。 */
export const FRONT_TEST_KINDS = ['smoke', 'single', 'long'];
export const TEST_KIND_NAMES = {
  smoke: '冒烟测试',
  single: '单板测试',
  long: '长运测试',
  system: '整机测试',
};

export function finalFrontTestKind(isEnabled) {
  return [...FRONT_TEST_KINDS].reverse().find(isEnabled) || 'smoke';
}

/** 从本次送审的实际报告中记录直接前驱（旧记录也可据 reportIds 回溯）。 */
export function testReviewSource(items, stage) {
  const order = stage === 'systemTesting' ? ['system'] : FRONT_TEST_KINDS;
  for (const kind of [...order].reverse()) {
    const item = items.find((entry) => entry.kind === kind && !entry.skipped && entry.row?.id);
    if (item) return { kind, reportId: item.row.id };
  }
  return null;
}

/** 通过仍批准本轮全部报告；驳回只修订原送审来源。 */
export function testDecisionReportIds(deliverable, approved, source = deliverable.source) {
  const ids = deliverable.reportIds || [];
  if (approved) return ids;
  return source && ids.includes(source.reportId) ? [source.reportId] : [];
}
