import {personalRows} from '../../features/schedule.js'
import {personalWidgets,personalTable} from './personal.js'
/** 个人工作台：仪表盘、任务、流程、日历、联系人与文档。 */
import { App } from '../../core/app.js';
import { currentUser } from '../../core/auth.js';
import { closeDrawer, openDrawer } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
import { commonHead } from '../../components/shell.js';
import { esc, person, tag } from '../../core/dom.js';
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
  const active = state.view === 'dashboard' ? 'dashboard' : 'dashboard';
  const tabs = `<div class="workbench-tabs"><button class="${active === 'dashboard' ? 'active' : ''}" data-action="workbench-tab" data-tab="dashboard">顶部仪表盘</button><button data-action="workbench-tab" data-tab="tasks">我的任务</button><button data-action="workbench-tab" data-tab="flows">我的流程</button></div>`;
  const layout = state.editingLayout ? state.draftVisible : currentLayout();
  const allowed = rolePolicy[state.role];
  const ids = layout.filter((id) => allowed.includes(id));
  const widgets = {
    notices:'',
    summary: `<div class="compact-metrics"><div class="compact-metric"><span>参与项目</span><b>6</b></div><div class="compact-metric"><span>本周完成任务</span><b>18</b></div><div class="compact-metric"><span>待处理缺陷</span><b class="down">12</b></div><div class="compact-metric"><span>项目平均进度</span><b>72%</b></div></div>`,
    todo: '',
    activity: `<div class="activity"><div class="activity-item" data-sample-projects="thermal"><i class="mini-avatar">赵</i><p><b>赵敏</b> 在需求评审中@你：请补充能耗数据边界说明<small>10分钟前 · 智能温控平台 V2.6</small></p></div><div class="activity-item" data-sample-projects="cloud"><i class="mini-avatar">孙</i><p><b>孙宁</b> 更新了缺陷 DFT-0198 的修复状态<small>1小时前 · 设备云平台 3.0</small></p></div><div class="activity-item" data-sample-projects="thermal"><i class="mini-avatar">系</i><p>《软件规格书》已生成新版本 V1.3<small>昨日 18:20 · 智能温控平台 V2.6</small></p></div></div>`,
    projects: `<div class="mini-list"><div class="mini-list-row" data-sample-projects="thermal"><i class="mini-avatar">智</i><div class="grow"><strong>智能温控平台 V2.6</strong><small>项目经理：王凯 · 进度 72%</small></div>${tag('进行中', 'blue')}</div><div class="mini-list-row" data-sample-projects="cloud"><i class="mini-avatar">设</i><div class="grow"><strong>设备云平台 3.0</strong><small>参与成员 · 进度 61%</small></div>${tag('进行中', 'blue')}</div><div class="mini-list-row" data-sample-projects="gateway"><i class="mini-avatar">边</i><div class="grow"><strong>边缘计算网关适配</strong><small>项目经理：陈思 · 进度 54%</small></div>${tag('已延期', 'red')}</div></div>`,
    requirements: `<div class="chart-area"><div class="bar-row"><span>原始需求</span><div class="track"><div class="fill" style="width:100%;background:#9bbcff"></div></div><b>8</b></div><div class="bar-row"><span>评审中</span><div class="track"><div class="fill" style="width:62%;background:#ffd49a"></div></div><b>5</b></div><div class="bar-row"><span>已通过</span><div class="track"><div class="fill" style="width:42%;background:#6fd6a1"></div></div><b>3</b></div></div>`,
    development: `<div class="mini-list"><div class="mini-list-row" data-sample-projects="thermal"><i class="mini-avatar">T</i><div class="grow"><strong>实现断线自动重连</strong><small>智能温控 · 预计 8h · 截止今天</small></div>${tag('进行中', 'blue')}</div><div class="mini-list-row" data-sample-projects="cloud"><i class="mini-avatar">A</i><div class="grow"><strong>补齐设备接入接口</strong><small>设备云 · 预计 6h · 截止明天</small></div>${tag('待测试', 'purple')}</div></div>`,
    testing: `<div class="compact-metrics"><div class="compact-metric"><span>用例总数</span><b>128</b></div><div class="compact-metric"><span>执行率</span><b>82%</b></div><div class="compact-metric"><span>通过率</span><b class="up">91%</b></div><div class="compact-metric"><span>未关闭缺陷</span><b class="down">12</b></div></div>`,
    approvals: renderApprovalWidget(),
    risks: `<div class="mini-list"><div class="mini-list-row" data-sample-projects="thermal"><i class="mini-avatar" style="background:#fff0ef;color:#d92d20">!</i><div class="grow"><strong>整机联调环境交付延期</strong><small>智能温控 · 责任人：王凯 · 预计影响发布</small></div>${tag('极高', 'red')}</div><div class="mini-list-row" data-sample-projects="thermal"><i class="mini-avatar" style="background:#fff4e5;color:#b54708">!</i><div class="grow"><strong>测试资源与其他重点项目冲突</strong><small>智能温控 · 责任人：赵敏</small></div>${tag('高', 'orange')}</div></div>`,
    team: `<div class="people-bars"><div class="people-bar"><span>开发团队</span><div class="bar"><i style="width:84%;background:#6f9fff"></i></div><b>84%</b></div><div class="people-bar"><span>测试团队</span><div class="bar"><i style="width:112%;background:#f79009"></i></div><b class="down">112%</b></div><div class="people-bar"><span>产品团队</span><div class="bar"><i style="width:68%;background:#6fd6a1"></i></div><b>68%</b></div></div>`,
  };
  Object.assign(widgets,personalWidgets())
  if(!ids.includes('notices'))ids.unshift('notices')
  if(!ids.includes('todo'))ids.unshift('todo')
  const sizes = {
    notices: 'span-8',
    summary: 'span-4',
    todo: 'span-8',
    activity: 'span-4',
    projects: 'span-4',
    requirements: 'span-4',
    development: 'span-4',
    testing: 'span-4',
    approvals: 'span-4',
    risks: 'span-6',
    team: 'span-6',
  };
  return `<section class="page">${commonHead(
    '个人工作台',
    '我的研发工作台',
    '聚合个人待办、项目进展、审批流程与研发质量数据。',
    `<button class="btn ${state.editingLayout ? 'warning' : ''}" data-action="toggle-layout">${state.editingLayout ? '完成编辑' : '⌘ 自定义布局'}</button>`,
  )}${tabs}<div class="dashboard-grid ${state.editingLayout ? 'editing-layout' : ''}" id="dashboardGrid">${fillRows(
    ids,
    sizes,
  )
    .map(
      ([id, fill]) =>
        `<article class="card widget ${sizes[id]}" data-widget="${id}"${fill ? ` data-fill="${fill}"` : ''} draggable="${state.editingLayout}"><div class="card-head"><span class="card-title">${widgetMeta[id][0]}</span><span class="widget-grip"> ⋮⋮</span></div>${widgets[id]}</article>`,
    )
    .join('')}</div></section>`;
}

