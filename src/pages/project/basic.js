import { renderMembers, reconcileTeam } from '../../features/team-management.js';
import { card, dataTable, row } from '../../components/ui.js';
import { App } from '../../core/app.js';
import { esc } from '../../core/dom.js';
import { project, state } from '../../store/state.js';
import { approvalRequests, getFlow, getVersionAnchor } from '../../store/lifecycle.js';
import { assignmentField, renderProjectShell } from './shell.js';
import { renderApprovalBar } from '../../features/stage-approval.js';
import { ACCOUNTS } from '../../data/accounts.js';
import { ROLE_LABELS } from '../../domain/permissions.js';
import { designDocTypes, PROJECT_REVIEWER_KEYS, requiredReviewerKeys } from '../../domain/stages.js';
import {
  standardTeam,
  defaultApprovers,
  effectiveType,
  manager,
  defaultRetroAccess,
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
import { getHandoffCommit } from '../../features/version-anchor.js';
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
  软件规格书: '软件规格书',
  软件架构设计: '架构设计',
  概要设计: '概要设计',
  详细设计: '详细设计',
  testing: '测试',
  systemTesting: '整机测试',
};
function projectTagField(p, edit) {
  const selected = p.tags || [];
  const configured=settings().tagOptions?.filter(t=>t.enabled).map(t=>t.label)||settings().tags||[];
  const names = [...new Set([...configured, ...selected])];
  const choices = names.map(t => `<label class="team-option"><input type="checkbox" data-tag="${esc(t)}" ${selected.includes(t) ? 'checked' : ''} ${!configured.includes(t) ? 'disabled' : ''}>${esc(t)}</label>`).join('');
  return `<div class="v47-field"><label>项目标签</label>${edit ? `<details class="team-picker project-tag-picker"><summary><span>${esc(selected.join('、') || '请选择标签')}</span></summary><div class="team-choices">${choices||'<span class="mini-note">系统管理暂无启用标签</span>'}</div></details>` : `<input value="${esc(selected.join('、'))}" placeholder="未设置标签" readonly>`}</div>`;
}
function renderProjectFormFields(p, edit) {
  var options = [
    ['name', '项目名称', true, p.name || '', 'text'],
    ['creator', '创建人', true, p.creator || p.owner || state.user.name, 'text'],
    ['createdAt', '创建日期', true, p.createdAt || new Date().toISOString().slice(0, 10), 'date'],
    ['start', '计划开始', true, p.start || new Date().toISOString().slice(0, 10), 'date'],
    [
      'end',
      '计划结束',
      true,
      p.end || new Date(Date.now() + 86400000 * 90).toISOString().slice(0, 10),
      'date',
    ],
    ['department', '所属部门', true, p.department || '软件一科', 'text'],
    ['product', '所属产品', true, p.product || '', 'text'],
    ['parentProject', '所属项目', true, p.parentProject || '', 'text'],
    ['order', '所属订单', false, p.order || '', 'text'],
    ['versionTypes', '版本类型（多项用逗号分隔）', true, p.versionTypes || '需求触发', 'text'],
    ['softwareCode', '软件编码', true, p.softwareCode || '', 'text'],
    ['softwareType', '软件类型', true, p.softwareType || '', 'text'],
    ['softwareDescription', '软件描述', true, p.softwareDescription || p.goal || '', 'textarea'],
    ['upgradeVersion', '归档或升级版本', true, p.upgradeVersion || '', 'text'],
    ['repo', '仓库路径（GitLab）', true, p.repo || '', 'text'],
    ['version', '版本号', false, p.code && getHandoffCommit() ? getVersionAnchor().handoffVersion : '', 'text'],
  ];
  return (
    '<div class="v47-form">' +
    options
      .map(function (a) {
        var id = a[0],
          required = a[2],
          val = esc(a[3]);
        var locked = ['creator', 'createdAt', 'version'].includes(id);
        return (
          (id === 'product' ? projectTagField(p, edit) + '<h4 class="wf-group">产品与软件</h4>' : '') +
          '<div class="v47-field ' +
          (id === 'softwareDescription' ? 'full' : '') +
          '"><label>' +
          esc(a[1]) +
          (required ? ' *' : '') +
          '</label>' +
          (a[4] === 'textarea'
            ? '<textarea data-v47-field="' +
              id +
              '" ' +
              (required ? 'required' : '') +
              '>' +
              val +
              '</textarea>'
            : '<input data-v47-field="' +
              id +
              '" type="' +
              a[4] +
              '" value="' +
              val +
              '" ' +
              (required ? 'required' : '') +
              ' ' +
              (id === 'version' ? 'disabled' : locked ? 'readonly' : '') +
              '>') +
          '</div>'
        );
      })
      .join('') +
    '<h4 class="wf-group">测试范围与项目类别</h4>' +
    testPathField('needsSingleTest', '是否需要单板测试', p.needsSingleTest) +
    testPathField('needsLongTest', '是否需要长运测试', p.needsLongTest) +
    typeSelector(p) +
    '</div>'
  );
}

