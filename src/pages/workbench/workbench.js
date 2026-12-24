import { visibleEntries, nameOf, settings } from '../../features/scope.js';
import { personalRows } from '../../features/schedule.js';
import { personalWidgets, personalTable, go, preference } from './personal.js';
/** 个人工作台：仪表盘、任务、流程、日历、联系人与文档。 */
import { App } from '../../core/app.js';
import { currentUser } from '../../core/auth.js';
import { closeDrawer, openDrawer } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
import { commonHead } from '../../components/shell.js';
import { card, dataTable } from '../../components/ui.js';
import { esc, tag } from '../../core/dom.js';
import { rolePolicy, widgetMeta } from '../../data/roles.js';
import { currentLayout } from '../../store/layout.js';
import { state } from '../../store/state.js';
import { renderApprovalWidget } from '../../features/stage-approval.js';

/**
 * 桌面 12 列网格按顺序排卡片：放不下时上一张卡片补满本行，最后一张补满末行，
 * 保证每行左右对齐、没有空缺。返回 [卡片 id, 补满后的列数（不需要补时为 0）]。
 */
function fillRows(ids, sizes) {
  const span = (id) => Number((sizes[id] || 'span-4').replace('span-', ''));
  const rows = [];
  let used = 0;
  ids.forEach((id) => {
    const n = Math.min(span(id), 12);
    if (used + n > 12 && rows.length) {
      const last = rows[rows.length - 1];
      last[1] = last[2] + (12 - used);
      used = 0;
    }
    rows.push([id, 0, n]);
    used += n;
  });
  if (rows.length && used < 12) {
    const last = rows[rows.length - 1];
    last[1] = last[2] + (12 - used);
  }
  return rows.map(([id, fill]) => [id, fill]);
}

