/**
 * 流程视图 · 流程图（桌面 / 平板）。
 *
 * 保留原流程图的拓扑：四个环节分区、I–IV 类设计分支、单板 / 长运测试分叉、
 * 橙色虚线退回路径、紫色特殊流程（ECN、紧急临时下发）。节点为胶囊形：
 * 阶段节点为蓝色系，审核节点为红色系；已完成点亮，进行中带外圈，未开始为灰色，
 * 本项目不涉及的分支变淡并以虚线表示。四个环节排成两行，桌面无需横向滚动。
 */
import { esc } from '../../core/dom.js';

const NODE_WIDTH = 66;
const NODE_HEIGHT = 34;
const W = 1128;

/* ---------- 布局 ---------- */

// 第一行：01 立项与需求（4 列）+ 02 分类设计（8 列），列距 88。
const P1 = 88;
const S01 = { x: 0, y: 0, w: 368, h: 566, title: '01 立项与需求' };
const S02 = { x: 384, y: 0, w: W - 384, h: 566, title: '02 分类设计（I / II / III / IV 类）' };
const c1 = (i) => S01.x + 8 + P1 / 2 + i * P1;
const c2 = (i) => S02.x + 8 + P1 / 2 + i * P1;
const ROW1_MAIN = 96;
const LANES = [196, 296, 396, 496]; // I / II / III / IV 类
const TEST_PLAN_Y = 326;

// 第二行：03 开发与测试（8 列）+ 04 审核、发布与结项（5 列）。
const P2 = 98;
const P3 = 73;
const ROW2_TOP = 600;
const S03 = { x: 0, y: ROW2_TOP, w: 604, h: 410, title: '03 开发与测试' };
const S04 = { x: 620, y: ROW2_TOP, w: W - 620, h: 410, title: '04 审核、发布与结项' };
const c3 = (i) => S03.x + 8 + P3 / 2 + i * P3;
const c4 = (i) => S04.x + 8 + P2 / 2 + i * P2;
const ROW2_MAIN = ROW2_TOP + 96;
const ROW2_L1 = ROW2_TOP + 196;
const ROW2_L2 = ROW2_TOP + 296;
const H = ROW2_TOP + 412;

