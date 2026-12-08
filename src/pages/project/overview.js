/** 项目概况：仪表盘、甘特图、成员与文档。 */
import { App } from '../../core/app.js';
import { commonHead } from '../../components/shell.js';
import { esc, person, tag } from '../../core/dom.js';
import { renderProjectShell } from './shell.js';
import { releaseHistory } from '../../domain/release-gate.js';
import { getVersionAnchor } from '../../store/lifecycle.js';
import { archivedCommitLink } from '../../features/test-feedback.js';
import { closeDrawer, openDrawer } from '../../components/overlays.js';
import { state } from '../../store/state.js';
import { THERMAL_MATERIAL_SAMPLES } from '../../data/project-materials-sample.js';

function overviewDashboard() {
  return `<div class="grid cols-4"><div class="card metric"><div class="metric-label">整体进度</div><div class="metric-value">72<span class="metric-unit">%</span></div><div class="metric-foot"><span class="up">↑ 4%</span> 较上周</div></div><div class="card metric"><div class="metric-label">里程碑完成率</div><div class="metric-value">5<span class="metric-unit">/ 8</span></div><div class="metric-foot">临期 1 · 逾期 1</div></div><div class="card metric"><div class="metric-label">缺陷闭环率</div><div class="metric-value">86<span class="metric-unit">%</span></div><div class="metric-foot">未关闭 12 个</div></div><div class="card metric"><div class="metric-label">风险水位</div><div class="metric-value down">中</div><div class="metric-foot">极高 1 · 高 2 · 中 4</div></div></div><div class="grid cols-2" style="margin-top:14px"><div class="card"><div class="card-head"><span class="card-title">进度概览</span><span class="card-note">实时计算</span></div><div style="display:flex;align-items:center;gap:28px;padding:19px"><div class="donut"><div class="donut-text"><strong>72%</strong><span>整体进度</span></div></div><div style="flex:1"><div class="bar-row"><span>计划进度</span><div class="track"><div class="fill" style="width:78%;background:#9bbcff"></div></div><b>78%</b></div><div class="bar-row"><span>实际进度</span><div class="track"><div class="fill" style="width:72%;background:#165dff"></div></div><b>72%</b></div><div class="mini-note">进度 = 已完成任务数 / 总任务数 × 100%</div></div></div></div><div class="card"><div class="card-head"><span class="card-title">里程碑状态</span><button class="op" data-action="overview-tab" data-tab="gantt">查看甘特图</button></div><div class="mini-list"><div class="mini-list-row"><i class="status-dot" style="width:8px;height:8px;background:var(--green);border-radius:50%"></i><div class="grow"><strong>需求评审通过</strong><small>已完成 · 2026-07-08</small></div>${tag('已完成', 'green')}</div><div class="mini-list-row"><i class="status-dot" style="width:8px;height:8px;background:var(--blue);border-radius:50%"></i><div class="grow"><strong>整机联调</strong><small>计划 2026-08-13 · 负责人王凯</small></div>${tag('进行中', 'blue')}</div><div class="mini-list-row"><i class="status-dot" style="width:8px;height:8px;background:var(--red);border-radius:50%"></i><div class="grow"><strong>版本发布</strong><small>计划 2026-09-12 · 受测试结果影响</small></div>${tag('风险', 'red')}</div></div></div></div>`;
}
App.overviewDashboard = overviewDashboard;

function overviewGantt() {
  return `<div class="card"><div class="card-head"><span class="card-title">项目甘特图</span></div><div class="gantt"><div class="gantt-head"><div>任务 / 里程碑</div>${['08/04', '08/11', '08/18', '08/25', '09/01', '09/08', '09/15', '09/22'].map((x) => `<div>${x}</div>`).join('')}</div>${[
    ['需求评审与定稿', 'green', '2', '3'],
    ['软件规格书评审', 'green', '1', '3'],
    ['接口开发与自测', 'blue', '2', '6'],
    ['整机联调', 'orange', '4', '8'],
    ['版本回归测试', 'red', '6', '8'],
  ]
    .map(
      ([n, c, s, w]) =>
        `<div class="gantt-row"><div><b>${n}</b><small class="mini-note" style="display:block;margin-top:3px">${c === 'red' ? '关键路径' : ''}</small></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div><span class="gantt-task ${c}" style="left:${+s * 9}%;width:${+w * 9}%">${n}</span></div></div>`,
    )
    .join('')}</div></div>`;
}

