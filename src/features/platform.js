import { App } from '../core/app.js';
import { closeModal, openModal, closeDrawer } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { state, project } from '../store/state.js';
import { projects } from '../data/projects.js';
import { ROLE_LABELS } from '../domain/permissions.js';
import { ACCOUNTS } from '../data/accounts.js';
import {
  roles,
  manager,
  profile,
  visible,
  isAdmin,
  settings,
  logEvent,
  assigned,
} from './scope.js';
import { teamAction } from '../pages/project/basic.js';
import { btn, options, goTask, planAction, updateBatch } from '../pages/project/plans.js';
import { preference } from '../pages/workbench/personal.js';
import { fields, applyColumns, columnAction } from './columns.js';

import { adminMenus as menus } from '../data/admin.js';
import { adminAction, renderSettings, filterAdmin, recordConfig } from '../pages/admin.js';
export { renderSettings };
function saveSettings(a) {
  if (
    !isAdmin() ||
    state.view !== 'settings' ||
    !{
      'settings-people': [0, 1],
      'settings-tags': [2],
      'settings-fields': [2],
      'settings-notices': [4],
    }[a]?.includes(state.configTab)
  )
    return;
  const s = settings(),
    before = JSON.stringify([s.people, s.fields, s.tags, s.reminders, s.pause]);
  if (a === 'settings-people' && [0, 1].includes(state.configTab)) {
    const id = document.querySelector('#drawer.show [data-person-editor]')?.dataset.personEditor;
    if (!id || id === 'admin' || !ACCOUNTS.some((m) => m.username === id)) return;
    const val = (k) => document.getElementById(k)?.value?.trim();
    if (state.configTab === 0 && (!val('staff-dept') || !val('staff-post')))
      return showToast('请选择部门和岗位', 'warn');

    Object.assign(
      (s.people[id] ??= {}),
      state.configTab === 0
        ? { department: val('staff-dept'), post: val('staff-post') }
        : {
            grants: [
              ...new Set(
                val('access-grants')
                  .split(/[,，\s]+/)
                  .filter(Boolean),
              ),
            ],
            disabled: document.querySelector('#access-disabled').checked,
            scope: val('access-scope') || 'default',
          },
    );
    closeDrawer();
    state.adminDept = '';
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
      if (!fields(state.fieldList).some((f) => f.id === tr.dataset.fieldId)) return;
      next[tr.dataset.fieldId] = {
        label: x.value.trim(),
        description: y.value,
        enabled: z.checked,
        initial: w.checked,
      };
    }
    if (!Object.values(next).some((f) => f.enabled && f.initial))
      return showToast('请至少启用一项默认显示字段', 'warn');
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
    recordConfig(menus[state.configTab], a, before);
  App.render();
  showToast('配置已保存');
}
const help = () =>
  `<div class="wf-wrap wf-help">${state.guideOpen ? ['个人工作台', '项目集', '项目管理', '运营看板', ...(isAdmin() ? ['系统管理'] : [])].map((m, i) => btn('help', m, i, 'op')).join('') : `<span>${isAdmin() ? '从系统管理维护组织、权限与业务字段' : '从我的任务查看指派给你的工作'}</span>${btn('guide', '查看指引', '', 'op')}`}${btn('skip', '全部跳过', '', 'op')}</div>`;
export function enhanceView() {
  const root = document.querySelector('#appView');
  document.querySelector('.global-search').hidden = false;
  document.querySelector('#globalSearch').placeholder = isAdmin()
    ? '搜索人员或系统设置'
    : '搜索项目名称或编号';
  document.querySelector('[data-action=open-notifications]').hidden = false;
  applyColumns(root);

  if (state.guideOpen || (state.view === 'dashboard' && !preference('guide')))
    root.insertAdjacentHTML('afterbegin', help());
  if (state.view.startsWith('ops-') || state.view === 'asset-gallery')
    root.insertAdjacentHTML(
      'afterbegin',
      '<span class="tag gray">' +
        (state.view === 'asset-gallery' ? '三期 · 资产演示' : '二期 · 看板演示') +
        '</span>',
    );
  if (isAdmin()) {
    const search = root.querySelector('[data-admin-search]');
    if (search && state.adminQuery) {
      search.value = state.adminQuery;
      filterAdmin(search.value);
    }
    return;
  }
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
  for (const row of root.querySelectorAll('[data-sample-projects]'))
    if (row.dataset.sampleProjects.split(' ').some((id) => !visible(projects[id]))) row.remove();
}
function act(el) {
  const { wf: a, key: k } = el.dataset;
  if (a === 'reset-personal') {
    state.personalFilters = {};
    return App.render();
  }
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
  if (a === 'config-tab' && isAdmin() && menus[Number(k)]) {
    state.configTab = Number(k);
    state.view = 'settings';
    state.navGroups.settings = true;
    state.adminDept = '';
    state.adminQuery = '';
    document.querySelector('.workspace').scrollTop = 0;
    closeDrawer();
    return App.render();
  }
  if (a.startsWith('settings-')) return saveSettings(a);
  if (isAdmin() && !['memo', 'memo-done', 'month'].includes(a)) return adminAction(a, k, el);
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
    if (isAdmin() && e.target.matches('[data-admin-search]')) filterAdmin(e.target.value);
    if (e.target.closest('.wf-basic')) state.basicDirty = true;
  });
  document.addEventListener('change', ({ target: t }) => {
    if (isAdmin() && t.id === 'sample-switch') {
      state.demoIndex = Number(t.value);
      return App.render();
    }
    if (isAdmin() && t.hasAttribute('data-admin-check')) {
      const done = new Set(preference('config-checks', [])),
        i = Number(t.dataset.adminCheck);
      if (t.checked) done.add(i);
      else done.delete(i);
      preference('config-checks', [], [...done]);
      return App.render();
    }
    if (isAdmin() && t.id === 'staff-filter') return adminAction('department', t.value, t);
    if (t.matches('[data-role-key],.wf-basic [data-project-type]')) return teamAction('', t);
    if (t.hasAttribute('data-batch')) return updateBatch();
    if (t.id === 'task-role') {
      const owner = document.querySelector('#task-owner');
      owner.innerHTML =
        '<option value="">请选择</option>' +
        options(candidatesFor(t.value), '', (id) => profile(id).name);
      return updateBatch();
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
        t.matches(
          '[data-nav],[data-wf=log],[data-wf=basic],[data-action=open-project],[data-action=workbench-tab]',
        )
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
      if (t.closest('#sidebar') && document.body.classList.contains('nav-open')) {
        document.querySelector('[data-shell-action="toggle-nav"]')?.click();
      }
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