const TRANS_Y = 583; // 第一行汇合后转入第二行的连线高度
const CONV_X = c2(7) + 37; // 设计分支汇合线
const SPINE_X = c2(1) + P1 / 2; // 设计分支起点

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
      y: ROW1_MAIN,
      done: h.planningSubmitted,
    },
    {
      key: 'planningReview',
      label: '项目立项审核',
      stage: 'planning',
      kind: 'approval',
      x: c1(1),
      y: ROW1_MAIN,
    },
    {
      key: 'reqCollect',
      label: '需求收集、分析、整理',
      lines: ['需求收集、', '分析、整理'],
      stage: 'requirements',
      kind: 'content',
      x: c1(2),
      y: ROW1_MAIN,
      done: h.requirementSubmitted,
    },
    {
      key: 'reqReview',
      label: '需求审核',
      stage: 'requirements',
      kind: 'approval',
      x: c1(3),
      y: ROW1_MAIN,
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
      y: ROW1_MAIN,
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
      y: ROW1_MAIN,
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
      y: ROW2_MAIN,
    },
    {
      ...h.versionHandoff,
      lines: ['版本提测', '审核'],
      x: c3(1),
      y: ROW2_MAIN,
    },
    {
      key: 'smoke',
      label: '冒烟测试',
      stage: 'testing',
      target: 'smoke-report',
      kind: 'content',
      report: 'smoke',
      x: c3(2),
      y: ROW2_MAIN,
    },
    {
      key: 'single',
      label: '单板测试',
      stage: 'testing',
      kind: 'content',
      report: 'single',
      testKind: 'single',
      x: c3(3),
      y: ROW2_L1,
    },
    {
      key: 'long',
      label: '长运测试',
      stage: 'testing',
      kind: 'content',
      report: 'long',
      testKind: 'long',
      x: c3(4),
      y: ROW2_L2,
    },
    {
      key: 'testReview',
      cutKey: 'testing',
      label: '测试审核',
      stage: 'testing',
      kind: 'approval',
      target: 'smoke-report',
      stateOf: () => h.testReviewState('testing'),
      x: c3(5),
      y: ROW2_MAIN,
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
      y: ROW2_MAIN,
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
      y: ROW2_MAIN,
    },
    {
      key: 'releaseReady',
      label: '待发布',
      stage: 'release',
      kind: 'content',
      x: c4(0),
      y: ROW2_MAIN,
      done: () => h.releaseGate.testPass,
    },
    {
      key: 'ecn',
      label: 'ECN',
      stage: 'release',
      kind: 'content',
      x: c4(1),
      y: ROW2_MAIN,
      done: () => !!h.releaseGate.record?.ecn?.submittedAt,
    },
    {
      key: 'archive',
      label: '文档归档',
      stage: 'release',
      kind: 'content',
      x: c4(2),
      y: ROW2_MAIN,
      done: () => !!h.releaseGate.record?.archive,
    },
    {
      key: 'publish',
      label: '正式发布',
      stage: 'release',
      kind: 'content',
      x: c4(3),
      y: ROW2_MAIN,
    },
    {
      key: 'closing',
      cutKey: 'closing',
      label: '结项与复盘',
      stage: 'closing',
      kind: 'content',
      x: c4(4),
      y: ROW2_MAIN,
    },
    {
      key: 'end',
      label: '完成',
      stage: 'closing',
      kind: 'end',
      small: true,
      x: c4(4),
      y: ROW2_L1,
    },
    {
      key: 'emergency',
      cutKey: 'emergency',
      label: '紧急临时下发',
      lines: ['紧急临时', '下发'],
      stage: 'release',
      kind: 'special',
      x: c4(0),
      y: ROW2_L2,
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
      [CONV_X, TRANS_Y],
      [S03.x + 10, TRANS_Y],
      [S03.x + 10, ROW2_MAIN],
    ],
  });
  const branch = (to, y) => ({
    from: 'specReview',
    to,
    via: [
      [SPINE_X, ROW1_MAIN],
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
        [S02.x - 8, ROW1_MAIN],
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
    { from: 'coding', to: 'versionHandoff' },
    { from: 'versionHandoff', to: 'smoke' },
    ...(isTestEnabled('single')
      ? [
          {
            from: 'smoke',
            to: 'single',
            via: [
              [c3(2.5), ROW2_MAIN],
              [c3(2.5), ROW2_L1],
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
                  [c3(3.5), ROW2_L1],
                  [c3(3.5), ROW2_L2],
                ],
              }
            : {
                from: 'smoke',
                to: 'long',
                via: [
                  [c3(2.5), ROW2_MAIN],
                  [c3(2.5), ROW2_L2],
                ],
              },
        ]
      : []),
    {
      from: isTestEnabled('long') ? 'long' : isTestEnabled('single') ? 'single' : 'smoke',
      to: 'testReview',
      via: isTestEnabled('long')
        ? [
            [c3(4.5), ROW2_L2],
            [c3(4.5), ROW2_MAIN],
          ]
        : isTestEnabled('single')
          ? [
              [c3(4.5), ROW2_L1],
              [c3(4.5), ROW2_MAIN],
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
      labelAt: [c4(1) + 20, ROW2_L1 + 16],
      via: [[c4(1), ROW2_L2]],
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
  { from: 'testReview', to: 'smoke', label: '退回测试' },
  { from: 'systemReview', to: 'system', label: '退回整机测试' },
];

/* ---------- 绘制 ---------- */

function capsuleSize(node) {
  if (node.kind === 'end') return { width: 52, height: 28 };
  const dense = node.y >= ROW2_TOP && node.x < S04.x;
  return { width: dense ? 62 : NODE_WIDTH, height: NODE_HEIGHT };
}

/** 沿连线方向求胶囊的边界，箭头落在节点外侧。 */
function capsuleEdge(node, dx, dy) {
  const { width, height } = capsuleSize(node);
  const radius = height / 2;
  const capCenter = width / 2 - radius;
  const flatDistance = radius / Math.abs(dy);
  if (Math.abs(dx) * flatDistance <= capCenter) return flatDistance;

  const projection = capCenter * Math.abs(dx);
  return projection + Math.sqrt(projection * projection + radius * radius - capCenter * capCenter);
}

function trimmed(points, from, to) {
  const pts = points.map((p) => p.slice());
  const shrink = (a, b, node, gap) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (!length) return;
    const ux = dx / length;
    const uy = dy / length;
    const distance = capsuleEdge(node, ux, uy) + gap;
    a[0] += ux * distance;
    a[1] += uy * distance;
  };
  shrink(pts[0], pts[1], from, 1);
  shrink(pts[pts.length - 1], pts[pts.length - 2], to, 3);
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
  return n.label.length > 5 ? [n.label.slice(0, 3), n.label.slice(3)] : [n.label];
}

const STATE_LABELS = {
  done: '已完成',
  current: '进行中',
  pending: '未开始',
  skipped: '不涉及',
  cut: '已裁剪',
  special: '特殊流程',
};

function capsuleRect(className, x, y, width, height) {
  return `<rect class="${className}" x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" rx="${height / 2}"/>`;
}

function renderNode(n, specTip, control) {
  const { width, height } = capsuleSize(n);
  const cutX = n.x + width / 2 - 6;
  const cutY = n.y - height / 2 - 3;
  const lines = labelLines(n);
  const labels = lines
    .map((line, i) => {
      const y = n.y + (i - (lines.length - 1) / 2) * 12;
      return `<text class="fd-label" x="${n.x + 4}" y="${y}">${esc(line)}</text>`;
    })
    .join('');
  const target = n.target || n.stage;
  const tip = n.tip && specTip ? renderTip(n, specTip) : '';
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
    '"><title>' +
    esc(n.label + ' · ' + STATE_LABELS[n.state]) +
    '</title>' +
    (n.state === 'current' ? capsuleRect('fd-halo', n.x, n.y, width + 8, height + 8) : '') +
    capsuleRect('fd-node-shape', n.x, n.y, width, height) +
    `<circle class="fd-dot" cx="${n.x - width / 2 + 7}" cy="${n.y}" r="2.75"/>` +
    labels +
    tip +
    '</g>' +
    (control
      ? '<g class="fd-node" role="button" tabindex="0" data-flow-cut="' +
        esc(control.key) +
        '" aria-label="' +
        esc(control.label) +
        '"><title>' +
        esc(control.label) +
        '</title><circle class="fd-node-shape" cx="' +
        cutX +
        '" cy="' +
        cutY +
        '" r="8"/><text class="fd-mark fd-mark-sm" x="' +
        cutX +
        '" y="' +
        (cutY + 4) +
        '">' +
        control.mark +
        '</text></g>'
      : '')
  );
}

/** 软件规格书节点悬停提示：当前状态与负责人。 */
function renderTip(n, info) {
  const x = n.x - 20;
  const y = n.y + capsuleSize(n).height / 2 + 40;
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
    const ly = a.y - (e.high ? 49 : 35);
    const pts = [
      [a.x, a.y - capsuleSize(a).height / 2 - 1],
      [a.x, ly],
      [b.x, ly],
      [b.x, b.y - capsuleSize(b).height / 2 - 4],
    ];
    const label = e.label
      ? '<text class="fd-back-label" x="' +
        (a.x + b.x) / 2 +
        '" y="' +
        (ly - 5) +
        '">' +
        e.label +
        '</text>'
      : '';
    return '<path class="fd-back" d="' + path(pts) + '"/>' + label;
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
        (S02.x + 18) +
        '" y="' +
        (LANES[i] + 4) +
        '">' +
        t +
        (active ? '（本项目）' : '') +
        '</text>'
      );
    })
    .join('');

  return (
    '<svg class="fd-svg" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" role="group" aria-label="一体化研发全生命周期流程图">' +
    '<defs>' +
    ['grey', 'done', 'back', 'special']
      .map(
        (k) =>
          '<marker id="fd-arrow-' +
          k +
          '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="fd-arrow-' +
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
