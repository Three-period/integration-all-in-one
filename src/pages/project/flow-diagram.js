import { project } from '../../store/state.js';
import { nameOf, reviewer, designated } from '../../features/scope.js';
import { timing } from '../../domain/schedule.js';
import { finalFrontTestKind } from '../../domain/testing.js';
function nodeInfo(n) {
  const p = project();
  const key = n.docType
    ? 'design:' + n.docType
    : n.key === 'testPlan'
      ? 'plan'
      : n.key === 'versionHandoff'
        ? 'review'
        : n.stage === 'development'
          ? 'coding'
          : n.key === 'system' || n.key === 'systemReview'
            ? 'system'
            : n.stage;
  const row = p.plan?.rows.find((x) => x.key === key);
  const role =
    {
      coding: 'developer',
      review: 'reviewer',
      plan: 'tester',
      requirements: 'product',
      testing: 'tester',
      system: 'systemTester',
      release: 'project',
      closing: 'project',
      planning: 'project',
    }[key] || 'developer';
  const owner =
    n.kind === 'approval' && key !== 'review'
      ? reviewer(p, n.docType || (key === 'system' ? 'systemTesting' : n.stage))
      : row?.owner || designated(p, role);
  const status = {
    done: '已完成',
    pending: '待开始',
    current: n.kind === 'approval' ? '审核中' : '执行中',
    cut: '已裁剪',
    special: '特殊流程',
    skipped: '不涉及',
  }[n.state];
  if (['cut', 'skipped'].includes(n.state))
    return [
      status,
      '',
      n.state === 'cut'
        ? p.flowCuts?.[n.cutKey || 'design:' + n.docType]?.reason || '按项目配置'
        : '',
    ];
  const time = row?.done || row?.end;
  return [
    status,
    nameOf(owner),
    time && time !== '既有记录'
      ? timing(row).startsWith('逾期')
        ? '逾期'
        : timing(row) === '即将逾期'
          ? '临期'
          : time.slice(5, 10)
      : '—',
    row ? [row.start, row.end, row.done, row.wait].filter(Boolean).join(' / ') : '',
  ];
}
/**
 * 流程视图 · 流程图（桌面 / 平板）。
 *
 * 保留原流程图的拓扑：四个环节分区、I–IV 类设计分支、单板 / 长运测试分叉、
 * 橙色虚线退回路径、紫色特殊流程（ECN、紧急临时下发）。节点为圆形：
 * 阶段节点为蓝色系，审核节点为红色系；已完成点亮，进行中带外圈，未开始为灰色，
 * 本项目不涉及的分支变淡并以虚线表示。四个环节沿同一横轴展开，可横向滚动查看。
 */
import { esc } from '../../core/dom.js';

const NODE_SCALE = 0.75;
const R = 21; // 标准节点占位半径
const R_SMALL = 14; // 紧凑节点占位半径
/* ---------- 布局 ---------- */

const SECTION_GAP = 16;
const SECTION_HEIGHT = 835;
const DESIGN_LABEL_SPACE = 128;
const MAIN_Y = 96;
const TESTING_Y = [238, 386];
const LANES = [240, 400, 560, 720]; // I / II / III / IV 类
const TEST_PLAN_Y = 326;

const sections = [
  { w: 368, title: '01 立项与需求' },
  { w: 744 + DESIGN_LABEL_SPACE, title: '02 分类设计（I / II / III / IV 类）' },
  { w: 604, title: '03 开发与测试' },
  { w: 508, title: '04 审核、发布与结项' },
];

let sectionX = 0;
const [S01, S02, S03, S04] = sections.map(({ w, title }) => {
  const section = { x: sectionX, y: 0, w, h: SECTION_HEIGHT, title };
  sectionX += w + SECTION_GAP;
  return section;
});

