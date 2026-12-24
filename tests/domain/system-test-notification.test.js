import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.hoisted(() => { globalThis.document = { addEventListener: () => {} }; });
import { App } from '../../src/core/app.js';
import { ACCOUNTS } from '../../src/data/accounts.js';
import { projects } from '../../src/data/projects.js';
import { state } from '../../src/store/state.js';
import { getFlow, getDevReview, getVersionAnchor, approvalRequests } from '../../src/store/lifecycle.js';
import { initSamples, mine } from '../../src/features/scope.js';
import { personalRows, synchronizeApprovalNotices } from '../../src/features/schedule.js';
import { submitStageApproval, myPendingApprovals } from '../../src/features/stage-approval.js';
import { canAccessTestApproval } from '../../src/features/testing-access.js';
import { personalWidgets } from '../../src/pages/workbench/personal.js';
import { workflowData, restoreWorkflow } from '../../src/store/workflow-data.js';

vi.mock('../../src/components/toast.js', () => ({ showToast: vi.fn() }));

const as = username => {
  state.user = ACCOUNTS.find(a => a.username === username);
  state.role = state.user.role;
};
describe('整机测试正式送审跨角色通知', () => {
  let before;
  const commit = 'system-test-commit';
  const report = { id:'RPT-system-1', name:'整机测试报告', commit, result:'通过', status:'待评审', conclusion:'通过' };
  beforeEach(() => {
    before = structuredClone(workflowData());
    vi.stubGlobal('localStorage', { getItem: () => null });
    state.projectId = 'thermal';
    state.view = 'project-lifecycle';
    state.lifecycleStage = 'testing';
    state.testingSection = 'system';
    initSamples();
    as('systemqa');
    const p = projects.thermal;
    p.messages = {};
    p.plan = { rows:[{ key:'system', role:'systemTester', owner:'systemqa', active:true }] };
    getFlow().steps = { planning:true, requirements:true, design:true };
    Object.assign(getDevReview(), { commit, handoff:true, approval:{ commit } });
    Object.assign(getVersionAnchor(), { handoffCommit:commit, testReview:{ commit, status:'审核通过' }, systemTestReview:null });
    approvalRequests.splice(0);
    App.testReportRequirements = () => ({ missing:[], items:[{ kind:'system', row:report, ready:true }] });
    App.getSubmittedTestReports = () => [report];
  });
  afterEach(() => {
    restoreWorkflow(before, true);
    vi.unstubAllGlobals();
  });
  it('send creates the actual request and exactly one actionable notice for the configured supervisor', () => {
    expect(submitStageApproval('systemTesting')).toBe(true);
    expect(submitStageApproval('systemTesting')).toBe(false);
    const req = approvalRequests[0];
    expect(req.recipient).toBe('systemlead');
    expect(req.approvers).toEqual(['systemTestManager']);
    expect(getVersionAnchor().systemTestReview.requestId).toBe(req.id);
    const event = Object.values(projects.thermal.messages).find(m => m.key === req.id);
    expect(event).toMatchObject({ to:'systemlead', kind:'审核', key:req.id });
    synchronizeApprovalNotices('thermal');
    expect(Object.values(projects.thermal.messages).filter(m => m.key === req.id)).toHaveLength(1);
    as('systemlead');
    expect(myPendingApprovals()).toContain(req);
    expect(personalRows().find(t => t.key === req.id)).toMatchObject({ active:true, approval:true, role:'systemTestManager' });
    expect(personalWidgets().notices).toContain('整机测试报告');
    expect(personalWidgets().notices).toContain('去办理');
    expect(canAccessTestApproval(req.id,'decide')).toBe(true);
    expect(canAccessTestApproval(req.id,'confirm')).toBe(true);
    as('testlead');
    expect(mine(req)).toBe(false);
    expect(canAccessTestApproval(req.id,'decide')).toBe(false);
    expect(personalRows().some(t => t.key === req.id)).toBe(false);
  });
  it('restores a missing notice after formal submission without creating another request', () => {
    expect(submitStageApproval('systemTesting')).toBe(true);
    const req = approvalRequests[0];
    projects.thermal.messages = {};
    as('systemlead');
    expect(personalWidgets().notices).toContain('整机测试报告');
    synchronizeApprovalNotices('thermal');
    expect(approvalRequests).toHaveLength(1);
    expect(Object.values(projects.thermal.messages)).toEqual([expect.objectContaining({ to:'systemlead', key:req.id })]);
    expect(personalWidgets().notices.match(/整机测试报告/g)).toHaveLength(1);
  });
});
