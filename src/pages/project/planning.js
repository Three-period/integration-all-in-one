/**
 * 流程视图：桌面 / 平板显示流程图（见 flow-diagram.js），手机显示按环节排列的节点列表。
 *
 * 节点状态（已完成 / 进行中 / 未开始 / 不涉及）由 domain/stages.js 的 flowNodeState 计算；
 * 当前阶段内再按交付物细化：已提交的交付物、已通过的审核显示为已完成。
 * 点击节点进入对应阶段页面。
 */
import { App } from '../../core/app.js';
import { esc } from '../../core/dom.js';
import { setView } from '../../core/navigation.js';
import { FINAL_DESIGN_STATUSES, currentDesignRecord } from '../../domain/design.js';
import { flowNodeState, stageState } from '../../domain/stages.js';
import { isTestKindEnabled, finalFrontTestKind } from '../../domain/testing.js';
import { approvalRequests, getDevReview } from '../../store/lifecycle.js';
import { flowDiagramNodes, renderFlowDiagram } from './flow-diagram.js';
import { isStageDone, projectDesignType } from '../../features/lifecycle-flow.js';
import { getHandoffCommit, getReleaseGate } from '../../features/version-anchor.js';
import { testPlanState } from '../../features/design-test-plan.js';
import { stageApprovalStatus } from '../../features/stage-approval.js';
import {
  flowCutControl,
  isFlowCut,
  mobileFlowCutButton,
  toggleFlowCut,
} from '../../features/flow-customization.js';
import { project, state } from '../../store/state.js';

const SUBMITTED = ['待评审', '评审中', '执行变更', ...FINAL_DESIGN_STATUSES];

const TEST_PLAN_NODE = {
  key: 'testPlan',
  cutKey: 'testPlan',
  label: '编写测试总体方案',
  stage: 'design',
  target: 'test-plan',
  kind: 'content',
  stateOf: testPlanState,
};

const VERSION_HANDOFF_NODE = {
  key: 'versionHandoff',
  label: '版本提测',
  stage: 'development',
  target: 'version-handoff',
  kind: 'approval',
  stateOf() {
    return getHandoffCommit() ? 'done' : 'pending';
  },
};

function designStatus(docType) {
  App.designInit();
  const rows = (state.designRecords || []).filter((r) => r.docType === docType);
  return {
    submitted: rows.some((r) => SUBMITTED.includes(r.status)),
    approved: rows.some((r) => FINAL_DESIGN_STATUSES.includes(r.status)),
  };
}

function testReportState(kind) {
  const gate = getReleaseGate();
  if (!isTestKindEnabled(project(), kind)) return 'skipped';
  if (!gate.commit || (kind === 'system' && !gate.preTestPass)) return 'pending';
  if (gate.testPass || (kind !== 'system' && gate.preTestPass)) return 'done';
  const items = App.testReportRequirements().items;
  const report = items.find((item) => item.kind === kind);
  if (report?.ready && (kind !== 'system' || report.row?.result === '通过')) return 'done';
  return items.slice(0, items.indexOf(report)).every((item) => item.ready) ? 'current' : 'pending';
}

function frontReviewTarget() {
  const gate = getReleaseGate();
  const source = gate.testReview?.commit === gate.commit ? gate.testReview.source : null;
  return source?.kind || finalFrontTestKind(kind => isTestKindEnabled(project(), kind));
}

function testReviewState(stage) {
  const gate = getReleaseGate();
  if (stage === 'systemTesting' ? gate.testPass : gate.preTestPass) return 'done';
  return stageApprovalStatus(stage) === '待审核' ? 'current' : 'pending';
}

/** 一份设计文档对应「编写」与「审核」两个节点。 */
function designNodes(label, reviewLabel, docType, designTypes) {
  return [
    {
      label,
      stage: 'design',
      kind: 'content',
      designTypes,
      docType,
      done: () => designStatus(docType).submitted,
    },
    {
      label: reviewLabel,
      stage: 'design',
      kind: 'approval',
      designTypes,
      docType,
      done: () => designStatus(docType).approved,
    },
  ];
}