const W = S04.x + S04.w;
const H = SECTION_HEIGHT + 2;
const nodeX = (section, pitch, column) => section.x + 8 + pitch / 2 + column * pitch;
const c1 = (i) => nodeX(S01, 88, i);
const c2 = (i) => nodeX(S02, 88, i) + (i >= 2 ? DESIGN_LABEL_SPACE : 0);
const c3 = (i) => nodeX(S03, 73, i);
const c4 = (i) => nodeX(S04, 98, i);
const CONV_X = c2(7) + 37; // 设计分支汇合线
const SPINE_X = c2(1) + 44; // 设计分支起点

/* ---------- 节点 ---------- */

/**
 * kind：content 阶段节点 / approval 审核节点 / end 终点 / special 特殊流程。
 * docType：设计文档节点对应的文档类型；report：测试节点对应的报告类型。
 */
export function flowDiagramNodes(h) {
  const lane = (n, types, y, docs) =>
    docs.map(([key, label, docType, col, kind]) => ({
      key: key + n,
      label,
      stage: 'design',
      kind,
      designTypes: types,
      docType,
      x: c2(col),
      y,
    }));
  return [
    {
      key: 'planning',
      label: '项目立项',
      stage: 'planning',
      target: 'basic',
      kind: 'content',
      x: c1(0),
      y: MAIN_Y,
      done: h.planningSubmitted,
    },
    {
      key: 'planningReview',
      label: '项目立项审核',
      stage: 'planning',
      kind: 'approval',
      x: c1(1),
      y: MAIN_Y,
    },
    {
      key: 'reqCollect',
      label: '需求收集、分析、整理',
      lines: ['需求收集、', '分析、整理'],
      stage: 'requirements',
      kind: 'content',
      x: c1(2),
      y: MAIN_Y,
      done: h.requirementSubmitted,
    },
    {
      key: 'reqReview',
      label: '需求审核',
      stage: 'requirements',
      kind: 'approval',
      x: c1(3),
      y: MAIN_Y,
    },
    {
      ...h.testPlan,
      lines: ['编写测试', '总体方案'],
      x: c2(0),
      y: TEST_PLAN_Y,
    },
    {
      key: 'spec',
      label: '拟制软件规格书',
      lines: ['拟制软件', '规格书'],
      stage: 'design',
      kind: 'content',
      docType: '软件规格书',
      x: c2(0),
      y: MAIN_Y,
      tip: true,
    },
    {
      key: 'specReview',
      label: '软件规格书审核',
      lines: ['软件规格书', '审核'],
      stage: 'design',
      kind: 'approval',
      docType: '软件规格书',
      x: c2(1),
      y: MAIN_Y,
    },
    ...lane('I', ['I'], LANES[0], [
      ['arch', '软件架构设计', '软件架构设计', 2, 'content'],
      ['archReview', '架构设计审核', '软件架构设计', 3, 'approval'],
      ['summary', '软件概要设计', '概要设计', 4, 'content'],
      ['summaryReview', '概要设计审核', '概要设计', 5, 'approval'],
      ['detail', '软件详细设计', '详细设计', 6, 'content'],
      ['detailReview', '详细设计审核', '详细设计', 7, 'approval'],
    ]),
    ...lane('II', ['II'], LANES[1], [
      ['summary', '软件概要设计', '概要设计', 4, 'content'],
      ['summaryReview', '概要设计审核', '概要设计', 5, 'approval'],
      ['detail', '软件详细设计', '详细设计', 6, 'content'],
      ['detailReview', '详细设计审核', '详细设计', 7, 'approval'],
    ]),
    ...lane('III', ['III'], LANES[2], [
      ['detail', '软件详细设计', '详细设计', 6, 'content'],
      ['detailReview', '详细设计审核', '详细设计', 7, 'approval'],
    ]),
    {
      key: 'noDesign',
      label: '无需设计审批',
      lines: ['无需设计', '审批'],
      stage: 'design',
      kind: 'content',
      designTypes: ['IV'],
      small: true,
      x: c2(7),
      y: LANES[3],
    },
    {
      key: 'coding',
      label: '软件编码 / 自测报告',
      lines: ['软件编码 /', '自测报告'],
      stage: 'development',
      kind: 'content',
      x: c3(0),
      y: MAIN_Y,
    },
    {
      ...h.versionHandoff,
      lines: ['版本提测'],
      x: c3(1),
      y: MAIN_Y,
    },
    {
      key: 'smoke',
      label: '冒烟测试',
      stage: 'testing',
      target: 'smoke-report',
      kind: 'content',
      report: 'smoke',
      x: c3(2),
      y: MAIN_Y,
    },
    {
      key: 'single',
      label: '单板测试',
      stage: 'testing',
      target: 'single-report',
      kind: 'content',
      report: 'single',
      testKind: 'single',
      x: c3(3),
      y: TESTING_Y[0],
    },
    {
      key: 'long',
      label: '长运测试',
      stage: 'testing',
      target: 'long-report',
      kind: 'content',
      report: 'long',
      testKind: 'long',
      x: c3(4),
      y: TESTING_Y[1],
    },
    {
      key: 'testReview',
      cutKey: 'testing',
      label: '测试审核',
      stage: 'testing',
      kind: 'approval',
      target: (h.testReviewSource?.kind || finalFrontTestKind(h.isTestEnabled)) + '-report',
      stateOf: () => h.testReviewState('testing'),
      x: c3(5),
      y: MAIN_Y,
    },
    {
      key: 'system',
      testKind: 'system',
      label: '整机测试',
      stage: 'testing',
      kind: 'content',
      target: 'system-report',
      report: 'system',
      x: c3(6),
      y: MAIN_Y,
    },
    {
      key: 'systemReview',
      cutKey: 'systemTesting',
      label: '整机测试审核',
      lines: ['整机测试', '审核'],
      stage: 'testing',
      kind: 'approval',
      target: 'system-report',
      stateOf: () => h.testReviewState('systemTesting'),
      x: c3(7),
      y: MAIN_Y,
    },
    {
      key: 'releaseReady',
      label: '待发布',
      stage: 'release',
      kind: 'content',
      x: c4(0),
      y: MAIN_Y,
      done: () => h.releaseGate.testPass,
    },
    {
      key: 'ecn',
      label: 'ECN',
      stage: 'release',
      kind: 'content',
      x: c4(1),
      y: MAIN_Y,
      done: () => !!h.releaseGate.record?.ecn?.submittedAt,
    },
    {
      key: 'archive',
      label: '文档归档',
      stage: 'release',
      kind: 'content',
      x: c4(2),
      y: MAIN_Y,
      done: () => !!h.releaseGate.record?.archive,
    },
    {
      key: 'publish',
      label: '正式发布',
      stage: 'release',
      kind: 'content',
      x: c4(3),
      y: MAIN_Y,
    },
    {
      key: 'closing',
      cutKey: 'closing',
      label: '结项与复盘',
      stage: 'closing',
      kind: 'content',
      x: c4(4),
      y: MAIN_Y,
    },
    {
      key: 'end',
      label: '完成',
      stage: 'closing',
      kind: 'end',
      small: true,
      x: c4(4),
      y: TESTING_Y[0],
    },
    {
      key: 'emergency',
      cutKey: 'emergency',
      label: '紧急临时下发',
      lines: ['紧急临时', '下发'],
      stage: 'release',
      kind: 'special',
      x: c4(0),
      y: TESTING_Y[1],
    },
  ];
}

