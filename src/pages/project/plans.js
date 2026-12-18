import { project, state } from '../../store/state.js';
import { projects } from '../../data/projects.js';
import { documentId } from '../../store/lifecycle.js';
import { App } from '../../core/app.js';
import { esc } from '../../core/dom.js';
import { ROLE_LABELS } from '../../domain/permissions.js';
import { STAGE_LABELS } from '../../domain/stages.js';
import { timing } from '../../domain/schedule.js';
import {
  manager,
  nameOf,
  now,
  logEvent,
  roles,
  candidates,
  visible,
} from '../../features/scope.js';
import { checkPlan, definitions, factsFor, send, personalRows } from '../../features/schedule.js';
import { closeModal, openModal } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
const label = (k) => STAGE_LABELS[k] || { closing: '结项阶段', custom: '临时任务' }[k] || k;
const status = (t) =>
  t.invalid
    ? '已失效'
    : t.done
      ? '已完成'
      : t.active
        ? t.started
          ? '进行中'
          : '待开始'
        : '未激活';
const date = (s) =>
  s === '既有记录' ? s : s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '—';
const warn = (s) => showToast(s, 'warn');
export const btn = (action, text, key = '', style = 'btn') =>
  `<button class="${style}" data-wf="${action}" data-key="${esc(key)}">${esc(text)}</button>`;
export const options = (arr, val, fn = (x) => x) =>
  arr
    .map(
      (k) =>
        `<option value="${esc(k)}" ${(Array.isArray(val) ? val.includes(k) : val === k) ? 'selected' : ''}>${esc(fn(k))}</option>`,
    )
    .join('');
