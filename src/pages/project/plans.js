import { dataTable, heading, row } from '../../components/ui.js';
import { project, state } from '../../store/state.js';
import { projects } from '../../data/projects.js';
import { documentId, getVersionAnchor } from '../../store/lifecycle.js';
import { App } from '../../core/app.js';
import { esc } from '../../core/dom.js';
import { ROLE_LABELS } from '../../domain/permissions.js';
import { STAGE_LABELS } from '../../domain/stages.js';
import { currentDesignRecord } from '../../domain/design.js';
import { timeline } from '../../domain/gantt.js';
import { timing } from '../../domain/schedule.js';
import {
  manager,
  uid,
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
function designPlanLast(rows) {
  const ordered = [...rows], index = ordered.findIndex(t => t.key === 'plan');
  if (index < 0) return ordered;
  const [plan] = ordered.splice(index, 1);
  const lastDesign = ordered.findLastIndex(t => t.stage === 'design');
  ordered.splice(lastDesign < 0 ? index : lastDesign + 1, 0, plan);
  return ordered;
}
export function gantt() {
  const p=project(), edit=manager();
  const { months, stages } = timeline(designPlanLast((edit&&p.planDraft)||p.plan?.rows||[]));
  if (!months.length) return '<section class="card card-pad">待排期</section>';
  const monthHead = months
    .map(
      ({ year, month }, i) =>
        `<th scope="colgroup" colspan="4">${!i || month === 1 ? year + '年' : ''}${month}月</th>`,
    )
    .join('');
  const weekHead = months
    .map(({ month, days }) =>
      [1, 2, 3, 4]
        .map(
          (w) =>
            `<th scope="col" title="${month}月${7 * w - 6}日至${w === 4 ? days : 7 * w}日">${w}周</th>`,
        )
        .join(''),
    )
    .join('');
  const short = (v) =>
    v.slice(months[0].year === months.at(-1).year ? 5 : 2, 10).replaceAll('-', '/');
  const body = [...stages]
    .map(([stage, items]) => {
      const group = `<th class="gantt-stage" scope="rowgroup" rowspan="${items.length}">${esc(label(stage))}</th>`;
      const lines = items
        .map(({ task: t, left, width }, index) => {
          const dates = left == null ? '待排期' : short(t.start) + ' – ' + short(t.end);
          const detail = esc(
            [t.title, nameOf(t.owner), date(t.start) + ' — ' + date(t.end), status(t)].join(' · '),
          );
          const draggable=edit&&!t.done&&!t.invalid;
          const bar =
            left == null
              ? ''
              : `<span class="gantt-bar ${draggable?'gantt-draggable':''}" style="left:${left}%;width:${width}%" ${draggable?'data-gantt-key="'+esc(t.key)+'" data-start="'+esc(t.start)+'" data-end="'+esc(t.end)+'" data-months="'+months.length+'"':''}>${draggable?'<i data-gantt-edge="start"></i><i data-gantt-edge="end"></i>':''}</span>`;
          return `<tr class="wf-gantt" data-state="${t.done ? 'done' : t.active ? 'active' : 'waiting'}" title="${detail}">
        ${index === 0 ? group : ''}
        <th scope="row" class="gantt-task"><strong>${esc(t.title)}</strong>
          <span>${esc(dates)} · ${esc(nameOf(t.owner))}</span><small>${status(t)}</small></th>
        <td colspan="${months.length * 4}"><div class="gantt-track">${bar}</div></td>
      </tr>`;
        })
        .join('');
      return `<tbody>${lines}</tbody>`;
    })
    .join('');
  return `<section class="card wf-timeline">${edit?'<div class="team-toolbar" style="padding:12px"><span class="mini-note">拖动任务条或两端调整日期；发布后通知主责。</span>'+(p.planDraft?'<span class="tag orange">未发布调整</span>':'')+btn('preview','检查与发布','','btn primary')+'<button hidden id="gantt-save" data-wf="gantt-save"></button></div>':''}<div class="gantt-scroll" tabindex="0" aria-label="项目甘特图" style="--months:${months.length}">
    <table aria-label="项目排期"><colgroup><col class="stage-col"><col class="task-col"></colgroup>${'<colgroup span="4"></colgroup>'.repeat(months.length)}
    <thead><tr><th class="gantt-stage" rowspan="2" scope="col">阶段</th><th class="gantt-task" rowspan="2" scope="col">任务 / 周期</th>${monthHead}</tr>
    <tr>${weekHead}</tr></thead>${body}</table></div></section>`;
}
export function plans() {
  const p = project(),
    manage = manager(),
    plan = p.plan,
    live = plan?.rows || [],
    draft = manage && !state.showLive && p.planDraft,
    rows = designPlanLast(draft || live);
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
        `<select class="input" aria-label="${n}" data-filter="${k}"><option value="">全部${n}</option>${options([...new Set(rows.map((t) => value(t, k)))], f[k], (v) => (k === 'owner' ? nameOf(v) : k === 'role' ? ROLE_LABELS[v] : label(v)))}</select>`,
    )
    .join('');
  const actions =
    manage && p.planDraft && state.showLive
      ? btn('live', '返回草稿', '', 'btn primary')
      : manage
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
      manage && !(p.planDraft && state.showLive) && !t.done && !t.invalid
        ? btn('edit-task', '调整 / 转派', t.key, 'op') +
          (!draft && !p.planDraft && t.active ? btn('urge', '催办', t.key, 'op') : '')
        : '';
    return row(
      [
        esc(label(t.stage)),
        `<strong class="wf-name">${esc(t.title)}</strong>`,
        esc(ROLE_LABELS[t.role]),
        esc(nameOf(t.owner)),
        ...[t.start, t.end, t.started, t.done].map(stamp),
        `<span class="tag ${tone}">${status(t)}</span>`,
        `<span class="${day.startsWith('逾期') ? 'down' : ''}">${esc(day)}</span>`,
        `<span class="wf-result" title="${esc(info)}">${esc(info)}</span>`,
        `<div class="wf-actions">${ops}</div>`,
      ],
      { 'data-plan-key': t.key, tabindex: -1 },
    );
  };
  const table = dataTable([...fields, ''], filtered.map(renderRow), {
    className: 'req-table',
    wrapper: 'req-list-table-wrap',
    list: 'plan',
    empty: `<div class="wf-empty">${rows.length ? '没有匹配的任务' : manage ? '点击“生成计划”，按项目流程安排主责与时间' : '项目经理发布后将显示各阶段任务'}</div>`,
  });
  return `<section class="req-list-panel wf-plans">
  ${actions ? '<div class="wf-plan-head">' + actions + '</div>' : ''}
  <div class="wf-wrap wf-filters"><input class="input" data-filter="q" aria-label="搜索任务名称" value="${esc(f.q)}" placeholder="搜索任务名称">${filter}${btn('reset-filter', '重置')}<span class="wf-count" aria-live="polite">共 ${filtered.length} 项</span></div>
  <div class="plan-error" role="alert" hidden></div>
  ${table}</section>`;
}
function draft(p) {
  state.showLive = false;
  return (p.planDraft ??= structuredClone(p.plan?.rows || []));
}
export function updateBatch() {
  const count = document.getElementById('batch-count');
  if (!count) return;
  const role = document.querySelector('#task-role').value;
  const rows = project().planDraft || project().plan?.rows || [];
  const boxes = [...document.querySelectorAll('[data-batch]')];
  for (const box of boxes) {
    box.disabled = !rows.some(
      (t) => !t.invalid && !t.done && t.key === box.dataset.batch && t.role === role,
    );
    if (box.disabled) box.checked = false;
    box.closest('label').hidden = box.disabled;
  }
  const picked = boxes.filter((b) => b.checked).length;
  count.textContent =
    '可指派 ' + boxes.filter((b) => !b.disabled).length + ' 项，已选 ' + picked + ' 项';
  document.querySelector('[data-wf=save-bulk]').disabled = !picked;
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
    `<fieldset class="wf-wide wf-checks"><legend>${caption}</legend>${key === 'batch' ? '<output id="batch-count" aria-live="polite"></output>' : ''}<div class="wf-wrap">${choices.map(([k, n]) => `<label><input type="checkbox" data-${key}="${esc(k)}" ${values?.includes(k) ? 'checked' : ''}>${esc(n)}</label>`).join('') || '<span class="wf-hint">暂无可选项</span>'}</div></fieldset>`;
  openModal(
    'plan',
    bulk ? '批量指派' : t.custom && !t.title ? '新建项目任务' : '任务安排',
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
    btn('dismiss', '取消') +
      btn(bulk ? 'save-bulk' : 'save-task', '保存草稿', t.key, 'btn primary'),
  );
}
const names = (keys, rows) =>
  keys?.map((k) => rows.find((x) => x.key === k)?.title || k).join('、') || '无';
