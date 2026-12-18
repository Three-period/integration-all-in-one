import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { closeModal, openModal } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { state, project } from '../store/state.js';
import { projects } from '../data/projects.js';
import { ROLE_LABELS } from '../domain/permissions.js';
import { ACCOUNTS } from '../data/accounts.js';
import {
  uid,
  roles,
  manager,
  profile,
  visible,
  isAdmin,
  settings,
  now,
  logEvent,
  assigned,
} from './scope.js';
import { teamAction } from '../pages/project/basic.js';
import { btn, options, goTask, planAction } from '../pages/project/plans.js';
import { preference } from '../pages/workbench/personal.js';
import { lists, fields, applyColumns, columnAction } from './columns.js';

const menus = [
  '组织架构',
  '角色与权限',
  '数据字典管理',
  '流程模板',
  '通知与消息',
  '操作日志审计',
  '集成与接口管理',
];
function dictionary(s) {
  const key = state.fieldList || 'portfolio';
  return `<div class="wf-wrap">项目标签<input id="tags" class="input" value="${esc(s.tags.join('、'))}">${btn('settings-tags', '保存标签')}</div>
 <div class="wf-wrap"><b>列表字段</b><select class="input" id="field-list">${options(Object.keys(lists), key, (k) => lists[k])}</select></div>
 <table class="table"><thead><tr><th>标识</th><th>显示名</th><th>说明</th><th>启用</th><th>默认显示</th></tr></thead><tbody>${fields(
   key,
 )
   .map(
     (f) =>
       `<tr data-field-id="${f.id}"><td>${f.id}</td><td><input class="input" value="${esc(f.label)}"></td><td><input class="input" value="${esc(f.description)}"></td><td><input type="checkbox" ${f.enabled ? 'checked' : ''}></td><td><input type="checkbox" ${f.initial ? 'checked' : ''}></td></tr>`,
   )
   .join('')}</tbody></table>${btn('settings-fields', '保存字段', '', 'btn primary')}`;
}
export function renderSettings() {
  if (!isAdmin()) return '';
  const s = settings(),
    i = state.configTab || 0;
  let body = '';
  if (i < 2)
    body = `<table class="table"><thead><tr><th>工号 / 姓名</th>${i ? '<th>基础角色</th><th>额外可读项目编号（逗号分隔）</th><th>停用业务权限</th>' : '<th>部门</th><th>岗位</th>'}</tr></thead><tbody>${ACCOUNTS.filter(
      (a) => a.role !== 'admin',
    )
      .map((a) => {
        const m = profile(a.username);
        return `<tr data-account="${m.username}"><td>${m.username} · ${m.name}</td>${
          i
            ? `<td>${ROLE_LABELS[m.role]}</td><td><input class="input" value="${esc(m.grants?.join(','))}"></td><td><input type="checkbox" ${m.disabled ? 'checked' : ''}></td>`
            : `<td><input class="input" value="${esc(m.department)}"></td><td><select class="input">${options(
                Object.keys(ROLE_LABELS).filter((k) => !['observer', 'admin'].includes(k)),
                m.post || m.role,
                (k) => ROLE_LABELS[k],
              )}</select></td>`
        }</tr>`;
      })
      .join('')}</tbody></table>${btn('settings-people', '保存配置', '', 'btn primary')}`;
  else if (i === 2) body = dictionary(s);
  else if (i === 3) body = '流程模板 · 暂未开放';
  else if (i === 4)
    body = `<div class="wf-wrap"><label><input type="checkbox" id="reminders" ${s.reminders ? 'checked' : ''}>开启工作日提醒</label><label><input type="checkbox" id="pause" ${s.pause ? 'checked' : ''}>暂停站内投递</label>${btn('settings-notices', '保存并重试积压消息')}</div>`;
  else if (i === 5)
    body = s.audit.map((x) => `<p class="wf-log">${esc(x)}</p>`).join('') || '暂无配置变更';
  else body = 'GitLab · 模拟连接　｜　归档 · 模拟连接　｜　发布 · 模拟连接';
  return `<section class="page"><div class="card card-pad"><h2>系统配置</h2><div class="seg-tabs wf-wrap">${menus.map((m, j) => btn('config-tab', m, j, 'seg-tab ' + (i === j ? 'active' : ''))).join('')}</div>${body}</div></section>`;
}
function saveSettings(a) {
  if (!isAdmin()) return;
  const s = settings(),
    before = JSON.stringify([s.people, s.fields, s.tags, s.reminders, s.pause]);
  if (a === 'settings-people')
    for (const tr of document.querySelectorAll('[data-account]')) {
      const [x, y] = tr.querySelectorAll('input,select'),
        id = tr.dataset.account;
      Object.assign(
        (s.people[id] ??= {}),
        state.configTab
          ? {
              grants: x.value
                .split(/[,，]/)
                .map((v) => v.trim())
                .filter(Boolean),
              disabled: y.checked,
            }
          : { department: x.value.trim(), post: y.value },
      );
    }
  if (a === 'settings-tags')
    s.tags = [
      ...new Set(
        document
          .querySelector('#tags')
          .value.split(/[、,，]/)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ];
  if (a === 'settings-fields') {
    const next = {};
    for (const tr of document.querySelectorAll('[data-field-id]')) {
      const [x, y, z, w] = tr.querySelectorAll('input');
      if (!x.value.trim()) return showToast('显示名不可为空', 'warn');
      next[tr.dataset.fieldId] = {
        label: x.value.trim(),
        description: y.value,
        enabled: z.checked,
        initial: w.checked,
      };
    }
    Object.assign(s.fields, next);
  }
  if (a === 'settings-notices') {
    s.reminders = document.querySelector('#reminders').checked;
    s.pause = document.querySelector('#pause').checked;
    if (!s.pause)
      for (const p of Object.values(projects))
        for (const m of Object.values(p.messages || {})) m.failed = false;
  }
  if (before !== JSON.stringify([s.people, s.fields, s.tags, s.reminders, s.pause]))
    s.audit.unshift(
      now() +
        ' · ' +
        uid() +
        ' · 更新' +
        menus[state.configTab || 0] +
        ' ' +
        (a === 'settings-fields' ? lists[state.fieldList || 'portfolio'] : ''),
    );
  App.render();
  showToast('配置已保存');
}
const help = () =>
  `<div class="wf-wrap wf-help">${['个人工作台', '项目集', '项目管理', '运营看板', '系统配置'].map((m, i) => btn('help', m, i, 'op')).join('')}${btn('skip', '全部跳过', '', 'op')}</div>`;
export function enhanceView() {
  const root = document.querySelector('#appView');
  document.querySelector('.global-search').hidden = isAdmin();
  document.querySelector('#globalSearch').placeholder = '搜索项目名称或编号';
  document.querySelector('[data-action=open-notifications]').hidden = isAdmin();
  applyColumns(root);
  const sidebar = document.querySelector('#sidebar');
  sidebar.insertAdjacentHTML('beforeend', btn('guide', '使用指引', '', 'nav-item'));
  if (state.guideOpen || !preference('guide')) root.insertAdjacentHTML('afterbegin', help());
  if (state.view.startsWith('project-')) {
    const rs = roles();
    if (rs.length > 1)
      root
        .querySelector('.project-banner')
        ?.insertAdjacentHTML(
          'beforeend',
          `<label>办理角色 <select id="project-role" class="input">${options(rs, state.role, (k) => ROLE_LABELS[k])}</select></label>`,
        );
    if (!assigned('requirements', 'product'))
      root.querySelector('[data-req-drawer-action="create"]')?.remove();
    for (const el of root.querySelectorAll('[data-req-inline-field],[data-design-inline-field]'))
      el.replaceWith(document.createTextNode(el.value));
    if (
      Object.keys(project().flowCuts || {}).some(
        (k) =>
          (['requirements-delivery', 'testPlan'].includes(k) || k.startsWith('design-delivery:')) &&
          !project().flowCuts[k]?.replacement,
      ) &&
      !['已发布', '已结项'].includes(project().status)
    )
      root.insertAdjacentHTML(
        'afterbegin',
        '<p class="notice">历史裁剪缺少替代资料，已恢复对应交付环节。</p>',
      );
    if (
      project().flowCuts?.testing &&
      !project().status.includes('已发布') &&
      project().status !== '已结项'
    )
      root.insertAdjacentHTML(
        'afterbegin',
        '<p class="notice">旧版裁剪已失效，请完成测试审核。</p>',
      );
  }
  if (state.view === 'portfolio') {
    if (state.user.role !== 'project') root.querySelector('[data-action=new-project]')?.remove();
    const inputs = root.querySelectorAll('.toolbar input,.toolbar select');
    inputs.forEach((el, i) => {
      if (state.portfolioFilters?.values) el.value = state.portfolioFilters.values[i];
    });
  }
  if (state.view.startsWith('ops-') || state.view === 'asset-gallery')
    root.insertAdjacentHTML(
      'afterbegin',
      '<span class="tag gray">' +
        (state.view === 'asset-gallery' ? '三期 · 资产演示' : '二期 · 看板演示') +
        '</span>',
    );
  for (const row of root.querySelectorAll('[data-sample-projects]'))
    if (row.dataset.sampleProjects.split(' ').some((id) => !visible(projects[id]))) row.remove();
}
function act(el) {
  const { wf: a, key: k } = el.dataset;
  if (a === 'dismiss') return closeModal();
  if (a === 'guide') {
    state.guideOpen = true;
    return App.render();
  }
  if (a === 'skip') {
    state.guideOpen = false;
    preference('guide', null, true);
    return App.render();
  }
  if (a === 'help')
    return openModal(
      'help',
      el.textContent,
      [
        '从我的任务办理已派工作，在仪表盘记录个人待办。',
        '筛选项目并打开档案，可切换列表或卡片。',
        '基本信息维护团队，项目概况查看计划，全生命周期办理交付。',
        '主管可查看项目与质量指标。',
        '系统管理员维护组织、字段及通知。',
      ][k],
      btn('dismiss', '关闭'),
    );
  if (a === 'config-tab' && isAdmin()) {
    state.configTab = Number(k);
    return App.render();
  }
  if (a.startsWith('settings-')) return saveSettings(a);
  if (isAdmin()) return;
  if (['columns', 'defaults', 'column-save'].includes(a)) return columnAction(a, k);
  if (a === 'clear-projects') {
    state.portfolioFilters = {};
    return App.render();
  }
  if (a === 'read') {
    preference('read', [], [...preference('read', []), k]);
    return App.render();
  }
  if (a === 'month') {
    state.calendarShift = Number(k) ? (state.calendarShift || 0) + Number(k) : 0;
    return App.render();
  }
  if (a === 'memo' || a === 'memo-done') {
    const arr = preference('memos', []);
    if (a === 'memo') {
      const text = document.querySelector('#memo').value.trim();
      if (!text) return;
      arr.unshift({ text, time: document.querySelector('#reminder').value });
    } else if (arr[k]) arr[k].done = true;
    preference('memos', [], arr);
    return App.render();
  }
  if (a === 'go-task' || a === 'finish') {
    if (a === 'go-task') document.querySelector('#drawer.show [data-action=close-drawer]')?.click();
    return goTask(el);
  }
  if (!visible(project())) return;
  if (['basic', 'edit-basic', 'log'].includes(a)) {
    state.view = 'project-basic';
    state.basicTab = a;
    state.editBasic = a === 'edit-basic' && manager();
    state.basicDirty = false;
    return App.render();
  }
  if (['add-person', 'remove-person'].includes(a)) return teamAction(a, el);
  if (['note', 'private'].includes(a) && roles().includes('rdManager')) {
    const text = document.querySelector('#annotation')?.value.trim();
    if (text) {
      logEvent(project(), text, '', a === 'note' ? '主管批注' : '个人标记');
      App.render();
    }
    return;
  }
  if (state.view === 'project-overview' && state.overviewTab === 'plans') planAction(a, k);
}
export function initPlatform() {
  document.addEventListener('input', (e) => {
    if (e.target.closest('.wf-basic')) state.basicDirty = true;
  });
  document.addEventListener('change', ({ target: t }) => {
    if (t.matches('[data-role-key],.wf-basic [data-project-type]')) return teamAction('', t);
    if (t.id === 'task-role') {
      const owner = document.querySelector('#task-owner');
      owner.innerHTML =
        '<option value="">请选择</option>' +
        options(candidatesFor(t.value), '', (id) => profile(id).name);
      for (const c of document.querySelectorAll('[data-batch]'))
        c.disabled =
          (project().planDraft || project().plan?.rows || []).find((x) => x.key === c.dataset.batch)
            ?.role !== t.value;
      return;
    }
    if (t.id === 'field-list' && isAdmin()) state.fieldList = t.value;
    else if (t.id === 'project-role' && roles().includes(t.value)) state.roleChoice = t.value;
    else if (t.dataset.filter) (state.taskFilters ??= {})[t.dataset.filter] = t.value;
    else if (t.dataset.personal) (state.personalFilters ??= {})[t.dataset.personal] = t.value;
    else if (state.view === 'portfolio' && t.closest('.toolbar'))
      state.portfolioFilters = {
        values: [
          ...document.querySelectorAll('#appView .toolbar input,#appView .toolbar select'),
        ].map((x) => x.value),
      };
    else return;
    App.render();
  });
  window.addEventListener(
    'click',
    (e) => {
      const t = e.target.closest('[data-wf],[data-action],[data-nav]');
      if (!t) return;
      if (
        state.basicDirty &&
        t.matches('[data-nav],[data-wf=log],[data-wf=basic],[data-action=open-project]')
      ) {
        if (!confirm('有未保存的修改，确认放弃？')) {
          e.stopImmediatePropagation();
          return;
        }
        state.basicDirty = state.editBasic = false;
      }
      if (
        (t.dataset.project && !visible(projects[t.dataset.project])) ||
        t.matches('[data-action=add-member],[data-action=unused-global-audit]')
      ) {
        e.stopImmediatePropagation();
        return;
      }
      if (!t.dataset.wf) return;
      e.stopImmediatePropagation();
      try {
        act(t);
      } catch (err) {
        console.error(err);
        showToast('操作失败，请检查保存设置或刷新后重试', 'warn');
      }
    },
    true,
  );
  setInterval(() => {
    if (
      state.user &&
      !isAdmin() &&
      visible(project()) &&
      !document.querySelector('#modalRoot.show,#drawer.show') &&
      !state.basicDirty
    )
      App.refreshSchedule?.();
  }, 60000);
}
function candidatesFor(r) {
  return project()
    .team.filter((m) => roles(project(), m.id).includes(r))
    .map((m) => m.id);
}
