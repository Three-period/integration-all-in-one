import {members} from './basic.js'
import {gantt,plans} from './plans.js'
/** 项目概况：仪表盘、甘特图、成员与文档。 */
import { App } from '../../core/app.js';
import { esc, tag } from '../../core/dom.js';
import { renderProjectShell } from './shell.js';
import { releaseHistory } from '../../domain/release-gate.js';
import { getVersionAnchor } from '../../store/lifecycle.js';
import { archivedCommitLink } from '../../features/test-feedback.js';
import { closeDrawer, openDocumentDrawer } from '../../components/overlays.js';
import { project,state } from '../../store/state.js';
import { THERMAL_MATERIAL_SAMPLES } from '../../data/project-materials-sample.js';

function overviewDashboard(){
 const p=project(),rows=p.plan?.rows.filter(t=>!t.invalid)||[]
 if(!p.requiresPlan&&!p.plan&&state.projectId==='thermal'){
  return `<div class="grid cols-4"><div class="card metric"><div class="metric-label">整体进度</div><div class="metric-value">72<span class="metric-unit">%</span></div><div class="metric-foot"><span class="up">↑ 4%</span> 较上周</div></div><div class="card metric"><div class="metric-label">里程碑完成率</div><div class="metric-value">5<span class="metric-unit">/ 8</span></div><div class="metric-foot">临期 1 · 逾期 1</div></div><div class="card metric"><div class="metric-label">缺陷闭环率</div><div class="metric-value">86<span class="metric-unit">%</span></div><div class="metric-foot">未关闭 12 个</div></div><div class="card metric"><div class="metric-label">风险水位</div><div class="metric-value down">中</div><div class="metric-foot">极高 1 · 高 2 · 中 4</div></div></div><div class="grid cols-2" style="margin-top:14px"><div class="card"><div class="card-head"><span class="card-title">进度概览</span><span class="card-note">实时计算</span></div><div style="display:flex;align-items:center;gap:28px;padding:19px"><div class="donut"><div class="donut-text"><strong>72%</strong><span>整体进度</span></div></div><div style="flex:1"><div class="bar-row"><span>计划进度</span><div class="track"><div class="fill" style="width:78%;background:var(--chart-blue-light)"></div></div><b>78%</b></div><div class="bar-row"><span>实际进度</span><div class="track"><div class="fill" style="width:72%;background:var(--brand-secondary)"></div></div><b>72%</b></div><div class="mini-note">进度 = 已完成任务数 / 总任务数 × 100%</div></div></div></div><div class="card"><div class="card-head"><span class="card-title">里程碑状态</span><button class="op" data-action="overview-tab" data-tab="gantt">查看甘特图</button></div><div class="mini-list"><div class="mini-list-row"><i class="status-dot" style="width:8px;height:8px;background:var(--green);border-radius:50%"></i><div class="grow"><strong>需求评审通过</strong><small>已完成 · 2026-07-08</small></div>${tag('已完成', 'green')}</div><div class="mini-list-row"><i class="status-dot" style="width:8px;height:8px;background:var(--blue);border-radius:50%"></i><div class="grow"><strong>整机联调</strong><small>计划 2026-08-13 · 负责人王凯</small></div>${tag('进行中', 'blue')}</div><div class="mini-list-row"><i class="status-dot" style="width:8px;height:8px;background:var(--red);border-radius:50%"></i><div class="grow"><strong>版本发布</strong><small>计划 2026-09-12 · 受测试结果影响</small></div>${tag('风险', 'red')}</div></div></div></div>`;
 }
 const done=rows.filter(t=>t.done).length
 const metrics=[['任务完成率',rows.length?Math.round(done*100/rows.length)+'%' : '—'],['已完成任务',done],['已派任务',rows.filter(t=>t.active&&!t.done).length],['项目成员',p.team?.length||0]]
 return `<div class="grid cols-4">${metrics.map(([name,v])=>`<div class="card metric"><div class="metric-label">${name}</div><div class="metric-value">${v}</div></div>`).join('')}</div>`
}
App.overviewDashboard = overviewDashboard;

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
      ...(project().retro?.submittedAt&&commit===getVersionAnchor().handoffCommit?[['项目复盘',text(project().retro.v491Rich||project().retro.summary)]]:[]),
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

function documentDetails(title, body, drawer = false) {
  if (drawer) return '<div class="archive-doc-item"><button class="material-doc-link" data-project-material-action="document" data-material-title="' + esc(title || '未命名交付物') + '" data-material-body="' + esc(body || '暂无正文快照') + '">' + esc(title || '未命名交付物') + '</button></div>';
  return '<details class="archive-doc-item">' + materialSummary(title || '未命名交付物') + '<p>' + esc(body || '暂无正文快照') + '</p></details>';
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
  openDocumentDrawer(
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
    (group ? '' : 'material-root ') + (active ? 'active' : '') +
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
    '<div class="material-root">文档</div>' +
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
            ? documentDetails(record.version + ' · ' + docs[0][0], docs[0][1], true)
            : documentDetails(record.version + ' · ' + type, docs.map(([title, body]) => title + '\n' + body).join('\n\n'), true),
        )
        .join('');
  return (
    '<div class="card doc-layout archived-project-docs"><nav class="doc-tree" aria-label="资料目录">' +
    tree +
    '</nav><section class="doc-main" data-document-page><div class="document-heading"><h3 class="section-title">' +
    esc(code ? '代码' : type || '文档') +
    '</h3></div><div class="doc-list">' +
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
  if (projectMaterialAction === 'document') return openDocumentDrawer(control.dataset.materialTitle, '<div class="material-document-body">' + esc(control.dataset.materialBody) + '</div>', undefined, state.projectId);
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
  const content = `<div class="seg-tabs">${[
    ['dashboard', '项目仪表盘'],
    ['plans','任务与计划'],['gantt', '甘特图'],
    ['members', '项目组成员'],
    ['docs', '项目资料'],
  ]
    .map(
      ([k, v]) =>
        `<button class="seg-tab ${state.overviewTab === k ? 'active' : ''}" data-action="overview-tab" data-tab="${k}">${v}</button>`,
    )
    .join(
      '',
    )}</div>${state.overviewTab === 'dashboard' ? App.overviewDashboard() : state.overviewTab === 'gantt' ? gantt() : state.overviewTab === 'members' ? members() : state.overviewTab==='plans'?plans():overviewDocs()}`;
  return renderProjectShell(content);
}