/* ---------- 连线 ---------- */

/** 正向连线：from → to，via 为中间拐点；label 为分支说明。 */
function forwardEdges(isTestEnabled) {
  const toCoding = (from, y) => ({
    from,
    to: 'coding',
    via: [
      [CONV_X, y],
      [CONV_X, MAIN_Y],
    ],
  });
  const branch = (to, y) => ({
    from: 'specReview',
    to,
    via: [
      [SPINE_X, MAIN_Y],
      [SPINE_X, y],
    ],
  });
  return [
    { from: 'planning', to: 'planningReview' },
    { from: 'planningReview', to: 'reqCollect' },
    { from: 'reqCollect', to: 'reqReview' },
    { from: 'reqReview', to: 'spec' },
    {
      from: 'reqReview',
      to: 'testPlan',
      via: [
        [S02.x - 8, MAIN_Y],
        [S02.x - 8, TEST_PLAN_Y],
      ],
    },
    { from: 'spec', to: 'specReview' },
    branch('archI', LANES[0]),
    branch('summaryII', LANES[1]),
    branch('detailIII', LANES[2]),
    branch('noDesign', LANES[3]),
    { from: 'archI', to: 'archReviewI' },
    { from: 'archReviewI', to: 'summaryI' },
    { from: 'summaryI', to: 'summaryReviewI' },
    { from: 'summaryReviewI', to: 'detailI' },
    { from: 'detailI', to: 'detailReviewI' },
    { from: 'summaryII', to: 'summaryReviewII' },
    { from: 'summaryReviewII', to: 'detailII' },
    { from: 'detailII', to: 'detailReviewII' },
    { from: 'detailIII', to: 'detailReviewIII' },
    toCoding('detailReviewI', LANES[0]),
    toCoding('detailReviewII', LANES[1]),
    toCoding('detailReviewIII', LANES[2]),
    toCoding('noDesign', LANES[3]),
    // 测试总体方案的两个依赖共用分类设计区底部走线，再分别向上接入目标节点。
    { from: 'testPlan', to: 'coding', via: [[c2(0) + 50, TEST_PLAN_Y], [c2(0) + 50, SECTION_HEIGHT - 10], [c3(0) - 40, SECTION_HEIGHT - 10], [c3(0) - 40, MAIN_Y + 12]] },
    { from: 'testPlan', to: 'smoke', via: [[c2(0) + 50, TEST_PLAN_Y], [c2(0) + 50, SECTION_HEIGHT - 10], [c3(2) - 36.5, SECTION_HEIGHT - 10], [c3(2) - 36.5, MAIN_Y + 12]] },
    { from: 'coding', to: 'versionHandoff' },
    { from: 'versionHandoff', to: 'smoke' },
    ...(isTestEnabled('single')
      ? [
          {
            from: 'smoke',
            to: 'single',
            via: [
              [c3(2.5), MAIN_Y],
              [c3(2.5), TESTING_Y[0]],
            ],
          },
        ]
      : []),
    ...(isTestEnabled('long')
      ? [
          isTestEnabled('single')
            ? {
                from: 'single',
                to: 'long',
                via: [
                  [c3(3.5), TESTING_Y[0]],
                  [c3(3.5), TESTING_Y[1]],
                ],
              }
            : {
                from: 'smoke',
                to: 'long',
                via: [
                  [c3(2.5), MAIN_Y],
                  [c3(2.5), TESTING_Y[1]],
                ],
              },
        ]
      : []),
    {
      from: finalFrontTestKind(isTestEnabled),
      to: 'testReview',
      via: isTestEnabled('long')
        ? [
            [c3(4.5), TESTING_Y[1]],
            [c3(4.5), MAIN_Y],
          ]
        : isTestEnabled('single')
          ? [
              [c3(4.5), TESTING_Y[0]],
              [c3(4.5), MAIN_Y],
            ]
          : [],
    },
    { from: 'testReview', to: 'system' },
    { from: 'system', to: 'systemReview' },
    { from: 'systemReview', to: 'releaseReady' },
    { from: 'releaseReady', to: 'ecn' },
    { from: 'ecn', to: 'archive' },
    { from: 'archive', to: 'publish' },
    { from: 'publish', to: 'closing' },
    { from: 'closing', to: 'end' },
    { from: 'releaseReady', to: 'emergency', special: true },
    {
      from: 'emergency',
      to: 'ecn',
      special: true,
      label: '补办',
      labelAt: [c4(1) + 20, TESTING_Y[0] + 16],
      via: [[c4(1), TESTING_Y[1]]],
    },
  ];
}

