import { esc, tag } from '../core/dom.js';
import { state } from '../store/state.js';
import { card, dataTable, row } from '../components/ui.js';
import { openDrawer, openModal, closeModal } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { can } from '../domain/permissions.js';
import { resourceSummary, freeHours, loadOf } from '../domain/resources.js';
import { resources, sampleResources, transfers } from '../data/resources.js';
import { showcases } from '../data/admin.js';

const unique = (items) => [...new Set(items)];
const action = (key, label, value = '', type = 'op') =>
  `<button class="${type}" data-resource="${key}" data-value="${esc(value)}">${label}</button>`;
const options = (list, selected) =>
  list.map((v) => `<option ${v === selected ? 'selected' : ''}>${esc(v)}</option>`).join('');
const table = (labels, values) =>
  dataTable(
    labels,
    values.map((cells) => row(cells)),
    { empty: '暂无符合条件的记录' },
  );
const section = (title, body, actions = '', wide = false) =>
  card(title, body, { actions, className: 'resource-card' + (wide ? ' resource-wide' : '') });
const hint = (text) => `<span class="resource-hint">${text}</span>`;
const status = (load) => (load > 100 ? 'over' : load < 80 ? 'free' : 'normal');
const bar = (load) =>
  `<div class="resource-bar ${status(load)}"><i style="width:${Math.min(100, load)}%"></i></div>`;
const filter = (label, key, items, value) =>
  `<label>${label}<select class="input" data-res-filter="${key}">${options(items, value)}</select></label>`;
const assignments = (person) =>
  Object.entries(person.allocation)
    .map(([name, share]) => name + ' ' + share + '%')
    .join('、') || '暂无占用';