export function renderWorkbench() {
  const layout = state.editingLayout ? state.draftVisible : currentLayout();
  const allowed = rolePolicy[state.role];
  const ids = layout.filter((id) => allowed.includes(id));
  if (ids.includes('summary')) ids.splice(ids.indexOf('summary'), 1), ids.unshift('summary');
  ids.splice(ids.includes('summary')?1:0,0,'focus');
  const development =
    state.role === 'project'
      ? visibleEntries().flatMap(([, p]) =>
          (p.plan?.rows || [])
            .filter((t) => !t.invalid)
            .map((t) => ({ ...t, project: p.name + ' · ' + nameOf(t.owner) })),
        )
      : personalRows(true);
  const today=new Date();today.setHours(0,0,0,0);const weekEnd=new Date(today);weekEnd.setDate(today.getDate()+7-(today.getDay()+6)%7);
  const todayTasks=personalRows(true).filter(t=>!t.done&&!t.invalid&&t.active&&(t.start?new Date(t.start)<new Date(+today+86400000):true));
  const focusProjects=visibleEntries().filter(([,p])=>!['已完成','已结项'].includes(p.status)&&(p.status==='已延期'||new Date(p.end)<weekEnd||p.tags?.includes('重点')));
  const focus=focusProjects.map(([id,p])=>`<div class="mini-list-row"><div class="grow"><strong>${esc(p.name)}</strong><small>${esc(p.status)} · 截止 ${esc(p.end)}</small></div><button class="op" data-action="open-project" data-project="${esc(id)}">进入</button></div>`).join('')||'<div class="wf-empty">暂无重点项目</div>';
  const widgets = {
    focus: `<div class="wf-widget-content">${focus}</div>`,
    activity: `<div class="activity"><div class="activity-item" data-sample-projects="thermal"><i class="mini-avatar">赵</i><p><b>赵敏</b> 在需求评审中@你：请补充能耗数据边界说明<small>10分钟前 · 智能温控平台 V2.6</small></p></div><div class="activity-item" data-sample-projects="cloud"><i class="mini-avatar">孙</i><p><b>孙宁</b> 更新了缺陷 DFT-0198 的修复状态<small>1小时前 · 设备云平台 3.0</small></p></div><div class="activity-item" data-sample-projects="thermal"><i class="mini-avatar">系</i><p>《软件规格书》已生成新版本 V1.3<small>昨日 18:20 · 智能温控平台 V2.6</small></p></div></div>`,
    requirements: `<div class="chart-area"><div class="bar-row"><span>原始需求</span><div class="track"><div class="fill" style="width:100%;background:var(--chart-blue-light)"></div></div><b>8</b></div><div class="bar-row"><span>评审中</span><div class="track"><div class="fill" style="width:62%;background:var(--brand-accent)"></div></div><b>5</b></div><div class="bar-row"><span>已通过</span><div class="track"><div class="fill" style="width:42%;background:var(--success)"></div></div><b>3</b></div></div>`,
    development:
      development
        .filter((t) => t.stage === 'development' && !t.done)
        .map(
          (t) =>
            `<div class="mini-list"><div class="mini-list-row"><div class="grow"><strong>${esc(t.title)}</strong><small>${esc(t.project)} · ${esc(t.end?.replace('T', ' ') || '待排期')}</small></div>${tag(t.active ? '已指派' : '未激活', t.active ? 'blue' : 'gray')}</div></div>`,
        )
        .join('') || '<div class="wf-empty">暂无开发任务</div>',
    testing: `<div class="compact-metrics"><div class="compact-metric"><span>用例总数</span><b>128</b></div><div class="compact-metric"><span>执行率</span><b>82%</b></div><div class="compact-metric"><span>通过率</span><b class="up">91%</b></div><div class="compact-metric"><span>未关闭缺陷</span><b class="down">12</b></div></div>`,
    approvals: renderApprovalWidget(),
    risks: `<div class="mini-list"><div class="mini-list-row" data-sample-projects="thermal"><i class="mini-avatar" style="background:var(--danger-soft);color:var(--danger)">!</i><div class="grow"><strong>整机联调环境交付延期</strong><small>智能温控 · 责任人：王凯 · 预计影响发布</small></div>${tag('极高', 'red')}</div><div class="mini-list-row" data-sample-projects="thermal"><i class="mini-avatar" style="background:var(--warning-soft);color:var(--warning)">!</i><div class="grow"><strong>测试资源与其他重点项目冲突</strong><small>智能温控 · 责任人：赵敏</small></div>${tag('高', 'orange')}</div></div>`,
    team: `<div class="people-bars"><div class="people-bar"><span>开发团队</span><div class="bar"><i style="width:84%;background:var(--chart-blue-light)"></i></div><b>84%</b></div><div class="people-bar"><span>测试团队</span><div class="bar"><i style="width:112%;background:var(--brand-accent)"></i></div><b class="down">112%</b></div><div class="people-bar"><span>产品团队</span><div class="bar"><i style="width:68%;background:var(--success)"></i></div><b>68%</b></div></div>`,
  };
  for (const [id, body] of Object.entries(personalWidgets()))
    widgets[id] = `<div class="wf-widget-content">${id==='todo'&&todayTasks.length?'<div class="todo-tasks-heading">今日任务</div>'+todayTasks.map(t=>`<div class="mini-list-row"><div class="grow"><strong>${esc(t.title)}</strong><small>${esc(t.project)}</small></div>${t.active?go(t):''}</div>`).join('')+'<div class="todo-tasks-heading">个人待办</div>':''}${body}</div>`;
  const sizes = {
    notices: 'span-4',
    summary: 'span-12',
    focus: 'span-12',
    todo: 'span-4',
    activity: 'span-4',
    projects: 'span-4',
    requirements: 'span-4',
    development: 'span-4',
    testing: 'span-4',
    approvals: 'span-4',
    risks: ids.includes('team') ? 'span-4' : 'span-6',
    team: 'span-4',
  };
  return `<section class="page">${commonHead(
    '个人工作台',
    '我的研发工作台',
    '聚合个人待办、项目进展、审批流程与研发质量数据。',
    `<button class="btn ${state.editingLayout ? 'warning' : ''}" data-action="toggle-layout">${state.editingLayout ? '完成编辑' : '⌘ 自定义布局'}</button>`,
  )}<div class="dashboard-grid ${state.editingLayout ? 'editing-layout' : ''}" id="dashboardGrid">${fillRows(
    ids,
    sizes,
  )
    .map(([id, fill]) =>
      card(id==='focus'?'本周 / 今日重点关注':widgetMeta[id][0], widgets[id], {
        as: 'article',
        className: `widget ${sizes[id]}`,
        attrs: {
          'data-widget': id==='focus'?undefined:id,
          'data-fill': fill || undefined,
          draggable: id!=='focus'&&state.editingLayout,
        },
        header: { titleTag: 'span', titleClass: 'card-title' },
        actions: id==='focus'?'':(id === 'todo' ? '<button class="btn" data-wf="memo">添加</button>' : '') + '<span class="widget-grip"> ⋮⋮</span>',
      }),
    )
    .join('')}</div></section>`;
}