/** 退回路径（橙色虚线，走节点上方）：from 审核节点 → to 退回的节点。 */
const BACK_EDGES = [
  { from: 'planningReview', to: 'planning', label: '不通过，取消立项' },
  { from: 'reqReview', to: 'reqCollect', label: '未通过，返回修改' },
  { from: 'specReview', to: 'spec', label: '未通过，返回修改' },
  { from: 'archReviewI', to: 'archI' },
  { from: 'summaryReviewI', to: 'summaryI' },
  { from: 'detailReviewI', to: 'detailI' },
  { from: 'summaryReviewII', to: 'summaryII' },
  { from: 'detailReviewII', to: 'detailII' },
  { from: 'detailReviewIII', to: 'detailIII' },
  { from: 'testReview', to: 'smoke', label: '退回冒烟测试' },
  { from: 'testReview', to: 'single', label: '退回单板测试', lower: -1 },
  { from: 'testReview', to: 'long', label: '退回长运测试', lower: 1 },
  { from: 'systemReview', to: 'system', label: '退回整机测试' },
];

/* ---------- 绘制 ---------- */

const layoutRadius = (n) => (n.small ? R_SMALL : R);
const radius = (n) => layoutRadius(n) * NODE_SCALE;

/** 折线两端收缩到节点圆边，避免箭头压在节点上。 */
function trimmed(points, from, to) {
  const pts = points.map((p) => p.slice());
  const shrink = (a, b, r) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    a[0] += (dx / len) * r;
    a[1] += (dy / len) * r;
  };
  shrink(pts[0], pts[1], radius(from) + 1);
  shrink(pts[pts.length - 1], pts[pts.length - 2], radius(to) + 3);
  return pts;
}

