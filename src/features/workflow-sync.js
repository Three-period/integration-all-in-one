import { canPreComment, canEditRequirement } from './requirement-pre-review.js';
import { editableRoles } from './team-management.js';
import {
  initSamples,
  visible,
  roles,
  isAdmin,
  assigned,
  manager,
  canAuthor,
  uid,
  workOwner,
} from './scope.js';
import { getFlow, approvalRequests, devReviewStore } from '../store/lifecycle.js';
import { synchronize, synchronizeApprovalNotices, seedThermalPlan } from './schedule.js';
import { project } from '../store/state.js';
function permitted(el) {
  const a = el.dataset,
    p = project();
  if (a.wf?.startsWith('settings-') || a.wf === 'field-add-confirm') return isAdmin();
  if (isAdmin()) return false;
  if (a.v47 === 'create-project') return state.user.role === 'project';
  if (
    a.approvalAction === 'confirm' ||
    a.wf === 'go-task' ||
    a.wf === 'finish' ||
    a.action === 'confirm-delete-project'
  )
    return true;
  if (!visible(p)) return false;
  if (a.preAction === 'comment') return canPreComment(a.preKey);
  if (a.teamAction === 'confirm') return editableRoles(p).length > 0;
  if (a.v47 === 'save-basic' || a.flowCut || el.hasAttribute('data-flow-cut')) return manager();
  if (a.wf && 'generate save-task save-bulk draft publish urge gantt-save preview'.split(' ').includes(a.wf))
    return manager();
  if (a.reqAction || a.reqPageAction || a.reqInlineField || a.reqInlineInput)
    return (
      canEditRequirement(state.reqDraftRecord?.id===state.reqSelected?state.reqDraftRecord:state.reqRecords?.find(x=>x.id===state.reqSelected)) || (a.reqPageAction&&state.reqSelected==='1000xxx'&&assigned('requirements','product'))
    );
  if (a.designDrawerAction || a.designInlineField)
    return (
      canAuthor(App.designCurrentRecord()?.docType) &&
      !['待评审', '评审通过', '已结束'].includes(App.designCurrentRecord()?.status)
    );
  if (a.designPageAction) return assigned('plan', 'tester');
  if (a.v35 || a.v5) {
    if (
      ['request-formal', 'approve', 'handoff', 'verdict', 'save-manual', 'offline-save'].includes(
        a.v35,
      )
    )
      return false;
    // 已发布后原编码主责仍需准备下一轮材料，提交时继续校验变更单、版本和 Commit。
    if (
      ['save-repo', 'save-self', 'submit-self', 'submit-smoke'].includes(a.v35) &&
      p.plan?.rows.some((t) => t.key === 'release' && t.done && !t.invalid)
    )
      return roles().includes('developer') && workOwner(p, 'coding', 'developer') === uid();
    const review = a.v5 && a.v5 !== 'dev-submit';
    return review
      ? roles().includes('reviewer') && workOwner(p, 'review', 'reviewer') === uid()
      : assigned('coding', 'developer');
  }
  if (a.releaseDrawerAction || a.closingPageAction) return roles().includes(state.role);
  if (a.approverStage) return false;
  return !state.view.startsWith('project-') || roles().includes(state.role) || a.wf === 'download';
}

import { App } from '../core/app.js';
import { currentUser } from '../core/auth.js';
import { showToast } from '../components/toast.js';
import { closeDrawer, closeModal } from '../components/overlays.js';
import { reconcileProjectSelection, state } from '../store/state.js';
import { projects } from '../data/projects.js';
import { onlineDocs } from '../store/lifecycle.js';
import { restoreWorkflow, workflowData } from '../store/workflow-data.js';

// Different preview directories may share an origin with the production prototype.
const storageKey = 'rd-platform:workflow:v1:' + new URL('.', document.baseURI).pathname;

// Existing handlers own all decisions and stage transitions. Only commands that
// commit business data need to enter the cross-tab transaction.
const commands = {
  'team-action': 'confirm',
  wf: 'field-add-confirm settings-people settings-fields settings-tags settings-notices note private generate save-task save-bulk draft preview publish urge gantt-save go-task finish download',
  action: 'confirm-delete-project open-testing-sample open-testing-task',
  feedback: 'submit close-verified',
  'approval-action': 'submit confirm',
  v47: 'create-project save-basic',
  'req-action': 'save submit comment pre-review',
  'pre-action': 'comment',
  'design-page-action': 'save-test-plan',
  'req-page-action': 'save submit create-and-continue',
  'design-drawer-action': 'save submit comment request-change pre-review',
  v35: 'save-repo save-self submit-self submit-smoke request-ai request-formal batch-fix confirm-fix mark-fix confirm-dispute-batch confirm-dispute verdict offline-save save-manual approve handoff',
  v5: 'dev-submit batch-feedback-save batch-noissue-save batch-meeting meeting-cancel meeting-save manual-save feedback-save approve',
  'v54-report': 'save submit',
  'doc-action': 'post-comment freeze-comment freeze-thread',
  'closing-page-action': 'save-form submit-form save-emergency dispatch-emergency',
  'release-drawer-action': 'save submit review-save review-submit',
  'testing-drawer-action': 'save submit save-defect submit-defect',
  'testing-page-action': 'modal-save execute-case',
  'change-drawer-action': 'save submit continue comment link',
  'risk-drawer-action': 'save submit continue close-risk comment link',
  'bug-drawer-action': 'save continue verify close-bug comment link',
};
const clickSelector =
  Object.entries(commands)
    .flatMap(([attribute, actions]) =>
      actions.split(' ').map((action) => '[data-' + attribute + '="' + action + '"]'),
    )
    .join(',') + ', [data-flow-cut]';
