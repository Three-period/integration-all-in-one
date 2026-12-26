import { App } from '../core/app.js';
import { closeModal, openModal, closeDrawer } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { state, project } from '../store/state.js';
import { projects } from '../data/projects.js';
import { renderPortfolioResults } from '../pages/portfolio.js';
import { ACCOUNTS } from '../data/accounts.js';
import { roles, manager, profile, visible, isAdmin, settings, logEvent } from './scope.js';
import { bindTeamPickers, teamAction } from '../pages/project/basic.js';
import { btn, options, goTask, planAction, updateBatch, initGanttDrag } from '../pages/project/plans.js';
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
  if (a === 'settings-tags') {
    const existing = [...document.querySelectorAll('[data-config-tag]')].map((el) => ({ label: el.dataset.configTag, enabled: el.checked }));
    const newLabels = document.querySelector('#tags').value.split(/[、,，]/).map((v) => v.trim()).filter(Boolean);
    for (const label of new Set(newLabels)) {
      if (!existing.some((item) => item.label === label)) existing.push({ label, enabled: true });
    }
    s.tagOptions = existing;
    s.tags = existing.filter((item) => item.enabled).map((item) => item.label);
  }
  if (a === 'settings-fields') {
    const next = {};
    for (const tr of document.querySelectorAll('[data-field-id]')) {
      const [x, y, z, w] = tr.querySelectorAll('input');
      if (!x.value.trim()) return showToast('显示名不可为空', 'warn');
      if (!fields(state.fieldList).some((f) => f.id === tr.dataset.fieldId)) return;
      next[tr.dataset.fieldId] = {
        ...s.fields[tr.dataset.fieldId],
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
  `<div class="wf-wrap wf-help">${state.guideOpen ? ['个人工作台', '项目集', '项目管理', '运营看板', '系统管理'].map((m, i) => btn('help', m, i, 'op')).join('') : `<span>${isAdmin() ? '从系统管理维护组织、权限与业务字段' : '从我的任务查看指派给你的工作'}</span>${btn('guide', '查看指引', '', 'op')}`}${btn('skip', '全部跳过', '', 'op')}</div>`;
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
  if (state.view === 'asset-gallery')
    root.insertAdjacentHTML('afterbegin', '<span class="tag gray">三期 · 资产演示</span>');
  if (isAdmin()) {
    const search = root.querySelector('[data-admin-search]');
    if (search && state.adminQuery) {
      search.value = state.adminQuery;
      filterAdmin(search.value);
    }
    return;
  }
  if (state.view.startsWith('project-')) {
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
        '系统管理员维护组织、字段及通知。如需调整权限，请联系系统管理员。',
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
  if (a === 'field-add' && isAdmin() && state.view === 'settings' && state.configTab === 2)
    return openModal('field-add', '增加字段 · ' + document.querySelector('#field-list').selectedOptions[0].textContent, '<div class="wf-form"><label>字段名称<input class="input" id="new-field-name" maxlength="40" placeholder="请输入字段名称"></label><label>字段说明<input class="input" id="new-field-description" placeholder="选填"></label></div>', btn('dismiss', '取消') + btn('field-add-confirm', '新增', '', 'btn primary'));
  if (a === 'field-add-confirm' && isAdmin() && state.view === 'settings' && state.configTab === 2) {
    const label = document.querySelector('#new-field-name')?.value.trim();
    if (!label) return showToast('请输入字段名称', 'warn');
    if (fields(state.fieldList).some((f) => f.label === label)) return showToast('字段名称已存在', 'warn');
    const s = settings();
    const id = state.fieldList + '-custom-' + Date.now();
    s.fields[id] = { list: state.fieldList, custom: true, originalLabel: label, label, description: document.querySelector('#new-field-description')?.value || '', enabled: false, initial: true };
    s.audit.unshift({ title: '新增列表字段', detail: label + ' · 待启用', by: profile('admin').name, time: new Date().toLocaleString('zh-CN') });
    closeModal();
    App.render();
    return showToast('字段已新增，请启用并保存');
  }
  if (a.startsWith('settings-')) return saveSettings(a);
  if (isAdmin() && !['memo', 'memo-confirm', 'memo-done', 'month'].includes(a)) return adminAction(a, k, el);
  if (['columns', 'defaults', 'column-save'].includes(a)) return columnAction(a, k);
  if (a === 'portfolio-period' && state.view === 'portfolio' && ['week', 'month'].includes(k)) {
    const period = state.portfolioFilters?.period === k ? '' : k;
    state.portfolioFilters = {
      period,
      values: [...document.querySelectorAll('#appView .toolbar input,#appView .toolbar select')].map(x => x.value),
    };
    return App.render();
  }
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
  if (a === 'memo') return openModal('memo', '添加待办', '<label>待办内容<input class="input" id="memo" maxlength="200" placeholder="请输入待办内容"></label>', btn('dismiss', '取消') + btn('memo-confirm', '确认添加', '', 'btn primary'));
  if (a === 'memo-confirm' || a === 'memo-done') {
    const arr = preference('memos', []);
    if (a === 'memo-confirm') {
      const text = document.querySelector('#memo')?.value.trim();
      if (!text) return showToast('请输入待办内容', 'warn');
      arr.unshift({ text });
      closeModal();
    } else if (arr[k]) arr[k].done = true;
    preference('memos', [], arr);
    return App.render();
  }
  if (a === 'go-task' || a === 'finish') {
    if (a === 'go-task') document.querySelector('#drawer.show [data-action=close-drawer]')?.click();
    return goTask(el);
  }
  if (!visible(project())) return;
  if (a === 'members-cancel' && manager()) { state.basicDirty = false; return App.render(); }
  if (['basic', 'edit-basic', 'log'].includes(a)) {
    state.view = 'project-basic';
    state.basicTab = a;
    state.editBasic = a === 'edit-basic' && manager();
    state.basicDirty = false;
    return App.render();
  }
  if (['note', 'private'].includes(a) && roles().includes('rdManager')) {
    const text = document.querySelector('#annotation')?.value.trim();
    if (text) {
      logEvent(project(), text, '', a === 'note' ? '主管批注' : '个人标记');
      App.render();
    }
    return;
  }
  if (state.view === 'project-overview' && ['plans','gantt'].includes(state.overviewTab)) planAction(a, k);
}
function refreshPortfolioSearch() {
  const results = document.querySelector('.wf-portfolio .portfolio-results');
  if (!results) return;
  state.portfolioFilters = {
    ...state.portfolioFilters,
    values: [...document.querySelectorAll('.wf-portfolio .toolbar input,.wf-portfolio .toolbar select')].map(x => x.value),
  };
  results.innerHTML = renderPortfolioResults();
  applyColumns(results, { addControl: false });
}
export function initPlatform() {
  bindTeamPickers();
  initGanttDrag();
  document.addEventListener('input', (e) => {
    if (state.view === 'portfolio' && e.target.matches('.wf-portfolio .search-input')) refreshPortfolioSearch();
    if (isAdmin() && e.target.matches('[data-admin-search]')) filterAdmin(e.target.value);
    if (e.target.closest('#appView .wf-basic') && e.target.id !== 'team-person') state.basicDirty = true;
  });
  document.addEventListener('change', ({ target: t }) => {
    if (state.view === 'portfolio' && t.matches('.wf-portfolio .search-input')) return refreshPortfolioSearch();
    if(t.hasAttribute('data-personal-status')){
      (state.personalFilters??={}).multiStatus=[...document.querySelectorAll('[data-personal-status]:checked')].map(e=>e.dataset.personalStatus);
      // 筛选即时生效，同时保留菜单展开及焦点，便于连续多选。
      const selected=t.dataset.personalStatus;
      App.render();
      const picker=document.querySelector('.personal-status');
      if(picker){picker.open=true;[...picker.querySelectorAll('[data-personal-status]')].find(e=>e.dataset.personalStatus===selected)?.focus();}
      return;
    }
    if (t.hasAttribute('data-tag')) { const picker = t.closest('details'); if (picker) picker.querySelector('summary span').textContent = [...picker.querySelectorAll('[data-tag]:checked')].map(e => e.dataset.tag).join('、') || '请选择标签'; return; }
    if (t.hasAttribute('data-doc-tag')) { preference('doc-tag:' + t.dataset.docTag, '', t.value); return App.render(); }
    if (t.id === 'task-month' && t.value !== '') {
      state.calendarShift = Number(t.value);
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
    if (t.closest('#team-fields, #reviewers') || t.matches('.wf-basic [data-project-type]'))
      return teamAction(t);
    if (t.hasAttribute('data-batch')) return updateBatch();
    if (t.id === 'task-role') {
      const owner = document.querySelector('#task-owner');
      owner.innerHTML =
        '<option value="">请选择</option>' +
        options(candidatesFor(t.value), '', (id) => profile(id).name);
      return updateBatch();
    }
    if (t.id === 'field-list' && isAdmin()) state.fieldList = t.value;
    else if (t.dataset.filter) (state.taskFilters ??= {})[t.dataset.filter] = t.value;
    else if (t.dataset.personal) (state.personalFilters ??= {})[t.dataset.personal] = t.value;
    else if (state.view === 'portfolio' && t.closest('.toolbar'))
      state.portfolioFilters = {
        ...state.portfolioFilters,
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