const path = (pts) => 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');

function edgeClass(edge, a, b) {
  if (a.state === 'cut' || b.state === 'cut') return 'fd-edge is-skipped';
  if (edge.special) return 'fd-edge is-special';
  if (a.state === 'skipped' || b.state === 'skipped') return 'fd-edge is-skipped';
  if (a.state === 'done' && (b.state === 'done' || b.state === 'current')) return 'fd-edge is-done';
  return 'fd-edge';
}

function labelLines(n) {
  if (n.lines) return n.lines;
  return n.label.length > 5 ? [n.label.slice(0, 4), n.label.slice(4)] : [n.label];
}

const STATE_LABELS = {
  done: '已完成',
  current: '进行中',
  pending: '未开始',
  skipped: '不涉及',
  cut: '已裁剪',
  special: '特殊流程',
};

function renderNode(n, specTip, control) {
  const r = radius(n);
  // 沿用原圆的占位，防止标签和裁剪按钮挤到连线上。
  const spacingRadius = layoutRadius(n);
  const mark =
    n.state === 'done'
      ? '<text class="fd-mark" y="5">✓</text>'
      : n.state === 'cut'
        ? '<text class="fd-mark fd-mark-sm" y="4">已裁剪</text>'
        : n.state === 'skipped'
          ? '<text class="fd-mark" y="4">–</text>'
          : n.kind === 'approval'
            ? '<text class="fd-mark fd-mark-sm" y="4">审</text>'
            : n.state === 'current' && !n.small
              ? '<circle class="fd-dot" r="5"/>'
              : '';
  const info = nodeInfo(n);
  const lines = labelLines(n);
  const labels = lines
    .map(
      (t, i) =>
        '<text class="fd-label" x="' +
        n.x +
        '" y="' +
        (n.y + spacingRadius + 16 + i * 18) +
        '">' +
        esc(t) +
        '</text>',
    )
    .join('');
  const target = n.target || n.stage;
  const tip = '';
  return (
    '<g class="fd-node kind-' +
    n.kind +
    ' is-' +
    n.state +
    (n.state === 'cut' ? ' is-skipped' : '') +
    (tip ? ' has-tip' : '') +
    '" data-flow-view-action="node" data-flow-stage="' +
    target +
    '" role="button" tabindex="0" aria-label="' +
    esc(n.label + ' · ' + STATE_LABELS[n.state] + '，点击进入对应阶段') +
    '">' +
    (n.state === 'current'
      ? '<circle class="fd-halo" cx="' +
        n.x +
        '" cy="' +
        n.y +
        '" r="' +
        (r + 6 * NODE_SCALE) +
        '"/>'
      : '') +
    '<circle class="fd-circle" cx="' +
    n.x +
    '" cy="' +
    n.y +
    '" r="' +
    r +
    '"/>' +
    (mark
      ? `<g transform="translate(${n.x} ${n.y}) scale(${NODE_SCALE})" pointer-events="none">${mark}</g>`
      : '') +
    labels +
    info
      .slice(0, 3)
      .map(
        (v, i) =>
          `<text x="${n.x}" y="${n.y + spacingRadius + 16 + lines.length * 18 + i * 15}" text-anchor="middle" fill="${n.state === 'current' ? 'var(--brand-secondary)' : 'var(--muted)'}" class="fd-node-meta">${esc(v?.length > 6 ? v.slice(0, 5) + '…' : v)}</text>`,
      )
      .join('') +
    tip +
    '</g>' +
    (control
      ? '<g class="fd-node" role="button" tabindex="0" data-flow-cut="' +
        esc(control.key) +
        '" aria-label="' +
        esc(control.label) +
        '"><title>' +
        esc(control.label) +
        '</title><circle class="fd-circle" cx="' +
        (n.x - spacingRadius - 11) +
        '" cy="' +
        (n.y - spacingRadius + 1) +
        '" r="8"/><text class="fd-mark fd-mark-sm" x="' +
        (n.x - spacingRadius - 11) +
        '" y="' +
        (n.y - spacingRadius + 5) +
        '">' +
        control.mark +
        '</text></g>'
      : '')
  );
}