/** 测试路径：是否需要单板 / 长运测试，未选择时默认需要。 */
function testPathField(key, label, value) {
  return (
    '<div class="v47-field"><label>' +
    label +
    '</label><select data-v47-field="' +
    key +
    '">' +
    '<option value="是"' +
    (value !== '否' ? ' selected' : '') +
    '>是</option>' +
    '<option value="否"' +
    (value === '否' ? ' selected' : '') +
    '>否</option></select></div>'
  );
}

export function readProjectForm(root) {
  const p = {};
  for (const e of root.querySelectorAll('[data-v47-field]')) if (e.dataset.v47Field !== 'version') p[e.dataset.v47Field] = e.value.trim();
  return p;
}

function typeSelector(p) {
  return `<div class="v47-field"><label>项目类别</label><select data-project-type>${opts(['I', 'II', 'III', 'IV'], p.code ? effectiveType() : 'II', (k) => k + ' 类')}</select></div>`;
}
// 成员明细只属于项目概况。基本信息直接编辑岗位对应的人员。
export function members() { return renderMembers(); }

const orderedRoles = ['project', ...keys.filter((k) => k !== 'project')];
function assignment(team, role) {
  const people = team.filter((m) => m.roles.includes(role));
  return people
    .map((m) => nameOf(m.id) + (people.length > 1 && m.primary?.includes(role) ? '（主责）' : ''))
    .join('、');
}

function roleField(role, team, edit) {
  const title = ROLE_LABELS[role];
  const value = assignment(team, role);
  const label = `<label id="label-${role}">${title}</label>`;
  if (!edit || role === 'project') return assignmentField(role, title, value);
  const choices = [...ACCOUNTS]
    .sort((a, b) => {
      const rank = ({ username }) => {
        const current = team.find((m) => m.id === username);
        if (current?.primary?.includes(role)) return 0;
        if (current?.roles.includes(role)) return 1;
        return profile(username).role === role ? 2 : 3;
      };
      return rank(a) - rank(b);
    })
    .map(({ username: id }) => {
      const member = team.find((m) => m.id === id);
      const selected = member?.roles.includes(role);
      const a = profile(id);
      if (id === 'admin' || (a.disabled && !selected)) return '';
      const name = esc(a.name);
      return `<div class="team-option">
      <label><input type="checkbox" data-assign="${role}" value="${id}" ${selected ? 'checked' : ''}><span>${name}<small>${esc(a.department)} · ${id}${a.disabled ? ' · 已停用' : ''}</small></span></label>
      <label><input type="checkbox" aria-label="${name}担任${title}主责" data-primary="${role}" value="${id}" ${member?.primary?.includes(role) ? 'checked' : ''} ${selected ? '' : 'disabled'}>主责</label></div>`;
    })
    .join('');
  return `<div class="v47-field">${label}
    <details name="team-picker" class="team-picker" data-picker="${role}">
      <summary aria-labelledby="label-${role} names-${role}"><span id="names-${role}">${esc(value || '请选择人员')}</span></summary>
      <div class="team-choices">${choices}</div>
    </details></div>`;
}

function memberOptions(team, selected) {
  return opts(
    team.map((m) => m.id),
    selected,
    (id) => nameOf(id) + ' · ' + id,
  );
}

