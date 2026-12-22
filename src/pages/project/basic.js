import { card, dataTable } from '../../components/ui.js';
import { App } from '../../core/app.js';
import { esc } from '../../core/dom.js';
import { project, state } from '../../store/state.js';
import { approvalRequests, getFlow } from '../../store/lifecycle.js';
import { renderProjectShell } from './shell.js';
import { renderApprovalBar } from '../../features/stage-approval.js';
import { ACCOUNTS } from '../../data/accounts.js';
import { ROLE_LABELS } from '../../domain/permissions.js';
import { designDocTypes } from '../../domain/stages.js';
import {
  effectiveType,
  manager,
  profile,
  uid,
  nameOf,
  reviewerRoles,
  roles,
  settings,
  logEvent,
  reassignApprovals,
  approvalKey,
  reviewer,
} from '../../features/scope.js';
import { showToast } from '../../components/toast.js';

const keys = Object.keys(ROLE_LABELS).filter((k) => !['admin', 'observer'].includes(k));
const opts = (list, value, label = (k) => k) =>
  list
    .map(
      (k) => `<option value="${esc(k)}" ${value === k ? 'selected' : ''}>${esc(label(k))}</option>`,
    )
    .join('');
const labels = {
  planning: '立项',
  requirements: '需求',
  testing: '测试',
  systemTesting: '整机测试',
};
export function typeSelector(p) {
  return `<div class="v47-field"><label>项目类别</label><select data-project-type>${opts(['I', 'II', 'III', 'IV'], p.code ? effectiveType() : 'II', (k) => k + ' 类')}</select></div>`;
}
function duties(m) {
  return (
    m.roles
      .map(
        (k) =>
          `<label><input type="checkbox" data-primary="${k}" ${m.primary?.includes(k) ? 'checked' : ''}>${ROLE_LABELS[k]}主责</label>`,
      )
      .join('<br>') || '请先选择角色'
  );
}
function teamRows(team, edit) {
  return team
    .map((m) => {
      const a = profile(m.id);
      return `<tr data-member="${m.id}"><td>${esc(a.name)}<br><small>${esc(a.username)} · ${esc(a.department)}</small></td><td>${edit ? `<select class="input" data-post>${opts(keys, m.post, (k) => ROLE_LABELS[k])}</select>` : ROLE_LABELS[m.post] || '—'}</td>
 <td>${
   edit
     ? `<details><summary>${m.roles.map((k) => ROLE_LABELS[k]).join('、') || '请选择'}</summary><div class="wf-wrap">${keys
         .filter((k) => k !== 'project' || m.id === uid())
         .map(
           (k) =>
             `<label><input type="checkbox" data-role-key="${k}" ${m.roles.includes(k) ? 'checked' : ''}>${ROLE_LABELS[k]}</label>`,
         )
         .join('')}</div></details>`
     : m.roles.map((k) => ROLE_LABELS[k]).join('、')
 }</td>
 <td data-duties>${edit ? duties(m) : m.primary?.map((k) => ROLE_LABELS[k] + '主责').join('、') || '协作'}</td>
 <td>${edit ? `<input type="checkbox" data-retro ${m.retro ? 'checked' : ''}>` : m.retro ? '允许' : '—'}</td>${edit ? `<td>${m.id !== uid() ? '<button class="op" data-wf="remove-person">移除</button>' : ''}</td>` : ''}</tr>`;
    })
    .join('');
}
export function members(edit = false) {
  const p = project();
  const actions = edit
    ? `<div class="wf-wrap"><select class="input" id="person-add">${opts(
        ACCOUNTS.filter((a) => a.role !== 'admin' && !profile(a.username).disabled).map(
          (a) => a.username,
        ),
        '',
        (id) => nameOf(id) + ' · ' + id,
      )}</select><button class="btn" data-wf="add-person">添加成员</button></div>`
    : manager() && state.view === 'project-overview'
      ? '<button class="btn" data-wf="edit-basic">维护分工</button>'
      : '';
  const labels = ['姓名 / 工号 · 部门', '岗位', '项目角色', '分工', '复盘编辑'];
  if (edit) labels.push('操作');
  const team = p.team || (edit ? [{ id: uid(), roles: ['project'], post: 'project' }] : []);
  const footer =
    state.view === 'project-basic'
      ? `<tfoot><tr><td colspan="${labels.length}"><h3 class="section-title">审核人配置</h3><div class="wf-form" id="reviewers">${reviewerFields(p, effectiveType())}</div></td></tr></tfoot>`
      : '';
  const table = dataTable(labels, teamRows(team, edit), { bodyId: 'team-body', footer });
  return card('项目组成员', table, { className: 'card-pad project-members', actions });
}
function readTeam() {
  return Array.from(document.querySelectorAll('#team-body tr'), (row) => ({
    id: row.dataset.member,
    post: row.querySelector('[data-post]').value,
    roles: Array.from(row.querySelectorAll('[data-role-key]:checked'), (c) => c.dataset.roleKey),
    primary: Array.from(row.querySelectorAll('[data-primary]:checked'), (c) => c.dataset.primary),
    retro: row.querySelector('[data-retro]').checked,
  }));
}
function reviewerFields(p, type) {
  return ['planning', 'requirements', ...designDocTypes(type), 'testing', 'systemTesting']
    .map((k) => {
      const allowed = reviewerRoles(k);
      const ids = (p.team || [])
        .filter((m) => m.roles.some((r) => allowed.includes(r)) && !profile(m.id).disabled)
        .map((m) => m.id);
      return `<label>${labels[k] || k}审核<select class="input" data-reviewer="${k}"><option value="">待补配</option>${opts(ids, p.reviewers?.[k], (id) => nameOf(id) + ' · ' + id)}</select></label>`;
    })
    .join('');
}
const readReviewers = () =>
  Object.fromEntries(
    [...document.querySelectorAll('[data-reviewer]')].map((c) => [c.dataset.reviewer, c.value]),
  );