function dataset(readonly) {
  if (!readonly) return { people: resources, history: [...state.resourceRequests, ...transfers] };
  const people = sampleResources(showcases);
  const history = showcases.slice(0, 2).map((p, i) => ({
    name: people.find((m) => m.department === p[8] && m.post === '开发工程师').name,
    target: showcases[i + 1][0],
    period: transfers[i].period,
    status: transfers[i].status,
    reason: '阶段交付支持',
  }));
  return { people, history };
}
function trend(summary) {
  const points = summary.weeks.map(({ completion }, i) => [8 + i * 28, 42 - (completion - 70)]);
  const line = points.map((p) => p.join(',')).join(' ');
  return `<div class="resource-metrics"><div>任务完成率<strong>${summary.weeks[3].completion}%</strong></div><div>平均交付周期<strong>${summary.cycle} 天</strong></div><div>缺陷引入率<strong>${summary.defects}%</strong></div></div>
    <div class="resource-trend"><svg viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="8,47 ${line} 92,47" fill="var(--muted)"/>
      <polyline points="${line}" fill="none" stroke="var(--brand-secondary)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    </svg>${points.map(([x, y], i) => `<span style="left:${x}%;top:${(y / 48) * 100}%"><b>${summary.weeks[i].completion}%</b><i></i></span><small style="left:${x}%">${['3 周前', '2 周前', '上周', '本周'][i]}</small>`).join('')}</div>`;
}
function panels(people, history, readonly, limit) {
  const s = resourceSummary(people);
  const busy = s.overloaded;
  const pool = s.departments
    .map(
      (d) =>
        `<div class="resource-line"><div>${esc(d.name)}<small>${d.count} 人</small></div>${bar(d.load)}<b class="${status(d.load)}">${d.load}%</b></div>`,
    )
    .join('');
  const occupied = table(
    ['项目', '投入人数', '折合人力', '超负载成员', ...(readonly ? [] : ['操作'])],
    s.projects.map((p) => [
      p.project,
      p.people.length + ' 人',
      (p.total / 100).toFixed(2) + ' 人',
      p.busy.join('、') || '—',
      ...(readonly ? [] : [p.busy.length ? action('request', '发起调配', p.project) : '—']),
    ]),
  );
  const loads = [...people]
    .sort((a, b) => loadOf(b) - loadOf(a))
    .map((person) => {
      const n = loadOf(person);
      return `<div class="resource-line">${action('person', person.name, person.name)}${bar(n)}<b class="${status(n)}">${n}%</b></div>`;
    })
    .join('');
  const weeks = s.weeks.slice(0, limit);
  const forecast = weeks
    .map(
      ({ demand, capacity }, i) =>
        `<div class="resource-week"><span>第 ${i + 1} 周</span>${bar(Math.round((demand / capacity) * 100))}<b>${demand} h</b><small class="${demand > capacity ? 'over' : 'free'}">${demand > capacity ? '缺口' : '富余'} ${Math.abs(capacity - demand)} h</small></div>`,
    )
    .join('');
  const records = table(
    ['调配对象', '目标项目', '周期', '状态', '操作'],
    history.flatMap((r, index) => {
      const m = people.find((p) => p.name === r.name);
      return m
        ? [
            [
              `${m.name}<small>${m.department}</small>`,
              esc(r.target),
              esc(r.period),
              tag(r.status, r.status === '审批中' ? 'orange' : 'green'),
              action('record', !readonly && r.status === '审批中' ? '审批进度' : '查看', index),
            ],
          ]
        : [];
    }),
  );
  const idle = table(
    ['成员', ...weeks.map((_, i) => '第 ' + (i + 1) + ' 周'), '可用合计'],
    people.map((p) => {
      const hours = p.hours.slice(0, limit).map(freeHours);
      return [
        p.name,
        ...hours.map(
          (v) =>
            `<span class="resource-time ${v >= 16 ? 'free' : v === 0 ? 'over' : ''}">${v} h</span>`,
        ),
        hours.reduce((a, b) => a + b, 0) + ' h',
      ];
    }),
  );
  const members = table(
    ['成员', '所属部门', '岗位', '项目占用', '当前进度', '剩余工时', '卡点与风险', '操作'],
    people.map((p) => [
      p.name,
      p.department,
      p.post,
      assignments(p),
      p.work ? p.work.progress + '%' : '—',
      p.work ? p.work.remaining + ' h' : '—',
      p.risk,
      action('person', '查看', p.name),
    ]),
  );
  return `<div class="resource-grid">
    ${section('部门资源池', pool, hint('人数 · 平均负载'))}
    ${section('项目资源占用', occupied, hint('按分配比例折算'))}
    ${section('人员负载总览', `<div class="resource-loads">${loads}</div>`, tag(busy ? busy + ' 人超负载' : '负载正常', busy ? 'orange' : 'green'))}
    ${section('人员效能趋势', trend(s), hint('近 4 周 · 任务完成率'))}
    ${section('资源需求预测', forecast, hint('周容量 ' + weeks[0].capacity + ' h'))}
    ${section('跨部门调配记录', records, readonly ? '' : action('request', '发起调配申请', '', 'btn'))}
    ${section('资源空闲度分析', idle, hint('按每人每周 40 小时计算'), true)}
    ${section('部门成员列表', members, hint('共 ' + people.length + ' 人'), true)}
  </div>`;
}