function overviewMembers() {
  return `<div class="card"><div class="card-head"><span class="card-title">项目组成员</span><button class="btn primary" data-action="add-member">＋ 添加成员</button></div><div class="table-wrap"><table class="table"><thead><tr><th>成员</th><th>角色</th><th>部门</th><th>当前负载</th><th>任务数</th><th>加入时间</th><th>操作</th></tr></thead><tbody><tr><td>${person('王凯', '王')}</td><td>${tag('项目负责人', 'blue')}</td><td>软件一科</td><td><div class="table-progress"><div class="track"><div class="fill" style="width:86%;background:var(--blue)"></div></div>86%</div></td><td>12</td><td>2026-04-18</td><td><button class="op" data-action="member-detail">查看</button></td></tr><tr><td>${person('何盈', '何')}</td><td>${tag('产品经理', 'purple')}</td><td>软件一科</td><td><div class="table-progress"><div class="track"><div class="fill" style="width:68%;background:var(--green)"></div></div>68%</div></td><td>8</td><td>2026-04-18</td><td><button class="op" data-action="member-detail">查看</button><button class="op danger" data-action="remove-member">移除</button></td></tr><tr><td>${person('赵敏', '赵')}</td><td>${tag('测试工程师', 'green')}</td><td>质量部</td><td><div class="table-progress"><div class="track"><div class="fill" style="width:112%;background:var(--orange)"></div></div><span class="down">112%</span></div></td><td>15</td><td>2026-05-02</td><td><button class="op" data-action="member-detail">查看</button><button class="op danger" data-action="remove-member">移除</button></td></tr></tbody></table></div></div>`;
}

function archiveDocumentGroups(record) {
  const { archive = {}, commit } = record || {};
  const text = (html) => {
    const fragment = document.createElement('template');
    fragment.innerHTML = html || '';
    return fragment.content.textContent.trim();
  };
  const withOrigin = (item, body) =>
    item.reusedFrom ? '沿用版本 · ' + item.reusedFrom.version + '\n' + body : body;
  const closure = commit && archive.status !== '退回冻结'
    ? getVersionAnchor().closures?.find((item) => item.commit === commit)
    : null;
  const groups = [
    [
      '立项',
      (archive.planning || []).map((item) => [item.deliverable?.title || '立项审核', item.status]),
    ],
    [
      '需求',
      (archive.requirements || []).map((item) => [
        item.title,
        withOrigin(item, text(item.html || item.summary || item.content)),
      ]),
    ],
    [
      '设计',
      [
        ...(archive.designs || []).map((item) => [
          item.title || item.name || item.docType,
          withOrigin(item, text(item.html || item.summary || item.content)),
          item.docType,
        ]),
        ...(archive.testPlan
          ? [
              [
                '测试总体方案',
                withOrigin(
                  archive.testPlan,
                  [text(archive.testPlan.overview), text(archive.testPlan.smoke)]
                    .filter(Boolean)
                    .join('\n'),
                ),
              ],
            ]
          : []),
      ],
    ],
    [
      '开发',
      [
        ...(archive.development?.smokes || []).map((item) => ['开发冒烟测试', item.text]),
        ...(archive.development?.selfTests || []).map((item) => [
          '自测报告',
          item.text || text(item.html),
        ]),
        ...(archive.development?.runs || []).map((item) => [
          'AI 检视 · ' + (item.id || commit),
          [item.result, ...(item.checks || []).map((check) => check.name + ' · ' + check.result)]
            .filter(Boolean)
            .join('；'),
        ]),
        ...(archive.development?.manual || []).map((item) => [
          '人工检视 · ' + item.kind,
          [item.result, item.text].filter(Boolean).join(' · '),
        ]),
        ...(archive.development?.review
          ? [
              [
                '人工检视准出',
                [archive.development.review.reviewer, archive.development.review.at]
                  .filter(Boolean)
                  .join(' · '),
              ],
            ]
          : []),
      ],
    ],
    [
      '测试',
      [
        ...(archive.reports || []).map((item) => [
          item.name || '测试报告',
          text(item.richHtml || item.conclusion),
        ]),
        ...[
          ['测试审核', archive.testReview],
          ['整机测试审核', archive.systemTestReview],
        ]
          .filter(([, review]) => review)
          .map(([title, review]) => [
            title,
            [review.status, review.reviewer, review.at].filter(Boolean).join(' · '),
          ]),
      ],
    ],
    [
      '发布',
      [
        ...(archive.ecn
          ? [[archive.ecn.id + ' · ' + archive.ecn.title, archive.ecn.changeContent]]
          : []),
        ...(archive.pcn
          ? [[archive.pcn.id + ' · ' + archive.pcn.title, archive.pcn.changeContent]]
          : []),
      ],
    ],
  ];
  groups.push([
    '结项',
    [
      ...(closure?.application?.submittedAt ? [['项目结项', closure.application.delivery]] : []),
      ...(closure?.retro?.submittedAt
        ? [['项目复盘', text(closure.retro.v491Rich || closure.retro.summary)]]
        : []),
    ],
  ]);
  return groups;
}