const fields = [
  '节点',
  '任务名',
  '角色',
  '主责',
  '计划开始',
  '计划截止',
  '实际开始',
  '实际完成',
  '状态',
  '时效',
  '结果摘要',
];
export function gantt() {
  const rows = project().plan?.rows || [];
  if (!rows.length) return '<section class="card card-pad">待排期</section>';
  const a = Math.min(...rows.map((t) => +new Date(t.start))),
    b = Math.max(...rows.map((t) => +new Date(t.end)));
  return `<section class="card card-pad wf-timeline"><div class="card-head"><b>项目甘特图</b>${date(a)} — ${date(b)}</div>${rows.map((t) => `<div class="wf-gantt"><span>${esc(t.title)} · ${nameOf(t.owner)}</span><div class="track" title="${date(t.start)} — ${date(t.end)}"><div style="height:12px;border-radius:5px;background:${t.done ? '#159b7b' : t.active ? '#3478ed' : '#b9cce7'};margin-left:${(100 * (new Date(t.start) - a)) / (b - a || 1)}%;width:${Math.max(1, (100 * (new Date(t.end) - new Date(t.start))) / (b - a || 1))}%"></div></div><span>${status(t)}</span></div>`).join('')}</section>`;
}
export function plans() {
  const p = project(),
    manage = manager(),
    plan = p.plan,
    live = plan?.rows || [],
    draft = manage && !state.showLive && p.planDraft,
    rows = draft || live;
  const f = state.taskFilters || {};
  const props = { stage: '阶段', role: '角色', owner: '主责', status: '状态', time: '时效' };
  const value = (t, k) => (k === 'time' ? timing(t) : k === 'status' ? status(t) : t[k]);
  const filtered = rows.filter(
    (t) =>
      (!f.q || t.title.includes(f.q)) &&
      Object.keys(props).every((k) => !f[k] || value(t, k) === f[k]),
  );
  const filter = Object.entries(props)
    .map(
      ([k, n]) =>
        `<select class="input" data-filter="${k}"><option value="">全部${n}</option>${options([...new Set(rows.map((t) => value(t, k)))], f[k], (v) => (k === 'owner' ? nameOf(v) : k === 'role' ? ROLE_LABELS[v] : label(v)))}</select>`,
    )
    .join('');
  const summary = plan
    ? `第 ${plan.version} 版 · ${esc(plan.at)} 发布 · 已完成 ${live.filter((t) => t.done).length} / ${live.length}`
    : '尚未发布排期';
  const actions = manage
    ? `<div class="wf-wrap">${btn('generate', '生成计划')}${btn('new-task', '＋ 新建项目任务')}${btn('bulk', '批量指派')}${btn('draft', '保存草稿')}${p.planDraft && plan ? btn('live', draft ? '查看生效版' : '返回草稿') : ''}${btn('preview', '检查与发布', '', 'btn primary')}</div>`
    : '';
  const stamp = (v) => {
    if (!v || v === '既有记录') return v || '—';
    const d = new Date(v);
    if (!Number.isFinite(+d)) return esc(v);
    return `<time title="${date(v)}">${d.toLocaleDateString('sv-SE')}<small>${d.toTimeString().slice(0, 5)}</small></time>`;
  };
  const renderRow = (t) => {
    const info = t.result || (t.wait ? '等待 ' + t.wait : '—');
    const day = timing(t);
    const tone = t.invalid ? 'gray' : t.done ? 'green' : t.active ? 'blue' : 'gray';
    const ops =
      manage && !t.done && !t.invalid
        ? btn('edit-task', '调整 / 转派', t.key, 'op') +
          (!draft && !p.planDraft && t.active ? btn('urge', '催办', t.key, 'op') : '')
        : '';
    return `<tr>${[esc(label(t.stage)), `<strong class="wf-name">${esc(t.title)}</strong>`, esc(ROLE_LABELS[t.role]), esc(nameOf(t.owner)), ...[t.start, t.end, t.started, t.done].map(stamp), `<span class="tag ${tone}">${status(t)}</span>`, `<span class="${day.startsWith('逾期') ? 'down' : ''}">${esc(day)}</span>`, `<span class="wf-result" title="${esc(info)}">${esc(info)}</span>`].map((v) => `<td>${v}</td>`).join('')}<td><div class="wf-actions">${btn('task-info', '详情', t.key, 'op')}${ops}</div></td></tr>`;
  };
  return `<section class="req-list-panel wf-plans">
  <div class="wf-plan-head"><div><strong>${draft ? '计划草稿' : '项目计划'}</strong><small>${summary}</small></div>${actions}</div>
  <div class="wf-wrap wf-filters"><input class="input" data-filter="q" value="${esc(f.q)}" placeholder="搜索任务名称">${filter}${btn('reset-filter', '重置')}</div>
  <div class="req-list-table-wrap"><table class="req-table" data-list="plan"><thead><tr>${fields.map((n) => `<th>${n}</th>`).join('')}<th></th></tr></thead><tbody>${filtered.map(renderRow).join('') || `<tr><td colspan="12"><div class="wf-empty">${rows.length ? '没有匹配的任务' : manage ? '点击“生成计划”，按项目流程安排主责与时间' : '项目经理发布后将显示各阶段任务'}</div></td></tr>`}</tbody></table></div></section>`;
}
function draft(p) {
  state.showLive = false;
  return (p.planDraft ??= structuredClone(p.plan?.rows || []));
}
function editTask(t, rows, bulk) {
  const p = project(),
    rs = t.custom
      ? Object.keys(ROLE_LABELS).filter((k) => !['admin', 'observer'].includes(k))
      : t.key === 'design:软件规格书'
        ? ['product', 'developer']
        : t.key === 'release'
          ? ['project', 'rdManager']
          : [t.role];
  const multi = (key, caption, choices, values) =>
    `<label class="wf-wide">${caption}<div class="wf-wrap">${choices.map(([k, n]) => `<label><input type="checkbox" data-${key}="${esc(k)}" ${values?.includes(k) ? 'checked' : ''}>${esc(n)}</label>`).join('')}</div></label>`;
  openModal(
    'plan',
    bulk ? '批量指派' : '任务安排',
    `<div class="wf-form" data-owner-project="${state.projectId}">
 ${
   bulk
     ? multi(
         'batch',
         '选择同角色任务',
         rows.filter((x) => !x.done && !x.invalid).map((x) => [x.key, x.title]),
         [],
       )
     : `<label class="wf-wide">主题<input class="input" id="task-title" value="${esc(t.title)}" ${t.custom ? '' : 'readonly'}></label>`
 }
 <label>办理角色<select class="input" id="task-role">${options(rs, t.role, (r) => ROLE_LABELS[r])}</select></label><label>唯一主责<select class="input" id="task-owner"><option value="">请选择</option>${options(candidates(p, t.role), t.owner, nameOf)}</select></label>
 ${
   bulk
     ? ''
     : `<label>计划开始<input type="datetime-local" class="input" id="task-start" value="${esc(t.start)}"></label><label>计划截止<input type="datetime-local" class="input" id="task-end" value="${esc(t.end)}"></label>
 ${multi(
   'dep',
   '前置任务',
   rows.filter((x) => x.key !== t.key && !x.invalid).map((x) => [x.key, x.title]),
   t.deps,
 )}
 ${multi(
   'collab',
   '协作人',
   p.team.map((m) => [m.id, nameOf(m.id)]),
   t.collab,
 )}
 <label>工作说明及资料<input class="input" id="task-note" value="${esc(t.note)}"></label><label>交付要求<input class="input" id="task-output" value="${esc(t.output)}"></label>`
 }</div>`,
    btn(bulk ? 'save-bulk' : 'save-task', '保存草稿', t.key, 'btn primary'),
  );
}
function detail(t, rows) {
  return `<div class="wf-log"><p>${esc(t.title)} · ${ROLE_LABELS[t.role]} · ${nameOf(t.owner)}</p><p>前置 ${esc(t.deps?.map((k) => rows.find((x) => x.key === k)?.title).join('、') || '无')} 等待 ${esc(t.wait || '—')}</p><p>协作 ${t.collab?.map(nameOf).join('、') || '—'}</p><p>资料 ${esc(t.note)}</p><p>交付 ${esc(t.output)}</p><p>结果 ${esc(t.result || '—')} · ${esc(t.version || project()?.version)}</p>${(t.history || []).map((h) => `<p>${esc(h)}</p>`).join('')}</div>`;
}
const changes = (p, t) => {
  const x = p.plan?.rows.find((r) => r.key === t.key);
  const summary = (r) =>
    [
      nameOf(r.owner),
      ROLE_LABELS[r.role],
      r.start,
      r.end,
      r.deps.map((k) => p.planDraft.find((a) => a.key === k)?.title || k).join('、'),
      r.note,
      r.output,
      r.title,
      r.collab?.map(nameOf),
    ].join(' · ');
  return !x ? summary(t) : summary(x) === summary(t) ? '' : summary(x) + ' → ' + summary(t);
};
export function planAction(a, k) {
  const p = project(),
    rows = (manager() && !state.showLive && p.planDraft) || p.plan?.rows || [],
    t = rows.find((x) => x.key === k);
  if (a === 'reset-filter') {
    state.taskFilters = {};
    return App.render();
  }
  if (a === 'task-info' && t)
    return openModal('info', '任务详情', detail(t, rows), btn('dismiss', '关闭'));
  if (!manager()) return warn('仅本项目经理可管理计划');
  const val = (id) => document.getElementById('task-' + id)?.value?.trim() || '';
  const checked = (key) =>
    [...document.querySelectorAll('[data-' + key + ']:checked')].map((e) => e.dataset[key]);
  if (a === 'generate') {
    const old = draft(p),
      facts = factsFor(state.projectId);
    p.planDraft = definitions(state.projectId)
      .map((d) => ({
        ...d,
        start: p.start + 'T09:00',
        end: p.end + 'T18:00',
        ...old.find((x) => x.key === d.key),
        deps: d.deps,
        invalid: false,
        ...(facts[d.key]
          ? { done: old.find((x) => x.key === d.key)?.done || '既有记录', result: facts[d.key] }
          : {}),
      }))
      .concat(old.filter((x) => x.custom));
  } else if (a === 'new-task')
    return editTask(
      {
        custom: true,
        key: documentId('extra'),
        role: 'developer',
        start: p.start + 'T09:00',
        end: p.end + 'T18:00',
      },
      rows,
    );
  else if (a === 'edit-task' && t && !t.done) return editTask(t, rows);
  else if (a === 'bulk') {
    const first = rows.find((x) => !x.done);
    if (!first) return warn('请先生成计划');
    editTask({ ...first, custom: true }, rows, true);
    for (const c of document.querySelectorAll('[data-batch]'))
      c.disabled = rows.find((t) => t.key === c.dataset.batch)?.role !== first.role;
    return;
  } else if (a === 'save-task' || a === 'save-bulk') {
    if (
      !document.querySelector('#task-owner') ||
      !candidates(p, val('role')).includes(val('owner'))
    )
      return warn('请选择合格的主责人');
    const list = draft(p);
    if (a === 'save-bulk') {
      for (const x of list)
        if (!x.done && x.role === val('role') && checked('batch').includes(x.key))
          x.owner = val('owner');
    } else {
      const item = list.find((x) => x.key === k) || { key: k, custom: true, stage: 'custom' };
      if (item.done || !val('title')) return warn('请填写任务主题');
      Object.assign(item, {
        title: val('title'),
        role: val('role'),
        owner: val('owner'),
        deps: checked('dep'),
        collab: checked('collab'),
        start: val('start'),
        end: val('end'),
        note: val('note'),
        output: val('output'),
      });
      if (!list.includes(item)) list.push(item);
    }
    closeModal();
  } else if (a === 'urge' && t?.active && !t.done && !p.planDraft) {
    send(p, documentId('urge'), t.owner, t.title, t, '催办');
    showToast('已催办');
  } else if (a === 'live') state.showLive = !state.showLive;
  else if (a === 'draft') {
    draft(p);
    showToast('草稿已保存');
  } else if (['preview', 'publish'].includes(a)) {
    const list = draft(p);
    for (const item of list) {
      const live = p.plan?.rows.find((t) => t.key === item.key);
      if (!live) continue;
      if (live.done || live.invalid || (item.done && !live.done))
        Object.assign(item, structuredClone(live));
      else
        for (const k of ['active', 'started', 'activated', 'history', 'round', 'reschedule'])
          item[k] = live[k];
    }
    const err = checkPlan(p, list);
    if (err) return warn(err);
    if (a === 'preview')
      return openModal(
        'preview',
        '按人预览分工',
        `<div data-owner-project="${state.projectId}">${[...list]
          .sort((x, y) => x.owner.localeCompare(y.owner))
          .map(
            (x) =>
              `<div class="wf-log"><b>${nameOf(x.owner)} · ${ROLE_LABELS[x.role]}</b> ${esc(x.title)}<p>${esc(changes(p, x) || '无调整')}</p></div>`,
          )
          .join('')}</div>`,
        btn('publish', '确认发布', '', 'btn primary'),
      );
    const version = (p.plan?.version || 0) + 1;
    for (const x of list) {
      const change = changes(p, x),
        old = p.plan?.rows.find((r) => r.key === x.key);
      if (!change) continue;
      x.revision = version;
      if (old) {
        if (old.owner !== x.owner) {
          send(p, x.key + version, old.owner, x.title, x, '转派撤销');
          x.started = null;
        }
        if (old.end !== x.end) x.reschedule = false;
        (x.history ??= []).push(now() + ' ' + change);
      }
      if (!x.done) send(p, x.key + version, x.owner, x.title, x, old ? '计划调整' : '计划发布');
    }
    p.plan = { version, at: now(), rows: list };
    p.initialPlan ??= structuredClone(p.plan);
    delete p.planDraft;
    logEvent(p, '发布项目计划', '第 ' + version + ' 版');
    closeModal();
    showToast('计划已发布');
  }
  App.render();
}
export function goTask(el) {
  const { pid, key, wf } = el.dataset;
  const t = personalRows(true).find((t) => t.id === pid && t.key === key);
  const p = projects[pid];
  if (!t || !visible(p) || !roles(p).includes(t.role)) return warn('当前任务已转交或失效');
  const row = p.plan?.rows.find((r) => r.key === key);
  if (t.custom) {
    if (wf === 'finish' && row.active && !row.done) {
      const result = document.querySelector('#task-result')?.value.trim(),
        ref = document.querySelector('#task-ref')?.value.trim();
      if (!result || !ref) return warn('请填写完成说明及结果引用');
      Object.assign(row, {
        done: new Date().toISOString(),
        result: result + ' · ' + ref,
        active: false,
      });
      logEvent(p, '完成项目任务', row.title);
      closeModal();
      return App.render();
    }
    return openModal(
      'result',
      '项目任务',
      detail(t, p.plan.rows) +
        (t.active
          ? '<label>完成说明<input class="input" id="task-result"></label><label>结果引用<input class="input" id="task-ref"></label>'
          : ''),
      t.active
        ? `<button class="btn primary" data-wf="finish" data-pid="${pid}" data-key="${key}">提交结果</button>`
        : btn('dismiss', '关闭'),
    );
  }
  if (t.approval && !t.done) {
    const b = document.createElement('button');
    b.dataset.approvalAction = 'goto';
    b.dataset.id = key;
    document.body.append(b);
    b.click();
    b.remove();
    return;
  }
  if (row?.active) row.started ||= new Date().toISOString();
  state.projectId = pid;
  state.scopeId = pid;
  state.roleChoice = t.role;
  state.lifecycleStage = t.stage === 'systemTesting' ? 'testing' : t.stage;
  state.view = t.stage === 'planning' ? 'project-basic' : 'project-lifecycle';
  if (t.role === 'reviewer') {
    App.openReviewerTask(pid);
    return;
  }
  App.render();
  if (t.key === 'plan') document.querySelector('[data-design-page-action=open-test-plan]')?.click();
  if (t.key === 'system' || t.key === 'testing')
    document
      .querySelector('[data-testing-section="' + (t.key === 'system' ? 'system' : 'smoke') + '"]')
      ?.click();
}