export function renderResources() {
  const readonly = state.user.role === 'admin';
  const { people, history } = dataset(readonly);
  const f = state.resourceFilters;
  const subset = people.filter(
    (p) =>
      (!f.department || p.department === f.department) &&
      (!f.post || p.post === f.post) &&
      (!f.load || status(loadOf(p)) === { 超负载: 'over', 可调配: 'free', 正常: 'normal' }[f.load]),
  );
  return `<div class="resource-board">
    <div class="card resource-filters">
    ${filter('部门', 'department', ['全部部门', ...unique(people.map((p) => p.department))], f.department)}
    ${filter('岗位', 'post', ['全部岗位', ...unique(people.map((p) => p.post))], f.post)}
    ${filter('负载', 'load', ['全部状态', '超负载', '正常', '可调配'], f.load)}
    ${filter('预测周期', 'weeks', ['未来 4 周', '未来 2 周', '未来 1 周'], f.weeks)}
    ${action('reset', '重置')}
    </div>
    ${subset.length ? panels(subset, history, readonly, Number(f.weeks?.match(/\d/)?.[0] || 4)) : card('暂无匹配成员', '请调整筛选条件。')}
  </div>`;
}
function refresh() {
  const board = document.querySelector('.resource-board');
  if (board) board.outerHTML = renderResources();
}
function request(target) {
  const choices = unique(resources.flatMap((p) => Object.keys(p.allocation)));
  openModal(
    'resource-request',
    '跨部门资源调配申请',
    `<form class="form-grid" id="allocation">
    <label class="field">调配对象<select name="person">${options(resources.map((p) => p.name + ' · ' + p.department))}</select></label>
    <label class="field">目标项目<select name="target">${options(choices, target)}</select></label>
    <label class="field">开始日期<input type="date" required name="start"></label>
    <label class="field">结束日期<input type="date" required name="end"></label>
    <label class="field wide">调配原因<textarea required maxlength="200" name="reason"></textarea></label></form>`,
    '<button class="btn" data-action="close-modal">取消</button><button class="btn primary" form="allocation" type="submit">提交审批</button>',
  );
}
function allowed() {
  return (
    state.view === 'ops-resources' &&
    (state.user.role === 'admin' || can(state.user.role, 'operations.view'))
  );
}
export function bindResourceEvents() {
  document.addEventListener('change', ({ target: t }) => {
    if (!t.dataset.resFilter || !allowed()) return;
    state.resourceFilters[t.dataset.resFilter] = t.selectedIndex ? t.value : '';
    refresh();
    document
      .querySelector('[data-res-filter="' + t.dataset.resFilter + '"]')
      ?.focus({ preventScroll: true });
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'allocation') return;
    e.preventDefault();
    if (!allowed() || state.user.role === 'admin') return;
    const { person, target, start, end, reason } = Object.fromEntries(new FormData(e.target));
    if (!reason.trim() || start > end) return showToast('请检查日期和调配原因', 'warn');
    state.resourceRequests.unshift({
      name: person.split(' · ')[0],
      target,
      period: start + ' — ' + end,
      reason: reason.trim(),
      status: '审批中',
    });
    closeModal();
    state.resourceFilters = {};
    refresh();
    showToast('调配申请已提交，本次演示有效');
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-resource]');
    if (!btn || !allowed()) return;
    const { resource, value } = btn.dataset;
    const readonly = state.user.role === 'admin';
    const { people, history } = dataset(readonly);
    if (resource === 'reset') {
      state.resourceFilters = {};
      refresh();
    }
    if (resource === 'request' && !readonly) request(value);
    if (resource === 'record') {
      const item = history[Number(value)];
      if (!item) return;
      const m = people.find((p) => p.name === item.name);
      openDrawer(
        '资源调配记录详情',
        `<div class="detail-section"><h4>${m.name} · ${m.post}</h4><p>${m.department} → ${esc(item.target)}</p><p>${esc(item.period)}</p><p>${esc(item.reason)}</p>${tag(item.status, item.status === '审批中' ? 'orange' : 'green')}</div>`,
      );
    }
    if (resource === 'person') {
      const p = people.find((m) => m.name === value);
      if (!p) return;
      openDrawer(
        '成员资源明细',
        `<div class="detail-section"><h4>${p.name} · ${p.post}</h4><p>${p.department} · 负载 ${loadOf(p)}%</p><p>${assignments(p)}</p>${p.work ? `<p>负责项目 ${p.work.lead} 个 · 参与项目 ${p.work.join} 个</p><p>当前进度 ${p.work.progress}% · 剩余工时 ${p.work.remaining} h</p>` : ''}<p>卡点与风险 · ${p.risk}</p></div>` +
          table(
            ['周期', '计划工时', '可用工时'],
            p.hours.map((h, i) => ['第 ' + (i + 1) + ' 周', h + ' h', freeHours(h) + ' h']),
          ),
      );
    }
  });
}
