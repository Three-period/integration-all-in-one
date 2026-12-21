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
  return schema[key].split(' ').map((label, index) => {
    const id = key + '-' + index;
    return {
      label,
      enabled: true,
      initial: true,
      description: '',
      ...settings().fields[id],
      originalLabel:label,
      id,
      index,
    };
  });
}
function columns(key) {
  const all = fields(key).filter((f) => f.enabled);
  const prefs = preference('columns:' + key, {});
  const picked = all.filter((f) => prefs[f.id] ?? f.initial);
  const defaults = all.filter((f) => f.initial);
  return { all, picked: picked.length ? picked : defaults.length ? defaults : all.slice(0, 1) };
}
export function applyColumns(root) {
  for (const table of root.querySelectorAll('table[data-list]')) {
    const key = table.dataset.list || (table.matches('.design-table') ? 'design' : 'req');
    const head = table.tHead?.rows[0];
    if (!head || head.cells.length !== fields(key).length + 1) continue;
    const { picked } = columns(key);
    const last = head.cells[head.cells.length - 1];
    last.innerHTML = btn('columns', '表头自定义设置', key, 'req-column-settings');
    const body = table.tBodies[0];
    if (!body.rows.length || !picked.length)
      body.innerHTML = `<tr><td colspan="${picked.length + 1}">${picked.length ? '没有匹配的记录' : '无可见字段'}</td></tr>`;
    for (const row of [head, ...body.rows]) {
      if (row.cells.length === 1) {
        row.cells[0].colSpan = picked.length + 1;
        continue;
      }
      for (const [i, cell] of [...row.cells].entries()) {
        if (cell === row.lastElementChild) continue;
        const field = picked.find((f) => f.index === i);
        if (!field) cell.remove();
        else if (row === head) {
          cell.textContent = field.label;
          cell.title = field.description;
        }
      }
      if (row.dataset.reqId || row.dataset.designId)
        row.lastElementChild.innerHTML = '<button class="op">详情</button>';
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