const FLOW_ROWS = [
  {
    title: '立项与需求',
    back: '立项审核不通过则取消立项；需求审核不通过返回修改。',
    nodes: [
      {
        label: '项目立项',
        stage: 'planning',
        kind: 'content',
        target: 'basic',
        done: () => !!stageApprovalStatus('planning'),
      },
      { label: '立项审核', stage: 'planning', kind: 'approval' },
      {
        label: '需求整理',
        stage: 'requirements',
        kind: 'content',
        done: () => (state.reqRecords || []).some((r) => ['待评审', '已完成'].includes(r.status)),
      },
      { label: '需求审核', stage: 'requirements', kind: 'approval' },
    ],
  },
  {
    title: '分类设计',
    note: () => projectDesignType() + ' 类项目',
    parallel: TEST_PLAN_NODE,
    back: '设计审核不通过返回修改；IV 类项目只评审软件规格书。',
    nodes: [
      ...designNodes('软件规格书', '规格书审核', '软件规格书'),
      ...designNodes('架构设计', '架构审核', '软件架构设计', ['I']),
      ...designNodes('概要设计', '概要审核', '概要设计', ['I', 'II']),
      ...designNodes('详细设计', '详细审核', '详细设计', ['I', 'II', 'III']),
    ],
  },
  {
    title: '开发与测试',
    back: '审核退回后修改对应报告；退回开发整改后重新提测。',
    nodes: [
      {
        label: '编码与自测',
        stage: 'development',
        kind: 'content',
        done: () => !!getDevReview().formalRequest,
      },
      VERSION_HANDOFF_NODE,
      {
        label: '冒烟测试',
        stage: 'testing',
        target: 'smoke-report',
        kind: 'content',
        stateOf: () => testReportState('smoke'),
      },
      {
        label: '单板测试',
        stage: 'testing',
        target: 'single-report',
        kind: 'content',
        testKind: 'single',
        stateOf: () => testReportState('single'),
      },
      {
        label: '长运测试',
        stage: 'testing',
        target: 'long-report',
        kind: 'content',
        testKind: 'long',
        stateOf: () => testReportState('long'),
      },
      {
        label: '测试审核',
        cutKey: 'testing',
        stage: 'testing',
        target: 'front-review',
        kind: 'approval',
        stateOf: () => testReviewState('testing'),
      },
      {
        label: '整机测试',
        testKind: 'system',
        stage: 'testing',
        target: 'system-report',
        kind: 'content',
        stateOf: () => testReportState('system'),
      },
      {
        label: '整机测试审核',
        cutKey: 'systemTesting',
        stage: 'testing',
        target: 'system-report',
        kind: 'approval',
        stateOf: () => testReviewState('systemTesting'),
      },
    ],
  },
  {
    title: '发布与结项',
    back: '需要临时下发时，经紧急发布通道下发后补办 ECN。',
    nodes: [
      { label: '待发布', stage: 'release', kind: 'content', done: () => getReleaseGate().testPass },
      {
        label: 'ECN',
        stage: 'release',
        kind: 'content',
        done: () => !!getReleaseGate().record?.ecn?.submittedAt,
      },
      {
        label: '文档归档',
        stage: 'release',
        kind: 'content',
        done: () => !!getReleaseGate().record?.archive,
      },
      { label: '正式发布', stage: 'release', kind: 'content' },
      { label: '结项与复盘', stage: 'closing', kind: 'content', cutKey: 'closing' },
      { label: '紧急临时下发', stage: 'release', kind: 'content', cutKey: 'emergency' },
      { label: '完成', stage: 'closing', kind: 'end' },
    ],
  },
];

const STATE_LABELS = {
  done: '已完成',
  current: '进行中',
  pending: '未开始',
  skipped: '不涉及',
  cut: '已裁剪',
};

function nodeState(node, ctx) {
  if (node.designTypes && !node.designTypes.includes(ctx.designType || 'II')) return 'skipped';
  if (isFlowCut(node)) return 'cut';
  if (node.stateOf) return node.stateOf();
  const value = flowNodeState(node, ctx);
  if (value === 'current' && node.done && node.done()) return 'done';
  return value;
}

