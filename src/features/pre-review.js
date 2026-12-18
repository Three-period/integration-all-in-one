import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { project, state } from '../store/state.js';
import { stageDocs, approvalRequests } from '../store/lifecycle.js';
import { assigned, canAuthor, visible, roles, uid, now, logEvent } from './scope.js';
import { showToast } from '../components/toast.js';
import { btn, options } from '../pages/project/plans.js';
function versions(key, d) {
  const id = key.split(':')[1];
  const row = [...(state.reqRecords || []), ...(state.designRecords || [])].find(
    (r) => r.id === id,
  );
  return [
    { version: row?.version || '当前草稿', html: d.html },
    ...approvalRequests
      .filter(
        (r) =>
          r.projectId === state.projectId &&
          r.deliverable.recordId === id &&
          r.material?.document?.html,
      )
      .map((r) => ({
        version: (r.material.document.version || '送审版') + ' · ' + r.submittedAt,
        html: r.material.document.html,
      })),
  ];
}
export function documentPanel(key, d, readonly) {
  const history = versions(key, d);
  return `<div class="wf-doc" data-document="${esc(key)}"><div class="wf-wrap">${btn('full', '全屏')}<select class="input" id="doc-version">${options(
    history.map((_, i) => i),
    0,
    (i) => history[i].version,
  )}</select>${btn('download', '下载所选版本')}</div>
 <details open><summary>预评审 · ${d.notes?.length || 0} 条意见</summary>${(d.notes || []).map((n, i) => `<div class="wf-log">${esc(n.by)} · ${esc(n.at)}<p>${esc(n.text)}</p>${n.result ? esc(n.result + ' · ' + n.handler + ' · ' + n.handled) : readonly ? '待处理' : btn('pre-resolve', '填写处理结果', i, 'op')}</div>`).join('')}
 ${roles().length && !d.sent ? `<div class="wf-wrap"><input id="pre-text" class="input" placeholder="填写预评审意见">${btn('pre-note', '提交意见')}</div>` : ''}
 ${!readonly ? '<label><input type="checkbox" id="offline"> 已完成线下评审并定稿</label>' : ''}</details></div>`;
}
function download(html, title) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([template.content.textContent], { type: 'text/plain;charset=utf-8' }),
  );
  link.download = title + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  logEvent(project(), '下载文档', title);
}
export function initPreReview() {
  const drawer = document.querySelector('#drawerBody');
  new MutationObserver(() => {
    for (const box of drawer.querySelectorAll('[data-v491-doc],.approval-decision')) {
      if (!box.querySelector('[data-wf=full]'))
        box.insertAdjacentHTML('afterbegin', btn('full', '全屏') + btn('download', '下载当前版本'));
    }
  }).observe(drawer, { childList: true, subtree: true });
  window.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest(
        '[data-wf=full],[data-wf=download],[data-wf=pre-note],[data-wf=pre-resolve],[data-req-action=submit],[data-design-drawer-action=submit]',
      );
      if (!b) return;
      const box = drawer.querySelector('[data-document]'),
        key = box?.dataset.document,
        d = stageDocs[state.projectId + ':' + key];
      const a = b.dataset.wf;
      if (!visible(project())) {
        e.stopImmediatePropagation();
        return;
      }
      if (!a) {
        if (d && (d.notes?.some((n) => !n.result) || !box.querySelector('#offline')?.checked)) {
          e.stopImmediatePropagation();
          showToast('请先处理预评审意见并确认线下评审定稿', 'warn');
        }
        return;
      }
      e.stopImmediatePropagation();
      const root =
        drawer.querySelector('[data-v47-rich]') || b.closest('[data-v491-doc],.approval-decision');
      if (!root) return;
      if (a === 'full') {
        if (box) {
          const host = box.parentElement;
          host.classList.toggle('wf-full');
          b.textContent = host.classList.contains('wf-full') ? '退出全屏' : '全屏';
        } else {
          root.classList.toggle('wf-full');
          b.textContent = root.classList.contains('wf-full') ? '退出全屏' : '全屏';
        }
        return;
      }
      if (a === 'download') {
        if (!d)
          return download(
            (root.querySelector('[data-doc-editor]') || root).innerHTML,
            document.querySelector('#drawerTitle').textContent,
          );
        const v = versions(key, d)[Number(box.querySelector('#doc-version').value)];
        if (v) download(v.html, key + ' ' + v.version);
        return;
      }
      if (!d || !roles().length || d.sent) return;
      if (a === 'pre-note') {
        const text = box.querySelector('#pre-text').value.trim();
        if (!text) return;
        (d.notes ??= []).push({ text, at: now(), by: state.user.name, user: uid() });
        logEvent(project(), '提交预评审意见', key);
      } else {
        if (
          !(key.startsWith('requirement:')
            ? assigned('requirements', 'product')
            : canAuthor(App.designCurrentRecord().docType))
        )
          return;
        const n = d.notes[b.dataset.key],
          result = prompt('请输入处理结果')?.trim();
        if (!result || !n || n.result) return;
        Object.assign(n, { result, handler: state.user.name, handled: now() });
        logEvent(project(), '处理预评审意见', key);
      }
      box.outerHTML = documentPanel(
        key,
        d,
        !root.querySelector('[data-doc-editor]').isContentEditable,
      );
    },
    true,
  );
}