/** 软件规格书节点悬停提示：当前状态与负责人。 */
function renderTip(n, info) {
  const x = n.x - 20;
  const y = n.y + layoutRadius(n) + 40;
  return (
    '<g class="fd-tip" aria-hidden="true"><rect x="' +
    x +
    '" y="' +
    y +
    '" width="172" height="62" rx="8"/><text class="fd-tip-k" x="' +
    (x + 12) +
    '" y="' +
    (y + 22) +
    '">当前状态</text><text class="fd-tip-v" x="' +
    (x + 72) +
    '" y="' +
    (y + 22) +
    '">' +
    esc(info.status) +
    '</text><text class="fd-tip-k" x="' +
    (x + 12) +
    '" y="' +
    (y + 46) +
    '">负责人</text><text class="fd-tip-v" x="' +
    (x + 72) +
    '" y="' +
    (y + 46) +
    '">' +
    esc(info.owner) +
    '</text></g>'
  );
}

function renderSection(s) {
  return (
    '<rect class="fd-section" x="' +
    s.x +
    '" y="' +
    s.y +
    '" width="' +
    s.w +
    '" height="' +
    s.h +
    '" rx="12"/><text class="fd-section-title" x="' +
    (s.x + 26) +
    '" y="' +
    (s.y + 26) +
    '">' +
    s.title +
    '</text>'
  );
}

/**
 * 绘制流程图。
 * @param {object} h 节点状态所需的数据：stateOf(node) 计算节点状态；designType 当前项目设计类别；
 *   specTip 软件规格书提示（status、owner）；以及若干 done 判断（planningSubmitted 等）。
 */