function materialRecords() {
  const anchor = getVersionAnchor();
  const records = [...releaseHistory(anchor).filter((item) => item.archive), ...(anchor.frozenMaterials || [])]
    .reverse()
    .sort((a, b) =>
      (Date.parse(b.archive.frozenAt || b.archive.at) || 0) -
      (Date.parse(a.archive.frozenAt || a.archive.at) || 0),
    );
  return records.length || state.projectId !== 'thermal' ? records : THERMAL_MATERIAL_SAMPLES;
}

function materialsState() {
  if (state.projectMaterials?.projectId !== state.projectId)
    state.projectMaterials = { projectId: state.projectId, view: 'types' };
  return state.projectMaterials;
}

const materialCaret =
  '<span class="nav-chevron" aria-hidden="true"><span class="material-caret-open">⌃</span><span class="material-caret-closed">⌄</span></span>';

function materialSummary(title, className = '') {
  return '<summary class="' + className + '"><span>' + esc(title) + '</span>' + materialCaret + '</summary>';
}

function documentDetails(title, body) {
  return (
    '<details class="archive-doc-item">' +
    materialSummary(title || '未命名交付物') +
    '<p>' +
    esc(body || '暂无正文快照') +
    '</p></details>'
  );
}

function codeLink(record) {
  return (
    archivedCommitLink(record.archive.source?.repo, record.commit, record.archive.source?.branch) ||
    '<span class="mini-note">暂无代码链接</span>'
  );
}

function codeDetails(record) {
  const { source } = record.archive;
  return (
    '<details class="archive-doc-item">' +
    materialSummary(record.version) +
    '<p>' +
    [
      ['仓库', source?.repo],
      ['分支', source?.branch],
      ['Commit', record.commit],
    ]
      .map(([label, value]) => label + ' · ' + esc(value || '—'))
      .join('\n') +
    '</p>' +
    codeLink(record) +
    '</details>'
  );
}

export function openMaterialPackage(
  record,
  footer = '<button class="btn" data-project-material-action="close">关闭</button>',
) {
  if (!record) return;
  const groups = archiveDocumentGroups(record).filter(([, docs]) => docs.length);
  openDrawer(
    '版本资料 · ' + record.version,
    '<div class="card-pad archived-project-docs material-package"><h3 class="section-title">文档</h3><div class="doc-list">' +
      (groups
        .map(
          ([stage, docs]) =>
            '<details class="archive-doc-item" open>' +
            materialSummary(stage) +
            '<div class="doc-list">' +
            docs.map(([title, body]) => documentDetails(title, body)).join('') +
            '</div></details>',
        )
        .join('') || '<p class="mini-note">暂无文档快照</p>') +
      '</div><div class="detail-section"><h3 class="section-title">代码</h3>' +
      codeDetails(record) +
      '</div></div>',
    footer,
    state.projectId,
  );
}

function packageTable(records) {
  return (
    '<section class="req-list-panel"><div class="table-wrap"><table class="req-table"><thead><tr><th>版本</th><th>Commit</th><th>关联 ECN</th><th>归档时间</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
    (records
      .map(
        (r) =>
          '<tr><td>' +
          esc(r.version) +
          '</td><td>' +
          esc(r.commit) +
          '</td><td>' +
          esc(r.ecn?.id || r.archive.ecn?.id || '—') +
          '</td><td>' +
          esc(r.archive.at || '—') +
          '</td><td>' +
          tag(r.archive.status || '已归档', r.archive.status === '演示资料' ? 'gray' : 'green') +
          '</td><td><button class="op" data-project-material-action="package" data-material-commit="' +
          esc(r.commit) +
          '">查看</button></td></tr>',
      )
      .join('') ||
      '<tr><td colspan="6"><div class="req-empty-state">暂无已归档版本</div></td></tr>') +
    '</tbody></table></div></section>'
  );
}