export const renderTasks = () => personalTable();
function calendarStorageKey() {
  return 'rd-calendar-' + currentUser()?.username;
}

function calendarEntries() {
  try {
    return JSON.parse(localStorage.getItem(calendarStorageKey())) || {};
  } catch {
    return {};
  }
}

export function openCalendarDay(date) {
  openDrawer(
    '新建日程',
    `<form id="calendarEntryForm" class="form-grid">
      <div class="field"><label for="calendarEntryDate">日期</label><input id="calendarEntryDate" type="date" value="${esc(date)}" readonly></div>
      <div class="field"><label for="calendarEntryTime">时间</label><input id="calendarEntryTime" name="time" type="time"></div>
      <div class="field wide"><label for="calendarEntryTitle">日程名称</label><input id="calendarEntryTitle" name="title" required></div>
    </form>`,
    '<button class="btn" data-action="close-drawer">取消</button><button class="btn primary" type="submit" form="calendarEntryForm">保存</button>',
  );
  const form = document.getElementById('calendarEntryForm');
  const title = form.elements.title;
  title.addEventListener('input', () => title.setCustomValidity(''));
  title.focus();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = title.value.trim();
    if (!value) {
      title.setCustomValidity('请输入日程名称');
      title.reportValidity();
      return;
    }
    const entries = calendarEntries();
    (entries[date] ??= []).push({ title: value, time: form.elements.time.value });
    localStorage.setItem(calendarStorageKey(), JSON.stringify(entries));
    closeDrawer();
    App.render();
    showToast('日程已创建');
  });
}

export function renderCalendar() {
  const days = ['一', '二', '三', '四', '五', '六', '日'];

  const entries = calendarEntries(),
    tasks = personalRows(true).filter((t) => t.end);
  const today = new Date();
  const keyFor = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  const shiftFor = (date) =>
    (Number(date.slice(0, 4)) - today.getFullYear()) * 12 +
    Number(date.slice(5, 7)) -
    1 -
    today.getMonth();
  const shifts = [...new Set(tasks.map((t) => shiftFor(t.end)))].sort((a, b) => a - b);
  // 首次打开时优先看本月。演示计划与当前月份错开时，定位到最近的任务月。
  if (state.calendarShift == null) {
    const current = Object.keys(entries).some((key) => shiftFor(key) === 0);
    const nearest = [...shifts].sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    state.calendarShift = current ? 0 : (nearest ?? 0);
  }
  const jump = shifts.length
    ? `<select class="input" id="task-month" aria-label="定位任务月份"><option value="">任务月份</option>${shifts
        .map((shift) => {
          const d = new Date(today.getFullYear(), today.getMonth() + shift, 1);
          return `<option value="${shift}">${d.getFullYear()} 年 ${d.getMonth() + 1} 月</option>`;
        })
        .join('')}</select>`
    : '';
  const month = new Date(today.getFullYear(), today.getMonth() + (state.calendarShift || 0), 1);
  const cells = Array.from({ length: 42 }, (_, i) => {
    const day = new Date(month);
    day.setDate(1 + i - ((month.getDay() + 6) % 7));
    const key = keyFor(day);
    const onDate = `<span class="event-date">${day.getMonth() + 1}/${day.getDate()}</span>`;
    const scheduled = tasks
      .filter((t) => t.end.slice(0, 10) === key)
      .map((t) => {
        const content = `${onDate}<strong>${t.done ? '✓ ' : ''}${esc(t.title)}</strong><span>${esc(t.project)}</span><small>${esc(t.end.slice(11, 16))} · ${esc(t.roleText)}</small>`;
        if (t.active || (t.done && !t.approval))
          return go(t, content, t.done ? 'event green' : 'event');
        return `<span class="event waiting">${content}</span>`;
      })
      .join('');
    const added = (entries[key] || [])
      .map((e) => `<span class="event">${onDate}${esc(e.title)} ${esc(e.time || '')}</span>`)
      .join('');
    return `<div class="day ${key === keyFor(today) ? 'today' : day.getMonth() !== month.getMonth() ? 'other-month' : ''}"><button type="button" class="day-num" data-action="calendar-day" data-date="${key}" aria-label="${key} 新建日程">${day.getDate()}</button>${scheduled}${added}</div>`;
  });
  const weeks = Array.from(
    { length: 6 },
    (_, i) => `<div class="calendar-week">${cells.slice(i * 7, i * 7 + 7).join('')}</div>`,
  ).join('');
  return `<section class="page">${commonHead('个人工作台', '我的日历', '')}
    <div class="toolbar calendar-controls">
      <button class="btn" aria-label="上个月" data-wf="month" data-key="-1">‹</button>
      <button class="btn" data-wf="month" data-key="0">今天</button>
      <button class="btn" aria-label="下个月" data-wf="month" data-key="1">›</button>
      <strong>${month.getFullYear()} 年 ${month.getMonth() + 1} 月</strong>${jump}
    </div>
    <div class="calendar">${days.map((d) => `<div class="weekday">周${d}</div>`).join('')}${weeks}</div>
  </section>`;
}