function teamFields(p, edit, heading = true) {
  const team = p.team || (edit ? [{ id: uid(), roles: ['project'], post: 'project' }] : []);
  const fields = orderedRoles.map((k) => roleField(k, team, edit)).join('');
  const selected = team[0];
  const roleDefault = defaultRetroAccess(selected?.roles);
  const settings = edit
    ? `<details class="team-settings"><summary>岗位与复盘编辑权限</summary>
    <div class="v47-form">
      <div class="v47-field"><label for="team-person">成员</label><select id="team-person">${memberOptions(team)}</select></div>
      <div class="v47-field"><label for="team-post">岗位</label><select id="team-post">${opts(keys, selected?.post, (k) => ROLE_LABELS[k])}</select></div>
      <div class="v47-field"><label for="team-retro">复盘编辑</label><select id="team-retro" ${roleDefault ? 'disabled title="项目经理与研发主管默认具有复盘权限"' : ''}>${opts(['0', '1'], roleDefault || selected?.retro ? '1' : '0', (v) => (v === '1' ? '允许' : '不允许'))}</select></div>
    </div></details>`
    : '';
  return `${heading ? '<h3 class="wf-group" id="member-heading">项目组成员</h3>' : ''}<div class="v47-form" id="team-fields">${fields}${settings}</div>
    <h3 class="wf-group">审核人配置</h3><div class="v47-form" id="reviewers">${reviewerFields(p, p.code ? effectiveType() : 'II')}</div>`;
}

// 以当前表单为草稿边界。切换成员保留岗位和复盘设置，取消或离开后自动丢弃。
const drafts = new WeakMap();
function draftFor(form) {
  if (!drafts.has(form))
    drafts.set(
      form,
      new Map(
        (form.closest('[data-creating]') ? standardTeam() : project().team || []).map((m) => [
          m.id,
          { ...m },
        ]),
      ),
    );
  return drafts.get(form);
}

function readTeam(form) {
  const draft = draftFor(form);
  const members = new Map();
  const add = (id, role, primary) => {
    const previous = draft.get(id);
    if (!members.has(id))
      members.set(id, {
        ...previous,
        id,
        post: previous?.post || profile(id).post || profile(id).role,
        roles: [],
        primary: [],
        retro: !!previous?.retro,
      });
    const m = members.get(id);
    m.roles.push(role);
    if (primary) m.primary.push(role);
  };
  add(uid(), 'project', draft.get(uid())?.primary?.includes('project'));
  for (const input of form.querySelectorAll('[data-assign]:checked')) {
    const role = input.dataset.assign;
    add(input.value, role, input.closest('.team-option').querySelector('[data-primary]').checked);
  }
  // 保留项目原有成员和兼任角色的顺序，确保默认办理身份不随保存发生变化。
  const result = [];
  for (const [id, old] of draft) {
    const m = members.get(id);
    if (!m) continue;
    m.roles = [
      ...old.roles.filter((k) => m.roles.includes(k)),
      ...m.roles.filter((k) => !old.roles.includes(k)),
    ];
    result.push(m);
    members.delete(id);
  }
  return [...result, ...members.values()];
}

function eligibleRole(id, key, team) {
  const person = profile(id);
  if (person.disabled || id === 'admin') return;
  const allowed = reviewerRoles(key);
  const assigned = team.find((m) => m.id === id)?.roles || [];
  const post = person.post || person.role;
  return (
    assigned.find((role) => allowed.includes(role)) || (allowed.includes(post) ? post : undefined)
  );
}

export function reviewerFields(p, type) {
  const applicable = new Set(requiredReviewerKeys(type, p.flowCuts));
  return PROJECT_REVIEWER_KEYS.map(k => {
    const enabled = applicable.has(k);
    const ids = ACCOUNTS.map(a=>a.username).filter(id=>eligibleRole(id,k,p.team||[]));
    const saved = p.reviewers?.[k] || '';
    return '<div class="v47-field"><label for="review-'+esc(k)+'">'+esc(labels[k]||k)+'审核'+(!enabled?' <span class="mini-note">（不涉及）</span>':'')+'</label><select id="review-'+esc(k)+'" data-reviewer="'+esc(k)+'" '+(!enabled?'disabled':'')+'><option value="">'+(enabled?'待补配':'无需审核')+'</option>'+opts(ids,saved,id=>nameOf(id)+' · '+id)+'</select></div>';
  }).join('');
}