function renderNode(node, value, index, prevDone) {
  const mark =
    value === 'done'
      ? '✓'
      : ['skipped', 'cut'].includes(value)
        ? '–'
        : node.kind === 'approval'
          ? '审'
          : String(index + 1);
  const target = node.target === 'front-review' ? frontReviewTarget() + '-report' : node.target || node.stage;
  return (
    '<li class="lc-node is-' +
    value +
    (value === 'cut' ? ' is-skipped' : '') +
    ' kind-' +
    node.kind +
    (prevDone ? ' link-done' : '') +
    '">' +
    (node.designTypes && !node.designTypes.includes(projectDesignType())
      ? ''
      : mobileFlowCutButton(node)) +
    '<button type="button" data-flow-view-action="node" data-flow-stage="' +
    target +
    '" aria-label="' +
    esc(node.label + ' · ' + STATE_LABELS[value]) +
    '"><span class="lc-node-dot" aria-hidden="true">' +
    mark +
    '</span><span class="lc-node-label">' +
    esc(node.label) +
    '</span><small>' +
    STATE_LABELS[value] +
    '</small></button></li>'
  );
}

/** 某份设计文档是否有待审核的提交。 */
function designUnderReview(docType) {
  return approvalRequests.some(
    (r) =>
      r.projectId === state.projectId &&
      r.stage === 'design' &&
      r.status === '待审核' &&
      r.deliverable.docType === docType,
  );
}

/** 流程图节点状态：设计文档节点按各自文档的提交 / 审核情况细化，其余节点同列表规则。 */
function diagramStateOf(ctx) {
  return function (n) {
    if (n.designTypes && !n.designTypes.includes(ctx.designType)) return 'skipped';
    if (isFlowCut(n)) return 'cut';
    if (!n.docType) {
      if (n.report) return testReportState(n.report);
      return nodeState(n, ctx);
    }
    const base = flowNodeState({ ...n, kind: 'content' }, ctx);
    if (base !== 'current') return base;
    const doc = designStatus(n.docType);
    if (n.kind === 'content') return doc.submitted ? 'done' : 'current';
    if (doc.approved) return 'done';
    return designUnderReview(n.docType) ? 'current' : 'pending';
  };
}

function flowContext() {
  const p = project();
  return {
    stageStateOf: (stage) => stageState(stage, isStageDone),
    designType: projectDesignType(),
    isTestEnabled: (kind) => isTestKindEnabled(p, kind),
    approvalStatus: (stage) => stageApprovalStatus(stage),
  };
}

function diagramContext(ctx) {
  App.designInit();
  const spec = currentDesignRecord(state.designRecords || [], '软件规格书');
  return {
    stateOf: diagramStateOf(ctx),
    designType: ctx.designType,
    testReviewState,
    testReviewSource: { kind: frontReviewTarget() },
    testReviewRejected: stageApprovalStatus('testing') === '已退回',
    isTestEnabled: ctx.isTestEnabled,
    cutControl: (node) =>
      node.designTypes && !node.designTypes.includes(ctx.designType) ? null : flowCutControl(node),
    specTip: { status: spec ? spec.status : '待开始', owner: project().owner },
    planningSubmitted: () => !!stageApprovalStatus('planning'),
    requirementSubmitted: () =>
      (state.reqRecords || []).some((r) => ['待评审', '已完成'].includes(r.status)),
    releaseGate: getReleaseGate(),
    testPlan: TEST_PLAN_NODE,
    versionHandoff: VERSION_HANDOFF_NODE,
  };
}

export function testReturnTargets(origin) {
  const ctx = diagramContext(flowContext());
  const nodes = flowDiagramNodes(ctx);
  const source = nodes.find((node) => node.report === origin);
  const multiStage = ['tester', 'testManager'].includes(state.role);
  return nodes.filter((node) => {
    if (node.kind !== 'content' || node.key === 'noDesign') return false;
    if (node.key === 'coding') return true;
    if (!multiStage || !['requirements','design'].includes(node.stage)||node.key==='testPlan'||node.stage==='design'&&!node.docType)
      return false;
    if (!['done', 'current'].includes(ctx.stateOf(node))) return false;
    return !node.report || (source && node.x < source.x);
  });
}

