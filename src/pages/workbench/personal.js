import { esc } from '../../core/dom.js';
import { commonHead } from '../../components/shell.js';
import { approvalRequests } from '../../store/lifecycle.js';
import { state } from '../../store/state.js';
import { projects } from '../../data/projects.js';
import { visibleEntries, uid, visible, approvalRole } from '../../features/scope.js';
import { personalRows } from '../../features/schedule.js';
import { timing } from '../../domain/schedule.js';
import { options, btn, taskStamp } from '../project/plans.js';
export function preference(key, fallback = null, value) {
  const k = 'rd-personal:' + uid() + ':' + key;
  if (value !== undefined) {
    localStorage.setItem(k, JSON.stringify(value));
    return value;
  }
  try {
    return JSON.parse(localStorage.getItem(k)) ?? fallback;
  } catch {
    return fallback;
  }
}
const go = (t, caption = '去办理') =>
  `<button class="op" data-wf="go-task" data-stamp="${esc(taskStamp(t))}" data-pid="${esc(t.id)}" data-key="${esc(t.key)}">${caption}</button>`;
export function personalWidgets() {
  const entries = visibleEntries(),
    all = personalRows(),
    tasks = all.filter((t) => !t.done);
  const read = preference('read', []);
  const msgs = entries
    .flatMap(([id, p]) =>
      Object.values(p.messages || {})
        .filter((m) => m.to === uid() && !m.failed)
        .map((m) => ({ ...m, pid: id, project: p.name })),
    )
    .reverse();
  const memos = preference('memos', []);
  const notices = msgs
    .map((m) => {
      const task = tasks.find((t) => t.id === m.pid && t.key === m.key);
      return `<div class="mini-list-row"><div class="grow"><strong>${esc(m.kind)} · ${esc(m.title)}</strong><small>${esc(m.project)}${m.version && !m.project.includes(m.version) ? ' · ' + esc(m.version) : ''}<br>${task?.end || m.end ? '截止 ' : '通知时间 '}${esc(String(task?.end || m.end || m.at).replace('T', ' '))}</small></div><div class="wf-notice-actions">${task ? go(task) : ''}${read.includes(m.pid + m.id) ? '已读' : btn('read', '标为已读', m.pid + m.id, 'op')}</div></div>`;
    })
    .join('');
  return {
    notices: `<div class="wf-scroll">${notices || '<div class="wf-empty">暂无项目通知</div>'}</div>`,
    projects:
      entries
        .map(
          ([id, p]) =>
            `<div class="mini-list-row"><div class="grow"><strong>${esc(p.name)}</strong><small>${esc(p.owner)} · ${esc(p.status)} · ${p.progress}%</small></div><button class="op" data-action="open-project" data-project="${id}">进入项目</button></div>`,
        )
        .join('') || '<div class="wf-empty">暂无项目</div>',
    summary: `<div class="compact-metrics">${[
      ['可见项目', entries.length],
      ['待办任务', tasks.length],
      ['已完成', all.length - tasks.length],
    ]
      .map(([n, x]) => `<div class="compact-metric"><span>${n}</span><b>${x}</b></div>`)
      .join(
        '',
      )}</div><button class="op" data-action="workbench-tab" data-tab="tasks">查看我的任务 →</button>`,
    todo: `<div class="wf-wrap"><input class="input" id="memo" aria-label="个人备忘" placeholder="添加个人备忘"><input class="input" id="reminder" type="datetime-local" aria-label="提醒时间">${btn('memo', '添加')}</div>${memos.map((m, i) => `<div class="mini-list-row"><div class="grow">${esc(m.text)}<small>${!m.done && new Date(m.time) <= new Date() ? '到期提醒 · ' : ''}${esc(m.time)}</small></div>${m.done ? '已完成' : btn('memo-done', '完成', i, 'op')}</div>`).join('')}`,
  };
}
export function personalTable(mode = 'tasks') {
  const calendar = mode === 'calendar',
    flows = mode === 'flows';
  if (flows)
    return `<section class="page">${commonHead()}<div class="card card-pad"><h3>本人发起及处理历史</h3>${
      approvalRequests
        .filter(
          (r) =>
            visible(projects[r.projectId]) &&
            (approvalRole(r) ||
              r.author === uid() ||
              r.decisions.some((d) => d.user === state.user.name)),
        )
        .reverse()
        .map(
          (r) =>
            `<details class="wf-log"><summary>${esc(projects[r.projectId].name)} · ${esc(r.deliverable.title)} · ${esc(r.status)}</summary>${esc(r.submitter)} ${esc(r.submittedAt)} ${r.decisions.map((d) => esc(d.user + ' ' + d.at + ' ' + d.comment)).join(' / ')}</details>`,
        )
        .join('') || '暂无记录'
    }</div></section>`;
  const rows = personalRows(calendar),
    f = calendar ? {} : state.personalFilters || {};
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const monday = new Date(start);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const deadline = (t) => (t.end ? +new Date(t.end) : Infinity);
  const status = (t) =>
    t.done ? '已完成' : !t.active ? '未激活' : t.started ? '进行中' : '待开始';
  const filtered = rows.filter(
    (t) =>
      (!f.role || f.role === t.roleText) &&
      (!f.type || f.type === (t.approval ? '审批' : t.custom ? '临时任务' : '流程任务')) &&
      (!f.filter ||
        f.filter === status(t) ||
        timing(t).startsWith(f.filter) ||
        (f.filter === '今日' && deadline(t) >= +start && deadline(t) < +start + 86400000) ||
        (f.filter === '本周' &&
          deadline(t) < +monday + 604800000 &&
          (deadline(t) >= +monday || !t.done))),
  );
  filtered.sort(
    (a, b) =>
      (f.sort === '截止时间' ? 0 : Number(!!a.done) - Number(!!b.done)) ||
      deadline(a) - deadline(b),
  );
  const select = (key, list) =>
    `<select class="input" aria-label="${{ filter: '任务状态或时间', role: '角色', type: '任务类型', sort: '排序方式' }[key]}" data-personal="${key}">${options(
      list.map((v, i) => (i ? v : '')),
      f[key],
      (v) => v || list[0],
    )}</select>`;
  return `<section class="page">${calendar ? '' : commonHead()}<div class="card card-pad wf-personal"><div class="wf-wrap"><strong>${calendar ? '个人计划日历' : '我的任务'} · ${filtered.length}</strong>${calendar ? '' : select('filter', ['全览', '今日', '本周', '待开始', '进行中', '即将逾期', '逾期', '已完成']) + select('role', ['全部角色', ...new Set(rows.map((t) => t.roleText))]) + select('type', ['全部类型', '审批', '临时任务', '流程任务']) + select('sort', ['未完成优先', '截止时间'])}<span class="mini-note">工作日为周一至周五</span></div>
 ${filtered.length ? '<div class="wf-task-head"><span>任务 / 项目</span><span>办理角色</span><span>进度与时效</span><span>时间与详情</span><span>操作</span></div>' : ''}
 ${filtered.map((t) => `<div class="wf-log wf-task"><div><strong>${esc(t.title)}</strong><p>${t.approval ? '审批' : t.custom ? '临时任务' : '流程任务'} · ${esc(t.project)}${t.version && !t.project.includes(t.version) ? ' · ' + esc(t.version) : ''}</p></div><span class="tag blue">${esc(t.roleText)}</span><div>${status(t)}<small class="${timing(t).startsWith('逾期') ? 'wf-late' : ''}">${t.end && !t.done ? timing(t) : ''}</small></div><details><summary>${t.end ? '截止 ' + esc(t.end.replace('T', ' ')) : '任务详情'}</summary>${t.start ? '计划开始 ' + esc(t.start.replace('T', ' ')) + '<br>' : ''}${esc(t.wait ? '等待 ' + t.wait : t.result || t.output || '暂无结果')}</details>${t.active ? go(t) : t.done && !t.approval ? go(t, '查看结果') : ''}</div>`).join('') || `<div class="wf-empty">${rows.length ? '没有符合筛选条件的任务' : calendar ? '暂无计划安排' : '暂无已指派任务'}${rows.length && !calendar ? btn('reset-personal', '重置筛选', '', 'op') : ''}</div>`}</div></section>`;
}
