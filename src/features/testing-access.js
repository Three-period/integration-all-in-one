import { state } from '../store/state.js';
import { mine } from './scope.js';
import { approvalRequests } from '../store/lifecycle.js';
import { can } from '../domain/permissions.js';
import { canExecuteTest } from './test-stage-access.js';

const viewerControls = ['[data-wf=full]','[data-wf=download]',
  '[data-testing-page-action="section"]',
  '[data-testing-page-action="open-case"]',
  '[data-testing-page-action="open-defect"]',
  '[data-testing-drawer-action="tab"]',
  '[data-testing-drawer-action="toast"]',
  '[data-testing-drawer-action="cancel"]',
  '[data-testing-page-action="reset"]',
  '[data-testing-page-action="reset-defects"]',
  '[data-testing-page-action="defect-filter"]',
  '[data-testing-filter]',
  '[data-testing-search]',
  '[data-testing-defect-search]',
  '[data-v54-report="open"]',
  '[data-v54-report="close"]',
  '[data-v54-report="clear"]',
  '[data-v54-report-filter]',
  '[data-v54-report-query]',
  '[data-v37-report-tab]',
  '[data-feedback="view-defect"]',
  '[data-doc-action="open-comments"]',
  '[data-doc-action="close-comments"]',
  '[data-action="close-drawer"]',
  '[data-action="close-modal"]',
  'a[href]',
].join(',');

// Access to the return form does not grant access to testing execution or regression.
const returnEntry = '[data-feedback="open-return"]:not([data-id])';
const returnModal = '#modalRoot.show:has([data-feedback="submit"]:not([data-id]))';
const returnFormControls =
  '[data-return-field], [data-return-kind], [data-return-target], [data-feedback="submit"]:not([data-id])';

// Only the assigned reviewer may open or act on a pending test approval.
// Testing execution permissions are intentionally independent of approval permissions.
export function canAccessTestApproval(id, action) {
  if (!['goto', 'decide', 'confirm'].includes(action)) return false;
  const req = approvalRequests.find(r => r.id === id);
  return !!req && ['testing', 'systemTesting'].includes(req.stage) && mine(req);
}
function isAllowed(el) {
  if (el.hasAttribute('data-approval-action') &&
      canAccessTestApproval(el.dataset.id, el.dataset.approvalAction)) return true;
  if (canExecuteTest('system')) {
    if (
      el.matches(
        '[data-approval-action="submit"][data-stage="systemTesting"], [data-v54-report="new"][data-kind="system"], [data-testing-page-action="create-defect"]',
      )
    )
      return true;
    if (
      el.closest('#drawer') &&
      document.querySelector(
        '#drawerBody [data-v491-doc="system"], #drawerBody [data-edit-system-defect]',
      )
    )
      return true;
    if (
      el.matches('[data-feedback][data-kind="system"]') ||
      el.closest('#modalRoot.show:has([data-feedback="submit"][data-kind="system"])')
    )
      return true;
  }
  return (
    el.matches(viewerControls) ||
    (can(state.role, 'testing.returnToDevelopment') &&
      (el.matches(returnEntry) || (el.closest(returnModal) && el.matches(returnFormControls))))
  );
}

function isViewer() {
  return (
    state.view === 'project-lifecycle' &&
    state.lifecycleStage === 'testing' &&
    !can(state.role, 'testing.execute')
  );
}

export function initTestingAccess() {
  // Report tabs and case/defect drawers replace their controls after the page has rendered.
  const scope = [
    '.stage-block',
    '#drawer.show:has([data-testing-drawer-action], [data-v54-report], [data-v37-report-tab])',
    '#modalRoot.show:has([data-return-field], [data-testing-page-action])',
  ].join(',');
  const rootIds = ['appView', 'drawer', 'modalRoot'];
  function apply() {
    if (!isViewer()) return;
    for (const root of document.querySelectorAll(scope)) {
      for (const el of root.querySelectorAll(
        'input,select,textarea,button,[contenteditable="true"]',
      )) {
        if (isAllowed(el)) continue;
        if (el.isContentEditable) el.contentEditable = 'false';
        else el.disabled = true;
      }
    }
  }
  const observer = new MutationObserver(apply);
  for (const id of rootIds)
    observer.observe(document.getElementById(id), { subtree: true, childList: true });
  for (const event of ['click', 'change', 'beforeinput', 'input', 'submit']) {
    window.addEventListener(
      event,
      (e) => {
        if (!isViewer() || !e.target.closest(scope)) return;
        const el = e.target.closest(
          'button,input,textarea,select,a,[contenteditable],[data-testing-page-action]',
        );
        if (!el || isAllowed(el)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }
}