function materialsByType(records, selection) {
  const stages = new Map(
    ['需求', '设计', '开发', '测试', '发布', '结项'].map((stage) => [stage, new Map()]),
  );
  for (const record of records) {
    for (const [stage, docs] of archiveDocumentGroups(record)) {
      if (!stages.has(stage)) continue;
      const index = stages.get(stage);
      for (const [title, body, type = title] of docs) {
        if (!index.has(type)) index.set(type, []);
        const versions = index.get(type);
        const version = versions.find((item) => item.record.commit === record.commit);
        if (version) version.docs.push([title, body]);
        else versions.push({ record, docs: [[title, body]] });
      }
    }
  }
  const firstStage = [...stages].find(([, docs]) => docs.size);
  const stage = stages.get(selection.stage)?.has(selection.type)
    ? selection.stage
    : firstStage?.[0];
  const type =
    stage === selection.stage && stages.get(stage)?.has(selection.type)
      ? selection.type
      : stages.get(stage)?.keys().next().value;
  const code = selection.type === 'code' && !selection.stage;
  const button = (label, active, group) =>
    '<button class="' +
    (active ? 'active' : '') +
    '" data-project-material-action="type" data-material-stage="' +
    esc(group || '') +
    '" data-material-type="' +
    esc(label) +
    '" aria-pressed="' +
    active +
    '">' +
    esc(group ? label : '代码') +
    '</button>';
  const tree =
    '<div class="req-category-head">文档</div>' +
    [...stages]
      .map(
        ([group, docs]) =>
          '<details' +
          (!code && group === stage ? ' open' : '') +
          '>' +
          materialSummary(group, 'req-category-head') +
          [...docs.keys()]
            .map((name) => button(name, !code && group === stage && name === type, group))
            .join('') +
          '</details>',
      )
      .join('') +
    button('code', code);
  const rows = code
    ? records.map(codeDetails).join('')
    : (stages.get(stage)?.get(type) || [])
        .map(({ record, docs }) =>
          docs.length === 1
            ? documentDetails(record.version + ' · ' + docs[0][0], docs[0][1])
            : '<details class="archive-doc-item">' +
              materialSummary(record.version + ' · ' + type) +
              docs.map(([title, body]) => documentDetails(title, body)).join('') +
              '</details>',
        )
        .join('');
  return (
    '<div class="card doc-layout archived-project-docs"><nav class="doc-tree" aria-label="资料目录">' +
    tree +
    '</nav><section class="doc-main"><h3 class="section-title">' +
    esc(code ? '代码' : type || '文档') +
    '</h3><div class="doc-list">' +
    (rows || '<p class="mini-note">暂无已归档资料</p>') +
    '</div></section></div>'
  );
}

function overviewDocs() {
  const selection = materialsState();
  const records = materialRecords();
  return (
    '<div class="seg-tabs">' +
    [
      ['types', '文件类型分类'],
      ['packages', '项目分类'],
    ]
      .map(
        ([view, label]) =>
          '<button class="seg-tab ' +
          (selection.view === view ? 'active' : '') +
          '" data-project-material-action="view" data-material-view="' +
          view +
          '">' +
          label +
          '</button>',
      )
      .join('') +
    '</div>' +
    (selection.view === 'packages' ? packageTable(records) : materialsByType(records, selection))
  );
}

document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-project-material-action]');
  if (!control) return;
  const { projectMaterialAction, materialCommit, materialView, materialStage, materialType } =
    control.dataset;
  if (projectMaterialAction === 'package')
    return openMaterialPackage(materialRecords().find((item) => item.commit === materialCommit));
  if (projectMaterialAction === 'close') return closeDrawer();
  const selection = materialsState();
  if (projectMaterialAction === 'view') selection.view = materialView;
  if (projectMaterialAction === 'type') {
    selection.stage = materialStage;
    selection.type = materialType;
  }
  App.render();
});

export function renderProjectOverview() {
  const content = `${commonHead('项目管理 / 项目概况', '项目概况', '从进度、质量、风险、成员和资料五个维度查看项目健康度。', '<button class="btn" data-action="share">共享</button><button class="btn" data-action="refresh">↻ 刷新数据</button>')}<div class="seg-tabs">${[
    ['dashboard', '项目仪表盘'],
    ['gantt', '甘特图'],
    ['members', '项目组成员'],
    ['docs', '项目资料'],
  ]
    .map(
      ([k, v]) =>
        `<button class="seg-tab ${state.overviewTab === k ? 'active' : ''}" data-action="overview-tab" data-tab="${k}">${v}</button>`,
    )
    .join(
      '',
    )}</div>${state.overviewTab === 'dashboard' ? App.overviewDashboard() : state.overviewTab === 'gantt' ? overviewGantt() : state.overviewTab === 'members' ? overviewMembers() : overviewDocs()}`;
  return renderProjectShell(content);
}