const readReviewers = (root) =>
  Object.fromEntries(
    [...root.querySelectorAll('#reviewers [data-reviewer]')].map((c) => [
      c.dataset.reviewer,
      c.value,
    ]),
  );

// 自动勾选仅在本次草稿内跟随审核节点，不能取消用户手动分配的角色。
function syncReviewers(form, changed) {
  const root = form.closest('.wf-basic');
  const team = readTeam(form);
  const required = new Set();
  for (const field of root.querySelectorAll('#reviewers [data-reviewer]')) {
    if (field.disabled || !field.value) continue;
    const role = eligibleRole(field.value, field.dataset.reviewer, team);
    const input =
      role && form.querySelector(`[data-assign="${role}"][value="${CSS.escape(field.value)}"]`);
    if (!input || input === changed) {
      field.value = '';
      continue;
    }
    required.add(input);
    if (!input.checked) {
      input.checked = true;
      input.dataset.fromReview = '';
      input.closest('.team-option').querySelector('[data-primary]').disabled = false;
    }
  }
  for (const input of form.querySelectorAll('[data-from-review]')) {
    if (required.has(input)) continue;
    delete input.dataset.fromReview;
    const primary = input.closest('.team-option').querySelector('[data-primary]');
    if (!primary.checked) {
      input.checked = false;
      primary.disabled = true;
    }
  }
}

export function teamAction(t) {
  const root = t.closest('.wf-basic');
  if (!root) return;
  const creating = root.hasAttribute('data-creating');
  if (creating ? state.user.role !== 'project' : !manager() || (!state.editBasic && !root.hasAttribute('data-member-editor'))) return;
  const form = root.querySelector('#team-fields');
  const defaults = creating ? defaultApprovers() : project().reviewers;
  if (!form) return;
  const picker = t.closest('[data-picker]');
  if (picker) {
    const primary = t.closest('.team-option').querySelector('[data-primary]');
    if (t.hasAttribute('data-assign')) {
      primary.disabled = !t.checked;
      if (!t.checked) primary.checked = false;
    } else if (t.checked) {
      for (const c of picker.querySelectorAll('[data-primary]')) if (c !== t) c.checked = false;
    }
  }
  const assignmentChanged = t.hasAttribute('data-assign');
  if (assignmentChanged) delete t.dataset.fromReview;
  const typeChanged = t.hasAttribute('data-project-type');
  if (typeChanged) {
    root.querySelector('#reviewers').innerHTML = reviewerFields(
      { team: readTeam(form), flowCuts: creating ? undefined : project().flowCuts, reviewers: { ...defaults, ...readReviewers(root) } },
      t.value,
    );
  }
  if (assignmentChanged || typeChanged || t.hasAttribute('data-reviewer'))
    syncReviewers(form, assignmentChanged && !t.checked ? t : null);
  const people = form.querySelector('#team-person');
  const post = form.querySelector('#team-post');
  const retro = form.querySelector('#team-retro');
  const draft = draftFor(form);
  const team = readTeam(form);
  if (picker || typeChanged || t.hasAttribute('data-reviewer')) {
    for (const field of form.querySelectorAll('[data-picker]')) {
      const names = assignment(team, field.dataset.picker);
      field.querySelector('summary span').textContent = names || '请选择人员';
    }
    people.innerHTML = memberOptions(team, people.value);
  }
  const member = team.find((m) => m.id === people.value);
  if (member) {
    const roleDefault = defaultRetroAccess(member.roles);
    if (t === post || (t === retro && !roleDefault)) {
      draft.set(member.id, {
        ...member, post: post.value,
        retro: t === retro && !roleDefault ? retro.value === '1' : member.retro,
      });
    } else {
      post.value = member.post;
    }
    // Display inherited permissions without persisting them as separate manual grants.
    retro.disabled = roleDefault;
    retro.title = roleDefault ? '项目经理与研发主管默认具有复盘权限' : '';
    retro.value = roleDefault || draft.get(member.id)?.retro ? '1' : '0';
  }
  if (!creating && t !== people) state.basicDirty = true;
  if (assignmentChanged)
    root.querySelector('#reviewers').innerHTML = reviewerFields(
      { team, flowCuts: creating ? undefined : project().flowCuts, reviewers: { ...defaults, ...readReviewers(root) } },
      root.querySelector('[data-project-type]').value,
    );
}