const dateText = (value) => (value ? value.replace('T', ' ').slice(0, 16) : '—');
function detail(t, rows) {
  const fields = [
    ['办理角色', ROLE_LABELS[t.role]],
    ['主责人', nameOf(t.owner)],
    ['计划开始', dateText(t.start)],
    ['计划截止', dateText(t.end)],
    ['实际开始', date(t.started)],
    ['实际完成', date(t.done)],
    ['前置任务', names(t.deps, rows)],
    ['等待交接', t.wait || '无'],
    ['协作人', t.collab?.map(nameOf).join('、') || '无'],
    ['交付版本', t.version || project()?.version],
    ['工作说明及资料', t.note],
    ['交付要求', t.output],
    ['办理结果', t.result],
  ];
  return `<section class="wf-detail"><div><strong>${esc(t.title)}</strong> <span class="tag blue">${status(t)}</span></div>
  <dl>${fields.map(([label, value], i) => `<div class="${i >= 10 ? 'wf-wide' : ''}"><dt>${label}</dt><dd>${esc(value || '—')}</dd></div>`).join('')}</dl>
  ${
    t.history?.length
      ? `<h4>变更记录</h4>${[...t.history]
          .reverse()
          .map((h) => `<p>${esc(h)}</p>`)
          .join('')}`
      : ''
  }</section>`;
}
function changes(p, t) {
  const old = p.plan?.rows.find((r) => r.key === t.key);
  const desc = (x, rows) => [
    ['主责人', x.owner ? nameOf(x.owner) + '（' + x.owner + '）' : '未指派'],
    ['角色', ROLE_LABELS[x.role]],
    ['开始', dateText(x.start)],
    ['截止', dateText(x.end)],
    ['前置', names(x.deps, rows)],
    ['说明', x.note],
    ['交付', x.output],
    ['主题', x.title],
    ['协作', x.collab?.map((id) => nameOf(id) + '（' + id + '）').join('、') || '无'],
  ];
  const prev = old && desc(old, p.plan.rows);
  return desc(t, p.planDraft)
    .map(([k, v], i) =>
      prev
        ? v === prev[i][1]
          ? ''
          : k + ' ' + (prev[i][1] || '—') + ' → ' + (v || '—')
        : k + ' ' + (v || '—'),
    )
    .filter(Boolean)
    .join('；');
}
function preview(p, list) {
  const groups = new Map();
  for (const task of list.filter((x) => !x.invalid && !x.done)) {
    if (!groups.has(task.owner)) groups.set(task.owner, []);
    groups.get(task.owner).push(task);
  }
  return `<div class="wf-preview" data-owner-project="${state.projectId}">${
    Array.from(
      groups,
      ([id, tasks]) =>
        `<section><h4>${esc(nameOf(id))}<small>${tasks.length} 项</small></h4>${tasks
          .map((x) => {
            const old = p.plan?.rows.find((r) => r.key === x.key);
            const diff = changes(p, x);
            return `<div><strong>${esc(x.title)}</strong> · ${ROLE_LABELS[x.role]} <span class="tag ${!old ? 'green' : diff ? 'blue' : 'gray'}">${!old ? '新增' : diff ? '调整' : '不变'}</span><p>${dateText(x.start)} 至 ${dateText(x.end)} · 前置 ${esc(names(x.deps, list))} · 协作人：${esc(x.collab?.map(id => nameOf(id) + '（' + id + '）').join('、') || '无')}</p>${diff ? `<p class="wf-diff">${esc(diff)}</p>` : ''}</div>`;
          })
          .join('')}</section>`,
    ).join('') || '<p>暂无待分配任务</p>'
  }</div>`;
}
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
    [...document.querySelectorAll('#modalRoot [data-' + key + ']:checked')].map((e) => e.dataset[key]);
  if (state.showLive && p.planDraft && !['live','gantt-save'].includes(a)) return warn('请返回草稿后再调整或发布');
  if(a==='gantt-save'){const el=document.querySelector('#gantt-save'), item=draft(p).find(x=>x.key===el?.dataset.key);if(!item||item.done||item.invalid)return;item.start=el.dataset.start;item.end=el.dataset.end;showToast('计划草稿已调整，发布后生效');return App.render();}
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
  else if (a === 'edit-task' && t && !t.done && !t.invalid) return editTask(t, rows);
  else if (a === 'bulk') {
    const first = rows.find((x) => !x.done && !x.invalid);
    if (!first) return warn('请先生成计划');
    editTask({ ...first, custom: true }, rows, true);
    updateBatch();
    return;
  } else if (a === 'save-task' || a === 'save-bulk') {
    if (
      !document.querySelector('#task-owner') ||
      !candidates(p, val('role')).includes(val('owner'))
    )
      return warn('请选择合格的主责人');
    const selection = checked('batch');
    if (
      a === 'save-bulk' &&
      !rows.some(
        (x) => !x.invalid && !x.done && x.role === val('role') && selection.includes(x.key),
      )
    )
      return warn('请至少选择一项可指派的任务');
    const list = draft(p);
    if (a === 'save-bulk') {
      for (const x of list)
        if (!x.invalid && !x.done && x.role === val('role') && selection.includes(x.key))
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
    let problem;
    const err = checkPlan(p, list, (key) => (problem = key));
    if (err) {
      closeModal();
      state.taskFilters = {};
      App.render();
      const message = document.querySelector('.plan-error');
      if (message) {
        message.hidden = false;
        message.textContent = err;
      }
      const row = [...document.querySelectorAll('[data-plan-key]')].find(
        (el) => el.dataset.planKey === problem,
      );
      if (row) {
        row.setAttribute('aria-invalid', 'true');
        row.scrollIntoView({ block: 'center' });
        row.focus({ preventScroll: true });
      }
      return warn(err);
    }
    if (a === 'preview')
      return openModal(
        'preview',
        '按人预览分工',
        preview(p, list),
        btn('dismiss', '返回修改') + btn('publish', '确认发布', '', 'btn primary'),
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
      if (!x.done) { send(p, x.key + version, x.owner, x.title, x, old ? '计划调整' : '计划发布');
        for(const id of x.collab||[]) if(id!==x.owner)send(p,x.key+version,id,x.title,x,old?'协作计划调整':'协作计划发布'); }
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
export const taskStamp = (t) =>
  [uid(), t.role, t.round || 1, t.revision || 1, t.version || ''].join('|');
export function goTask(el) {
  const { pid, key, wf } = el.dataset;
  const t = personalRows().find((t) => t.id === pid && t.key === key);
  if (!t || el.dataset.stamp !== taskStamp(t)) return warn('任务已更新，请刷新列表后重试');
  const p = projects[pid];
  if (!visible(p) || !roles(p).includes(t.role)) return warn('当前任务已转交或失效');
  const row = p.plan?.rows.find((r) => r.key === key);
  if(t.preReview){state.projectId=pid;state.scopeId=pid;state.roleChoice=t.role;state.lifecycleStage=t.stage;state.view='project-lifecycle';if(t.stage==='design'){App.designInit();state.designCategory=t.docType;state.designQuery='';state.designStatusFilter='全部';state.designTestPlanOpen=false;}App.render();if(t.stage==='design')App.openDesignDrawer(t.recordId,'edit');else App.openRequirementDrawer(t.recordId,'edit');return;}
  if (t.collaborator) {
    state.projectId=pid;state.scopeId=pid;state.roleChoice=t.role;state.lifecycleStage=t.stage;state.view='project-lifecycle';App.render();
    return showToast('协作任务已打开；正式交付由主责提交');
  }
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
        ? `<button class="btn primary" data-wf="finish" data-stamp="${esc(taskStamp(t))}" data-pid="${pid}" data-key="${key}">提交结果</button>`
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
  state.basicTab = 'basic';
  state.editBasic = state.basicDirty = false;
  state.showLive = false;
  state.taskFilters = {};
  state.designTestPlanOpen = false;
  const category = key.startsWith('design:') ? key.slice(7) : '';
  if (category) {
    App.designInit();
    state.designQuery = '';
    state.designCategory = category;
    state.designStatusFilter = '全部';
  }
  state.lifecycleStage = t.stage === 'systemTesting' ? 'testing' : t.stage;
  state.view = t.stage === 'planning' ? 'project-basic' : 'project-lifecycle';
  if (t.role === 'reviewer') {
    App.openReviewerTask(pid);
    return;
  }
  App.render();
  if (category && t.done) {
    const rec = currentDesignRecord(
      (state.designRecords || []).filter(
        (r) =>
          ['评审通过', '已结束'].includes(r.status) &&
          (!/^V\d/i.test(t.result || '') || r.version === t.result),
      ),
      category,
    );
    const el =
      rec &&
      Array.from(document.querySelectorAll('tr[data-design-id]')).find(
        (x) => x.dataset.designId === rec.id,
      );
    if (el) el.click();
    else warn('未找到该任务对应的已通过版本，请核对文档记录');
  }
  if (t.key === 'plan') document.querySelector('[data-design-page-action=open-test-plan]')?.click();
  if (t.key === 'system' || t.key === 'testing')
    document
      .querySelector('[data-testing-section="' + (t.key === 'system' ? 'system' : (getVersionAnchor(pid).testReview?.source?.kind || getVersionAnchor(pid).testReview?.returnedKind || 'smoke')) + '"]')
      ?.click();
}

export function initGanttDrag(){
 let drag;
 document.addEventListener('pointerdown',e=>{const bar=e.target.closest('[data-gantt-key]');if(!bar||!manager())return;const rect=bar.closest('.gantt-track').getBoundingClientRect();drag={bar,x:e.clientX,w:rect.width,edge:e.target.dataset.ganttEdge||'move',start:bar.dataset.start,end:bar.dataset.end,left:parseFloat(bar.style.left),width:parseFloat(bar.style.width),months:+bar.dataset.months};e.preventDefault();bar.setPointerCapture?.(e.pointerId);});
 document.addEventListener('pointermove',e=>{if(!drag)return;const d=drag,pct=(e.clientX-d.x)/d.w*100;if(d.edge==='move')d.bar.style.left=d.left+pct+'%';else if(d.edge==='start'){d.bar.style.left=Math.min(d.left+d.width-.3,d.left+pct)+'%';d.bar.style.width=Math.max(.3,d.width-pct)+'%';}else d.bar.style.width=Math.max(.3,d.width+pct)+'%';});
 const shift=(v,n)=>{const date=new Date(v);date.setDate(date.getDate()+n);return date.toLocaleDateString('sv-SE')+'T'+date.toTimeString().slice(0,5);};
 document.addEventListener('pointerup',e=>{if(!drag)return;const d=drag;drag=null;const days=Math.round((e.clientX-d.x)/d.w*d.months*30);const start=d.edge==='end'?d.start:shift(d.start,days),end=d.edge==='start'?d.end:shift(d.end,days);d.bar.style.left=d.left+'%';d.bar.style.width=d.width+'%';if(!days)return;if(start>end)return warn('计划开始不能晚于截止日期');const save=document.querySelector('#gantt-save');if(save){Object.assign(save.dataset,{key:d.bar.dataset.ganttKey,start,end});save.click();}});
 document.addEventListener('pointercancel',()=>{if(drag){drag=null;App.render();}});
}