export function teamAction(action, el) {
  if (!manager() || !state.editBasic) return;
  const id = document.querySelector('#person-add').value;
  if (action === 'add-person' && !document.querySelector('[data-member="' + id + '"]'))
    document
      .querySelector('#team-body')
      .insertAdjacentHTML(
        'beforeend',
        teamRows([{ id, roles: [], post: profile(id).post || profile(id).role }], true),
      );
  if (action === 'remove-person') el.closest('tr').remove();
  const team = readTeam();
  for (const m of team)
    document.querySelector('[data-member="' + m.id + '"] [data-duties]').innerHTML = duties(m);
  for (const m of team)
    document.querySelector('[data-member="' + m.id + '"] summary').textContent =
      m.roles.map((r) => ROLE_LABELS[r]).join('、') || '请选择';
  document.querySelector('#reviewers').innerHTML = reviewerFields(
    { team, reviewers: { ...project().reviewers, ...readReviewers() } },
    document.querySelector('[data-project-type]').value,
  );
  state.basicDirty = true;
}
export function saveBasic(values) {
  if (!manager() || !state.editBasic) return;
  const p = project(),
    team = readTeam(),
    type = document.querySelector('[data-project-type]').value;
  const warn = (s) => showToast(s, 'warn');
  if (!values.start || !values.end || values.start > values.end) return warn('请检查起止日期');
  if (
    document.querySelector('.wf-basic :required:invalid') ||
    Object.keys(values).some((k) => !values[k] && !['order', 'version'].includes(k))
  )
    return warn('请补全必填字段');
  if (
    team.some(
      (m) =>
        !m.roles.length ||
        m.primary.some((r) => !m.roles.includes(r)) ||
        !profile(m.id).name ||
        m.id === 'admin',
    ) ||
    !team.some((m) => m.id === uid() && m.roles.includes('project'))
  )
    return warn('请检查成员的项目角色和主责');
  if (keys.some((k) => team.filter((m) => m.primary.includes(k)).length > 1))
    return warn('同一岗位只能指定一位主责');
  const next = {
    ...p,
    ...values,
    team,
    reviewers: { ...p.reviewers, ...readReviewers() },
    manager: uid(),
  };
  const impact = [];
  if (type !== effectiveType()) {
    if (
      getFlow().steps.design ||
      approvalRequests.some((r) => r.projectId === state.projectId && r.stage === 'design')
    )
      return warn('已有设计记录，请保留原类别');
    impact.push('类别调整后设计顺序为 ' + designDocTypes(type).join(' → ') + '，请重新核对计划');
  }
  for (const req of approvalRequests.filter(
    (r) => r.projectId === state.projectId && r.status === '待审核',
  )) {
    const id = reviewer(next, approvalKey(req));
    if (!id) return warn('请先补齐当前待审任务的审核人');
    if (id !== req.recipient)
      impact.push(req.deliverable.title + ' ' + nameOf(req.recipient) + ' → ' + nameOf(id));
  }
  const changes = [];
  for (const t of p.plan?.rows || [])
    if (!t.done && !roles(next, t.owner).includes(t.role)) {
      const ids = team.filter((m) => m.roles.includes(t.role));
      const to = ids.length === 1 ? ids[0] : ids.find((m) => m.primary.includes(t.role));
      impact.push(t.title + ' ' + nameOf(t.owner) + ' → ' + nameOf(to?.id));
      changes.push([t, to?.id || '']);
    }
  if (impact.length && !confirm(impact.join('\n') + '\n确认调整？')) return;
  const detail = Object.entries(values)
    .filter(([k, v]) => String(p[k] ?? '') !== v)
    .map(([k, v]) => {
      const field = document.querySelector(`.wf-basic [data-v47-field="${CSS.escape(k)}"]`);
      const label = field
        ?.closest('.v47-field')
        ?.querySelector('label')
        ?.textContent.split('（')[0]
        .replace(' *', '');
      return (label || k) + ' ' + (p[k] || '—') + ' → ' + v;
    });
  for (const [t, id] of changes) {
    t.owner = id;
    t.active = false;
  }
  Object.assign(p, next, {
    period: values.start + ' — ' + values.end,
    goal: values.softwareDescription,
    tags: [...document.querySelectorAll('[data-tag]:checked')].map((e) => e.dataset.tag),
  });
  getFlow().designType = type;
  reassignApprovals(p);
  logEvent(
    p,
    '更新基本信息与分工',
    [
      ...detail,
      ...impact,
      team
        .map((m) => nameOf(m.id) + ' · ' + m.roles.map((k) => ROLE_LABELS[k]).join('、'))
        .join(' / '),
    ].join('；'),
  );
  state.editBasic = state.basicDirty = false;
  App.render();
  showToast('项目基础信息已保存');
}
function journal(p) {
  const logs = (p.journal || []).filter((j) => j.kind !== '个人标记' || j.actor === uid());
  return `<section class="card card-pad wf-journal">${roles().includes('rdManager') ? '<div class="wf-wrap"><input class="input" id="annotation" placeholder="输入批注或个人标记"><button class="btn" data-wf="note">公开批注</button><button class="btn" data-wf="private">个人标记</button></div>' : ''}
 ${(p.tags || []).map((t) => `<span class="tag blue">${esc(t)}</span>`).join('')}
 ${logs.map((j) => `<div class="wf-log"><span class="tag">${esc(j.kind)}</span> <strong>${esc(j.action)}</strong> · ${esc(nameOf(j.actor))} · ${ROLE_LABELS[j.role] || ''} · ${esc(j.version)} <small>${esc(j.at)}</small><p>${esc(j.detail)}</p></div>`).join('') || '<p>暂无项目记录</p>'}</section>`;
}
function basicForm(p, edit) {
  const { steps } = getFlow();
  const flowStatus =
    p.flowStatus ||
    (steps.design
      ? '开发阶段'
      : steps.requirements
        ? '设计阶段'
        : steps.planning
          ? '需求阶段'
          : '立项阶段');
  const tags = settings()
    .tags.map(
      (t) =>
        `<label><input type="checkbox" data-tag="${esc(t)}" ${p.tags?.includes(t) ? 'checked' : ''}>${esc(t)}</label>`,
    )
    .join('');
  const fields =
    App.renderProjectFormFields({ ...p, flowStatus }) +
    `<div class="wf-wrap">项目标签 ${tags}</div>`;
  const summary = `<span>${esc(p.code)} · 项目经理 ${esc(p.owner)} · 整机测试${p.flowCuts?.['test:system'] ? '已裁剪' : '保留'}</span>`;
  const form = card('项目基础信息', fields, { actions: summary }) + members(edit);
  const foot = edit
    ? '<div class="form-foot"><button class="btn" data-wf="basic">取消</button><button class="btn primary" data-v47="save-basic">保存项目基础信息</button></div>'
    : '';
  return (
    renderApprovalBar('planning') +
    `<fieldset class="wf-basic" ${edit ? '' : 'disabled'}>${form}</fieldset>${foot}`
  );
}
function renderProjectBasic() {
  const p = project(),
    edit = state.editBasic && manager(),
    log = state.basicTab === 'log';
  const tabs = `<div class="seg-tabs">
    <button class="seg-tab ${log ? '' : 'active'}" data-wf="basic">基本信息</button>
    <button class="seg-tab ${log ? 'active' : ''}" data-wf="log">项目日志</button>
    ${!log && manager() && !edit ? '<button style="margin-left:auto" class="btn primary" data-wf="edit-basic">编辑基本信息</button>' : ''}
  </div>`;
  return renderProjectShell(tabs + (log ? journal(p) : basicForm(p, edit)));
}
App.renderProjectBasic = renderProjectBasic;