const changeSelector = [
  '[data-approver-stage]',
  '[data-req-inline-field]',
  '[data-req-inline-input]',
  '[data-design-inline-field]',
  '[data-change-inline]',
  '[data-risk-inline]',
  '[data-bug-inline]',
  '[data-testing-inline]',
].join(',');

// On plain HTTP, Web Locks may be unavailable. An empty IndexedDB read-write
// transaction provides the same origin-wide mutex. All business data lives in localStorage.
let mutexDB;
function withWriteLock(write) {
  if (navigator.locks) return navigator.locks.request(storageKey, write);
  mutexDB ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('rd-platform-write-lock', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('mutex');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return mutexDB.then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('mutex', 'readwrite');
        tx.objectStore('mutex').get(storageKey).onsuccess = () => {
          try {
            write();
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export function initWorkflowSync() {
  let lastValue;
  let replay = false;
  let dirtyInput;
  let pendingRender = false;
  const dirtyDocuments = new Set();

  // A form left open in another tab may refer to a superseded revision.
  const staleControls = new WeakSet();
  function markStale(next) {
    if (!lastValue || !currentUser()) return;
    const previous = JSON.parse(lastValue),
      id = state.projectId;
    const a = previous.projects[id],
      b = next.projects[id];
    const mark = (sel) => document.querySelectorAll(sel).forEach((e) => staleControls.add(e));
    const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
    if (isAdmin() && changed(previous.records?.configuration, next.records?.configuration))
      mark('[data-wf^="settings-"],[data-wf="field-add-confirm"]');
    if (!a || !b) return;
    if (
      changed(a.team, b.team) ||
      changed(a.reviewers, b.reviewers) ||
      changed(a.tags, b.tags) ||
      (document.querySelector('.wf-basic:not([disabled])') &&
        Object.keys(a).some((k) => typeof a[k] === 'string' && a[k] !== b[k]))
    )
      mark('[data-v47=save-basic]');
    if (a.plan?.version !== b.plan?.version || changed(a.planDraft, b.planDraft))
      mark('[data-wf=save-task],[data-wf=save-bulk],[data-wf=publish]');
    const key = document.querySelector('#drawer.show [data-document]')?.dataset.document;
    if (key && changed(previous.stageDocs?.[id + ':' + key], next.stageDocs?.[id + ':' + key]))
      mark(
        '[data-design-drawer-action=save],[data-design-drawer-action=submit],[data-req-action=save],[data-req-action=submit]',
      );
    if (changed(a.retro, b.retro)) mark('[data-release-drawer-action^=review-]');
  }
  function readLatest() {
    const value = localStorage.getItem(storageKey);
    if (value === lastValue) return false;
    if (value) {
      const next = JSON.parse(value);
      markStale(next);
      restoreWorkflow(next);
      const openProjectWasDeleted =
        !isAdmin() && state.view.startsWith('project-') && !projects[state.projectId];
      const modalProject = document.querySelector('#modalRoot.show [data-owner-project]')?.dataset
        .ownerProject;
      const drawerProject = document.querySelector('#drawer.show')?.dataset.ownerProject;
      const drawerDeleted = openProjectWasDeleted || (drawerProject && !projects[drawerProject]);
      if (drawerDeleted || (modalProject && !projects[modalProject])) {
        if (drawerDeleted) {
          closeDrawer();
          document.querySelector('#drawerBody').replaceChildren();
          document.querySelector('#drawerFoot').replaceChildren();
        }
        closeModal();
        document.querySelector('#modalRoot').replaceChildren();
        dirtyInput = null;
        pendingRender = true;
      }
      if (!isAdmin()) reconcileProjectSelection();
      if (state.user && !isAdmin() && !visible(project())) {
        closeDrawer();
        document.querySelector('#drawerBody').replaceChildren();
        document.querySelector('#drawerFoot').replaceChildren();
        document.querySelector('#modalRoot').replaceChildren();
        dirtyDocuments.clear();
        closeModal();
        dirtyInput = null;
        pendingRender = true;
      }
    }
    lastValue = value;
    return !!value;
  }

  function renderIfReady() {
    if (
      !pendingRender ||
      !currentUser() ||
      dirtyInput?.isConnected ||
      document.querySelector('#drawer.show, #modalRoot.show')
    )
      return;
    pendingRender = false;
    App.render();
  }

  function receive() {
    try {
      if (readLatest()) pendingRender = true;
      renderIfReady();
    } catch {
      showToast('无法读取共享记录，请检查此站点的浏览器存储。', 'warn');
    }
  }

  function transact(event) {
    if (replay || !currentUser()) return;
    const target = event.target;
    const control = target.closest(event.type === 'click' ? clickSelector : changeSelector);
    if (!control || control.disabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const actor = currentUser().username;
    const form = control.closest('#drawer, #modalRoot, #appView');
    const type = event.type;
    const projectAtClick = state.view.startsWith('project-') ? state.projectId : null;
    withWriteLock(() => {
      // A queued double click or a closed form must not execute on a different screen.
      if (!control.isConnected || control.disabled || currentUser()?.username !== actor) return;
      if (readLatest()) pendingRender = true;
      if (!control.isConnected || (projectAtClick && !projects[projectAtClick])) {
        renderIfReady();
        return;
      }
      if (staleControls.has(control)) {
        showToast('其他窗口已修改记录，请重新打开后核对', 'warn');
        return;
      }
      if (!permitted(control) || (projectAtClick && projectAtClick !== state.projectId)) {
        showToast('当前账号无办理权限或任务已转交', 'warn');
        return;
      }
      const actionId =
        control.dataset.pid ||
        approvalRequests.find((r) => r.id === control.dataset.id)?.projectId ||
        state.projectId;
      const before = JSON.stringify(workflowData());

      if (
        control.dataset.v35 &&
        roles().includes('developer') &&
        state.view === 'project-lifecycle'
      ) {
        const dev = devReviewStore[state.projectId];
        if (dev && !dev.commit) dev.developer = state.user.name;
      }
      for (const box of control.hasAttribute('data-doc-action') ? [] : dirtyDocuments) {
        if (!box.isConnected) dirtyDocuments.delete(box);
        else if (form?.contains(box) && onlineDocs[box.dataset.v33Key]) {
          onlineDocs[box.dataset.v33Key].html = box.querySelector('.v33-doc-content').innerHTML;
          dirtyDocuments.delete(box);
        }
      }
      replay = true;
      try {
        const EventType = type === 'click' ? MouseEvent : Event;
        target.dispatchEvent(new EventType(type, { bubbles: true, cancelable: true }));
      } finally {
        replay = false;
      }
      if (!isAdmin() && JSON.stringify(workflowData()) !== before) {
        synchronize(actionId);
        if (state.projectId !== actionId) synchronize(state.projectId);
        if (
          ['dashboard', 'tasks', 'project-overview', 'calendar'].includes(state.view) &&
          !document.querySelector('#modalRoot.show,#drawer.show')
        )
          App.render();
      }
      const next = JSON.stringify(workflowData());
      if (next !== before) {
        try {
          localStorage.setItem(storageKey, next);
          lastValue = next;
        } catch (error) {
          restoreWorkflow(JSON.parse(before), true);
          document.querySelector('#toastRoot').replaceChildren();
          App.render();
          throw error;
        }
      }
      if (!dirtyInput?.isConnected || (type === 'change' && target === dirtyInput))
        dirtyInput = null;
      renderIfReady();
    }).catch(() => showToast('共享记录未能保存，请检查浏览器存储后重试。', 'warn'));
  }

  try {
    readLatest();
    if (!lastValue && state.projectId === 'thermal' && projects.thermal) {
      initSamples();
      getFlow();
      seedThermalPlan();
      synchronize('thermal');
    }
  } catch {
    showToast('共享记录暂不可读取，请检查此站点的浏览器存储。', 'warn');
  }
  App.refreshSchedule = () =>
    withWriteLock(() => {
      if (!currentUser() || isAdmin()) return;
      readLatest();
      const before = JSON.stringify(workflowData());
      for (const [id, p] of Object.entries(projects)) if (visible(p)) {
        if (p.plan) synchronize(id);
        else synchronizeApprovalNotices(id);
      }
      const next = JSON.stringify(workflowData());
      if (next !== before) {
        localStorage.setItem(storageKey, next);
        lastValue = next;
        App.render();
      }
    });
  window.addEventListener('click', transact, true);
  window.addEventListener('change', transact, true);
  window.addEventListener('storage', (e) => {
    if (e.storageArea === localStorage && (e.key === storageKey || e.key === null)) receive();
  });
  window.addEventListener('pageshow', receive);
  window.addEventListener('focus', receive);
  document.addEventListener('input', (e) => {
    if (
      e.target.closest('#appView') &&
      !e.target.matches('input[type=checkbox]') &&
      !e.target.closest('[data-doc-comment-form]')
    )
      dirtyInput = e.target;
    const box = e.target.matches('[data-doc-editor]') && e.target.closest('.v33-doc');
    if (box) dirtyDocuments.add(box);
  });
  const overlays = new MutationObserver(renderIfReady);
  for (const id of ['drawer', 'modalRoot']) {
    overlays.observe(document.getElementById(id), { attributes: true, attributeFilter: ['class'] });
  }
}