export const renderTasks=()=>personalTable()
export const renderFlows=()=>personalTable('flows')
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

 const entries=calendarEntries(),tasks=personalRows(true).filter(t=>t.end)
 const today=new Date()
 const keyFor=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
 const month=new Date(today.getFullYear(),today.getMonth()+(state.calendarShift||0),1)
 const cells=Array.from({length:42},(_,i)=>{
 const day=new Date(month);day.setDate(1+i-(month.getDay()+6)%7)
 const key=keyFor(day)
 const scheduled=tasks.filter(t=>t.end.slice(0,10)===key).map(t=>`<span class="event" title="${esc(t.project)}">${t.done?'✓ ':''}${esc(t.end.slice(11,16))} ${esc(t.title)}</span>`).join('')
 const added=(entries[key]||[]).map(e=>`<span class="event">${esc(e.title)} ${esc(e.time||'')}</span>`).join('')
 return `<button type="button" class="day ${key===keyFor(today)?'today':''}" data-action="calendar-day" data-date="${key}" aria-label="${key} 新建日程"><span class="day-num">${day.getDate()}</span>${scheduled}${added}</button>`
 })
 return `<section class="page">${commonHead('个人工作台','我的日历','')}<div class="toolbar"><button class="btn" data-wf="month" data-key="-1">‹</button><button class="btn" data-wf="month" data-key="0">今天</button><button class="btn" data-wf="month" data-key="1">›</button><strong>${month.getFullYear()} 年 ${month.getMonth()+1} 月</strong></div><div class="calendar">${days.map(d=>`<div class="weekday">周${d}</div>`).join('')}${cells.join('')}</div>${personalTable('calendar')}</section>`
}

export function renderContacts() {
  return `<section class="page">${commonHead('个人工作台', '我的联系人', '常用协作人员，支持快速发起会话或指派任务。')}<div class="toolbar"><input class="input search-input" placeholder="搜索姓名、部门或工号"><button class="btn">仅看常用</button><button class="btn push">导入组织架构</button></div><div class="card card-pad"><div class="contact">${person('王凯', '王')}<div class="grow"><strong>王凯 <span class="tag blue">项目经理</span></strong><small>软件一科 · 最近协作：10分钟前</small></div><button class="op" data-action="message">发起会话</button><button class="op" data-action="assign">指派任务</button></div><div class="contact">${person('赵敏', '赵')}<div class="grow"><strong>赵敏 <span class="tag purple">测试工程师</span></strong><small>质量部 · 最近协作：1小时前</small></div><button class="op" data-action="message">发起会话</button><button class="op" data-action="assign">指派任务</button></div><div class="contact">${person('孙宁', '孙')}<div class="grow"><strong>孙宁 <span class="tag green">研发工程师</span></strong><small>软件一科 · 最近协作：昨日</small></div><button class="op" data-action="message">发起会话</button><button class="op" data-action="assign">指派任务</button></div></div></section>`;
}

export function renderMyDocs() {
  return `<section class="page">${commonHead('个人工作台', '我的文档', '跨项目收藏的文档快照，源文档更新不会自动替换收藏版本。')}<div class="toolbar"><input class="input search-input" placeholder="搜索收藏文档"><select class="input"><option>全部阶段</option><option>需求</option><option>设计</option><option>测试</option></select><button class="btn push">标签管理</button></div><div class="card table-wrap"><table class="table"><thead><tr><th>文档标题</th><th>来源项目</th><th>阶段</th><th>收藏版本</th><th>收藏时间</th><th>标签</th><th>操作</th></tr></thead><tbody><tr data-sample-projects="thermal"><td class="link">软件规格书</td><td>智能温控平台 V2.6</td><td>${tag('设计', 'purple')}</td><td>V1.3</td><td>2026-08-08</td><td>${tag('重点参考', 'blue')}</td><td><button class="op" data-action="open-doc">打开快照</button><button class="op danger" data-action="remove-doc">取消收藏</button></td></tr><tr><td class="link">测试用例设计规范</td><td>组织级公共文档</td><td>${tag('测试', 'green')}</td><td>V2.0</td><td>2026-08-01</td><td>${tag('规范', 'gray')}</td><td><button class="op" data-action="open-doc">打开快照</button><button class="op danger" data-action="remove-doc">取消收藏</button></td></tr></tbody></table></div></section>`;
}
