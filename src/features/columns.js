import { settings, isAdmin } from './scope.js';
import { preference } from '../pages/workbench/personal.js';
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { btn } from '../pages/project/plans.js';
import { openModal, closeModal } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
export const lists = { portfolio: '项目集', req: '需求', design: '设计', plan: '任务与计划' };
const schema = {
  portfolio: '项目名称 状态 负责人 进度 计划截止 实际截止',
  req: '需求ID 需求名称 状态 优先级 创建人 分类',
  design: '文档名称 版本号 状态 模板来源 优先级 处理人 预计开始 预计结束 开发人员 创建人 创建时间',
  plan: '节点 任务名 角色 主责 计划开始 计划截止 实际开始 实际完成 状态 时效 结果摘要',
};
export function fields(key) {
  const builtin = schema[key].split(' ').map((label, index) => {
    const id = key + '-' + index;
    return {
      label,
      enabled: true,
      initial: true,
      description: '',
      ...settings().fields[id],
      originalLabel: label,
      id,
      index,
    };
  });
  return [...builtin, ...Object.entries(settings().fields).filter(([, f]) => f.custom && f.list === key).map(([id, f], i) => ({ ...f, id, originalLabel: f.originalLabel || f.label, index: builtin.length + i }))];
}
function columns(key) {
  const all = fields(key).filter((f) => f.enabled);
  const prefs = preference('columns:' + key, {});
  const picked = all.filter((f) => prefs[f.id] ?? f.initial);
  const defaults = all.filter((f) => f.initial);
  return { all, picked: picked.length ? picked : defaults.length ? defaults : all.slice(0, 1) };
}
export function applyColumns(root, { addControl = true } = {}) {
  for (const table of root.querySelectorAll('table[data-list]')) {
    const key = table.dataset.list;
    if (!Object.hasOwn(schema, key)) continue;
    const head = table.tHead?.rows[0];
    const body = table.tBodies[0];
    if (!head || !body || head.cells.length !== schema[key].split(' ').length + 1) continue;
    const { picked } = columns(key);
    // 设置入口与重置同行；筛选面板未展开时保留在上方工具栏。
    const panel = table.closest('.req-list-panel') || table.closest('.page');
    const reset = panel?.querySelector('[data-wf="reset-filter"],[data-wf="clear-projects"],[data-design-page-action="clear-filters"],[data-req-page-action="clear-filters"]');
    const toolbar = reset?.parentElement || panel?.querySelector('.req-create-row,.toolbar');
    const control = btn('columns', '表头自定义设置', key, 'btn req-column-settings');
    if (toolbar && addControl) {
      if (reset) reset.insertAdjacentHTML('afterend', control);
      else toolbar.insertAdjacentHTML('beforeend', control);
    }
    const builtinCount = schema[key].split(' ').length;
    const keepActions = key === 'portfolio' || (key === 'plan' && [...body.rows].some((row) => row.lastElementChild?.querySelector('[data-wf="edit-task"],[data-wf="urge"]')));
    if (!body.rows.length || !picked.length)
      body.innerHTML = `<tr><td colspan="${Math.max(1, picked.length + Number(keepActions))}">${picked.length ? '没有匹配的记录' : '无可见字段'}</td></tr>`;
    for (const row of [head, ...body.rows]) {
      if (row.cells.length === 1) {
        row.cells[0].colSpan = Math.max(1, picked.length + Number(keepActions));
        continue;
      }
      const original = [...row.cells];
      const actionCell = original[builtinCount];
      for (const [i, cell] of original.entries()) {
        if (i === builtinCount) continue;
        const field = picked.find((f) => f.index === i);
        if (!field) cell.remove();
        else if (row === head) {
          cell.textContent = field.label;
          cell.title = field.description;
        }
      }
      for (const f of picked.filter((f) => f.custom)) {
        const cell = document.createElement(row === head ? 'th' : 'td');
        cell.textContent = row === head ? f.label : '—';
        if (row === head) cell.title = f.description || '';
        row.insertBefore(cell, actionCell || null);
      }
      if (!keepActions) actionCell?.remove();
      else if (row === head && actionCell) actionCell.textContent = '操作';
    }
    table.style.tableLayout = 'auto';
  }
}
export function columnAction(a, key) {
  if (isAdmin() || !Object.hasOwn(schema, key)) return;
  const { all, picked } = columns(key);
  if (a === 'columns')
    return openModal(
      'columns',
      '表头自定义设置 · ' + lists[key],
      `<div class="wf-form">${all.map((f) => `<label title="${esc(f.description)}"><input data-column="${f.id}" type="checkbox" ${picked.includes(f) ? 'checked' : ''}> ${esc(f.label)}</label>`).join('') || '无可见字段'}</div>`,
      btn('defaults', '恢复默认', key) +
        btn('dismiss', '取消') +
        btn('column-save', '保存设置', key, 'btn primary'),
    );
  const prefs = {};
  for (const f of all) {
    const box = document.querySelector('[data-column="' + f.id + '"]');
    if (!box) return showToast('字段已变更，请重新打开', 'warn');
    if (a === 'defaults') box.checked = f.initial;
    prefs[f.id] = box.checked;
  }
  if (a === 'defaults') return;
  if (!Object.values(prefs).some(Boolean)) return showToast('请至少保留一列业务信息', 'warn');
  try {
    preference('columns:' + key, {}, prefs);
  } catch {
    return showToast('表头设置未保存，请检查浏览器存储空间后重试', 'warn');
  }
  closeModal();
  App.render();
  showToast('表头设置已保存');
}
