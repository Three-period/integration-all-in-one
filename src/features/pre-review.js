import { project } from '../store/state.js';
import { visible, logEvent } from './scope.js';
import { btn } from '../pages/project/plans.js';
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
      if (!box.querySelector('[data-wf=download]'))
        box.insertAdjacentHTML('afterbegin', btn('download', '下载当前版本'));
    }
  }).observe(drawer, { childList: true, subtree: true });
  window.addEventListener('click', (e) => {
    const button = e.target.closest('[data-wf=download]');
    if (!button) return;
    e.stopImmediatePropagation();
    if (!visible(project())) return;
    const root = button.closest('[data-v491-doc],.approval-decision');
    if (root) download((root.querySelector('[data-doc-editor]') || root).innerHTML, document.querySelector('#drawerTitle').textContent);
  }, true);
}