export function renderFlowDiagram(h) {
  const list = flowDiagramNodes(h);
  const byKey = Object.create(null);
  list.forEach((n) => {
    const value = h.stateOf(n);
    n.state = n.kind === 'special' && value !== 'cut' ? 'special' : value;
    byKey[n.key] = n;
  });

  const forward = forwardEdges(h.isTestEnabled);
  for (const key of ['testReview', 'system', 'systemReview', 'closing']) {
    if (byKey[key].state !== 'cut') continue;
    const before = forward.find((edge) => edge.to === key);
    const after = forward.find((edge) => edge.from === key);
    if (before && after) {
      before.to = after.to;
      forward.splice(forward.indexOf(after), 1);
    }
  }
  const edges = forward.map((e) => {
    const a = byKey[e.from];
    const b = byKey[e.to];
    const pts = trimmed([[a.x, a.y], ...(e.via || []), [b.x, b.y]], a, b);
    const cls = edgeClass(e, a, b);
    return { cls, html: '<path class="' + cls + '" d="' + path(pts) + '"/>', e };
  });
  // 未点亮的线先画，点亮的线后画，叠在共用线段上方。
  const order = (c) => (c.includes('is-done') ? 2 : c.includes('is-skipped') ? 0 : 1);
  edges.sort((x, y) => order(x.cls) - order(y.cls));
  const edgeLabels = forward
    .filter((e) => e.label)
    .map(
      (e) =>
        '<text class="fd-edge-label' +
        (e.anchor === 'start' ? ' is-start' : '') +
        '" x="' +
        e.labelAt[0] +
        '" y="' +
        e.labelAt[1] +
        '">' +
        e.label +
        '</text>',
    )
    .join('');

  const back = BACK_EDGES.map((e) => {
    const a = byKey[e.from];
    const b = byKey[e.to];
    const reviewReturn = e.from === 'testReview';
    const inactive = reviewReturn && !h.isTestEnabled(e.to);
    const returned = reviewReturn && h.testReviewSource?.kind === e.to && h.testReviewRejected;
    const ly = e.lower ? b.y - 40 : a.y - (e.high ? 49 : 35);
    // Separate branches from the review node to each report; route below the
    // main line for single/long, above for smoke. Do not overlap the forward path.
    const side = a.x + (e.lower || 0) * 30;
    const pts = e.lower ? [
      [a.x + e.lower * 13, a.y + 11],
      [side, a.y + 27],
      [side, ly],
      [b.x, ly],
      [b.x, b.y - radius(b) - 4],
    ] : [
      [a.x, a.y - radius(a) - 1],
      [a.x, ly],
      [b.x, ly],
      [b.x, b.y - radius(b) - 4],
    ];
    const cls = (inactive ? ' is-skipped' : '') + (returned ? ' is-returned' : '');
    const label = e.label
      ? '<text class="fd-back-label' + cls + '" x="' +
        ((e.lower ? side : a.x) + b.x) / 2 +
        '" y="' +
        (ly - 5) +
        '">' + e.label + '</text>'
      : '';
    return '<path class="fd-back' + cls + '"' +
      (reviewReturn ? ' data-flow-return-to="' + e.to + '"' : '') +
      ' d="' + path(pts) + '"/>' + label;
  }).join('');

  const laneNames = [
    'I 类 · 全量设计',
    'II 类 · 概要 + 详细',
    'III 类 · 详细设计',
    'IV 类 · 跳过设计',
  ];
  const laneLabels = laneNames
    .map((t, i) => {
      const active = ['I', 'II', 'III', 'IV'][i] === (h.designType || 'II');
      return (
        '<text class="fd-lane' +
        (active ? ' is-active' : '') +
        '" x="' +
        (SPINE_X + 12) +
        '" y="' +
        (LANES[i] - 20) +
        '">' +
        t +
        (active ? '（本项目）' : '') +
        '</text>'
      );
    })
    .join('');

  return (
    `<svg class="fd-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="一体化研发全生命周期流程图">` +
    '<defs>' +
    ['grey', 'done', 'back', 'special']
      .map(
        (k) =>
          '<marker id="fd-arrow-' +
          k +
          '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="fd-arrow-' +
          k +
          '" d="M0 0 L8 4 L0 8 z"/></marker>',
      )
      .join('') +
    '</defs>' +
    [S01, S02, S03, S04].map(renderSection).join('') +
    laneLabels +
    edges.map((x) => x.html).join('') +
    edgeLabels +
    back +
    list.map((n) => renderNode(n, h.specTip, h.cutControl(n))).join('') +
    '</svg>'
  );
}
