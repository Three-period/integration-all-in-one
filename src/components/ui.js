import { esc } from '../core/dom.js';

// 视图只传入已授权、已转义的内容片段。属性值和表头文本由组件统一转义。
const attributes = (attrs = {}) =>
  Object.entries(attrs)
    .filter(([, value]) => value != null)
    .map(([key, value]) => ` ${key}="${esc(value)}"`)
    .join('');

export function heading(
  title,
  actions = '',
  { className = 'card-head', titleTag = 'b', titleClass = '', summary = '' } = {},
) {
  const label = `<${titleTag} class="ui-title${titleClass ? ' ' + titleClass : ''}">${title}</${titleTag}>`;
  const text = summary ? `<div>${label}<small>${summary}</small></div>` : label;
  return `<div class="ui-heading ${className}">${text}${actions}</div>`;
}

export function card(
  title,
  body,
  { actions = '', className = 'card-pad', as = 'section', attrs, header } = {},
) {
  return `<${as} class="card ${className}"${attributes(attrs)}>${title ? heading(title, actions, header) : ''}${body}</${as}>`;
}

export const row = (cells, attrs) => ({ cells, attrs });

// 常规表格接收行模型。可编辑行或有合并单元格的表格可直接提供 tbody 内容。
export function dataTable(
  labels,
  rows,
  {
    className = 'table',
    wrapper = 'table-wrap',
    list,
    bodyId,
    footer = '',
    labelCells = false,
    empty = '',
  } = {},
) {
  const head = labels.map((label) => `<th scope="col">${esc(label)}</th>`).join('');
  const body =
    typeof rows === 'string'
      ? rows
      : rows
          .map(({ cells, attrs }) => {
            const values = cells
              .map((cell, i) => {
                const label = labelCells ? ` data-label="${esc(labels[i])}"` : '';
                return `<td${label}>${cell}</td>`;
              })
              .join('');
            return `<tr${attributes(attrs)}>${values}</tr>`;
          })
          .join('');
  const fallback = empty ? `<tr><td colspan="${labels.length}">${empty}</td></tr>` : '';
  return `<div class="${wrapper}"><table class="${className} ui-table"${attributes({ 'data-list': list })}><thead><tr>${head}</tr></thead><tbody${attributes({ id: bodyId })}>${body || fallback}</tbody>${footer}</table></div>`;
}