export function bindTeamPickers() {
  document.addEventListener('click', (e) => {
    const open = document.querySelector('.team-picker[open]');
    if (open && !open.contains(e.target)) open.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.team-picker[open]');
    if (open) {
      open.open = false;
      open.querySelector('summary').focus();
    }
  });
}

export function projectAssignments(root) {
  return {
    team: readTeam(root.querySelector('#team-fields')),
    reviewers: readReviewers(root),
    tags: [...new Set([...(!root.hasAttribute('data-creating') ? (project().tags || []).filter((t) => !settings().tags.includes(t)) : []), ...[...root.querySelectorAll('[data-tag]:checked')].map((e) => e.dataset.tag)])],
  };
}

export function saveBasic() {
  if (!manager()) return;
  const root = document.querySelector('#appView .wf-basic');
  const memberEditor = root?.hasAttribute('data-member-editor');
  if (!root || (!state.editBasic && !memberEditor)) return;
  const values = memberEditor ? {} : readProjectForm(root);
  const { team, reviewers, tags } = projectAssignments(root);
  const p = project(),
    type = root.querySelector('[data-project-type]').value;
  const warn = (s) => showToast(s, 'warn');
  if (!memberEditor && (!values.start || !values.end || values.start > values.end)) return warn('请检查起止日期');
  if (
    root.querySelector(':required:invalid') ||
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
    reviewers: { ...p.reviewers, ...reviewers },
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
  const previousTeam = structuredClone(p.team || []);
  Object.assign(p, next, {
    ...(memberEditor ? {} : { period: values.start + ' — ' + values.end, goal: values.softwareDescription, tags }),
  });
  getFlow().designType = type;
  reconcileTeam(p, previousTeam);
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
  showToast(memberEditor ? '项目分工已保存' : '项目基础信息已保存');
}
function journal(p) {
  const logs = (p.journal || []).filter((j) => j.kind !== '个人标记' || j.actor === uid());
  return `<section class="card card-pad wf-journal">${roles().includes('rdManager') ? '<div class="wf-wrap"><input class="input" id="annotation" placeholder="输入批注或个人标记"><button class="btn" data-wf="note">公开批注</button><button class="btn" data-wf="private">个人标记</button></div>' : ''}
 ${(p.tags || []).map((t) => `<span class="tag blue">${esc(t)}</span>`).join('')}
 ${logs.map((j) => `<div class="wf-log"><span class="tag">${esc(j.kind)}</span> <strong>${esc(j.action)}</strong> · ${esc(nameOf(j.actor))} · ${ROLE_LABELS[j.role] || ''} · ${esc(j.version)} <small>${esc(j.at)}</small><p>${esc(j.detail)}</p></div>`).join('') || '<p>暂无项目记录</p>'}</section>`;
}
export function newProjectForm() {
  return projectForm({ team: standardTeam(), reviewers: defaultApprovers() }, true, true);
}
function projectForm(p, edit, creating = false) {
  const fields = renderProjectFormFields(p, edit);
  const form = card('项目基础信息', fields + teamFields(p, edit));
  return `<fieldset class="wf-basic" ${creating ? 'data-creating' : ''} ${edit ? '' : 'disabled'}>${form}</fieldset>`;
}
function basicForm(p, edit) {
  const actions = edit
    ? '<button class="btn" data-wf="basic">取消</button><button class="btn primary" data-v47="save-basic">保存项目基本信息</button>'
    : '<button class="btn primary" data-wf="edit-basic">编辑项目基本信息</button>';
  const foot = manager() ? `<div class="form-foot project-form-actions">${actions}</div>` : '';
  return renderApprovalBar('planning') + projectForm(p, edit) + foot;
}
function renderProjectBasic() {
  const p = project(),
    edit = state.editBasic && manager(),
    log = state.basicTab === 'log';
  const tabs = `<div class="seg-tabs">
    <button class="seg-tab ${log ? '' : 'active'}" data-wf="basic">基本信息</button>
    <button class="seg-tab ${log ? 'active' : ''}" data-wf="log">项目日志</button>
  </div>`;
  return renderProjectShell(tabs + (log ? journal(p) : basicForm(p, edit)));
}
App.renderProjectBasic = renderProjectBasic;