export function renderContacts() {
  const contacts = [
    ['王凯', '项目经理', 'blue', '软件一科', '10分钟前'],
    ['赵敏', '测试工程师', 'purple', '质量部', '1小时前'],
    ['孙宁', '研发工程师', 'green', '软件一科', '昨日'],
  ];
  const rows = contacts
    .map(
      ([name, role, tone, department, time]) => `
    <div class="contact">
      <i class="mini-avatar" aria-hidden="true">${esc(name[0])}</i>
      <div class="grow"><strong>${esc(name)} ${tag(role, tone)}</strong>
        <small>${esc(department)} · 最近协作：${esc(time)}</small></div>
      <button class="op" data-action="message">发起会话</button>
      <button class="op" data-action="assign">指派任务</button>
    </div>`,
    )
    .join('');
  return `<section class="page">${commonHead()}
    <div class="toolbar">
      <input class="input search-input" aria-label="搜索姓名、部门或工号" placeholder="搜索姓名、部门或工号">
      <button class="btn">仅看常用</button>
      <button class="btn push">导入组织架构</button>
    </div>${card('', rows, { as: 'div' })}
  </section>`;
}

export function renderMyDocs() {
  const labels = ['文档标题', '来源项目', '阶段', '收藏版本', '收藏时间', '标签', '操作'];
  const docs = [
    [
      '软件规格书',
      '智能温控平台 V2.6',
      '设计',
      'purple',
      'V1.3',
      '2026-08-08',
      '重点参考',
      'blue',
      'thermal',
    ],
    [
      '测试用例设计规范',
      '组织级公共文档',
      '测试',
      'green',
      'V2.0',
      '2026-08-01',
      '规范',
      'gray',
      '',
    ],
  ];
  const body = docs
    .map(
      ([title, project, stage, tone, version, date, label, color, id]) => `
    <tr${id ? ` data-sample-projects="${esc(id)}"` : ''}>
      <td class="link">${esc(title)}</td><td>${esc(project)}</td><td>${tag(stage, tone)}</td>
      <td>${esc(version)}</td><td>${esc(date)}</td><td>${(() => { const selected = preference('doc-tag:' + title, label); const labels = [...new Set([label, ...settings().tags])]; return '<select class="input" data-doc-tag="' + esc(title) + '" aria-label="文档标签"><option value="">无标签</option>' + labels.map(t => '<option value="' + esc(t) + '"' + (selected === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>'; })()}</td>
      <td><button class="op" data-action="open-doc" data-doc-title="${esc(title)}">打开快照</button><button class="op" data-action="download-favorite" data-doc-title="${esc(title)}" data-doc-version="${esc(version)}">下载</button><button class="op danger" data-action="remove-doc">取消收藏</button></td>
    </tr>`,
    )
    .join('');
  return `<section class="page">${commonHead()}
    <div class="toolbar">
      <input class="input search-input" aria-label="搜索收藏文档" placeholder="搜索收藏文档">
      <select class="input" aria-label="阶段"><option>全部阶段</option><option>需求</option><option>设计</option><option>测试</option></select>

    </div>${dataTable(labels, body, { wrapper: 'card table-wrap' })}
  </section>`;
}