function renderPlanning() {
  const ctx = flowContext();
  const rows = FLOW_ROWS.map((row, r) => {
    let prevDone = false;
    const items = row.nodes
      .map((node, i) => {
        const value = nodeState(node, ctx);
        const html = renderNode(node, value, i, i > 0 && prevDone);
        if (!['skipped', 'cut'].includes(value)) prevDone = value === 'done';
        return html;
      })
      .join('');
    return (
      '<section class="lc-row"><header class="lc-row-head"><span class="lc-row-index">0' +
      (r + 1) +
      '</span><h3>' +
      row.title +
      '</h3>' +
      (row.note ? '<span class="tag blue">' + esc(row.note()) + '</span>' : '') +
      '</header><ol class="lc-track">' +
      items +
      '</ol>' +
      (row.parallel
        ? '<p class="lc-row-back">需求审核通过后并行开启</p><ol class="lc-track">' +
          renderNode(row.parallel, nodeState(row.parallel, ctx), 0, false) +
          '</ol>'
        : '') +
      '<p class="lc-row-back">' +
      row.back +
      '</p></section>'
    );
  }).join('');
  return (
    '<div class="lc-flow"><div class="lc-flow-head"><h2>流程流转图</h2><ul class="lc-legend"><li class="is-done">已完成</li><li class="is-current">进行中</li><li class="is-pending">未开始</li><li class="is-skipped">不涉及</li><li class="is-approval">审核节点</li><li class="is-back">退回路径</li><li class="is-special">特殊流程</li></ul></div>' +
    '<div class="lc-diagram-panel"><div class="lc-diagram" tabindex="0" role="region" aria-label="流程图横向滚动区域">' +
    renderFlowDiagram(diagramContext(ctx)) +
    '</div><input class="lc-diagram-progress" type="range" min="0" max="100" value="0" aria-label="流程图横向查看进度"></div><div class="lc-rows">' +
    rows +
    '</div></div>'
  );
}
App.renderPlanning = renderPlanning;

/** 流程视图节点导航 */
export function bindFlowViewEvents() {
  document.addEventListener('input', function (e) {
    const progress = e.target.closest('.lc-diagram-progress');
    if (!progress) return;
    // 查看位置不属于业务表单草稿。
    e.stopPropagation();
    const diagram = progress.previousElementSibling;
    diagram.scrollLeft = ((diagram.scrollWidth - diagram.clientWidth) * progress.valueAsNumber) / 100;
  });
  // 容器的滚动事件不冒泡。捕获阶段同步触控板、键盘和重新渲染后的滚动位置。
  document.addEventListener('scroll', function (e) {
    const diagram = e.target;
    if (!diagram.classList?.contains('lc-diagram')) return;
    const range = diagram.scrollWidth - diagram.clientWidth;
    diagram.nextElementSibling.value = range ? (diagram.scrollLeft / range) * 100 : 0;
  }, true);
  document.addEventListener('click', function (e) {
    const cut = e.target.closest('[data-flow-cut]');
    if (cut) {
      const diagram = cut.closest('.lc-diagram');
      const scrollLeft = diagram?.scrollLeft;
      toggleFlowCut(cut.dataset.flowCut, cut.getAttribute('aria-label'));
      if (scrollLeft) {
        const updatedDiagram = document.querySelector('.lc-diagram');
        if (updatedDiagram) updatedDiagram.scrollLeft = scrollLeft;
      }
      return;
    }
    const el = e.target.closest('[data-flow-view-action="node"]');
    if (!el) return;
    e.preventDefault();
    let stage = el.dataset.flowStage;
    if (stage === 'basic') {
      state.projectSection = 'basic';
      setView('project-basic');
      return;
    }
    if (stage === 'test-plan') {
      stage = 'design';
      App.designInit();
      state.designTestPlanOpen = true;
    }
    if (stage === 'version-handoff') {
      stage = 'development';
      state.developmentView = 'reviewer';
    }
    if (['smoke-report', 'single-report', 'long-report', 'system-report'].includes(stage)) {
      const kind = stage.replace('-report', '');
      stage = 'testing';
      App.testingInit();
      state.testingSection = kind;
    }
    state.lifecycleStage = stage;
    state.projectSection = 'lifecycle';
    setView('project-lifecycle');
  });
  // 流程图节点为 SVG 元素，补充键盘操作：Enter / 空格进入对应阶段。
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el =
      e.target.closest && e.target.closest('g[data-flow-view-action="node"], g[data-flow-cut]');
    if (!el) return;
    e.preventDefault();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}
