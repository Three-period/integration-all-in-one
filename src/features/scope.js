import { can } from '../domain/permissions.js';
import { ACCOUNTS } from '../data/accounts.js';
import { projects } from '../data/projects.js';
import { state, project } from '../store/state.js';
import { approvalRequests, flowStore } from '../store/lifecycle.js';
import { designDocTypes, requiredReviewerKeys } from '../domain/stages.js';
import { isCut } from '../domain/flow-cuts.js';

export const uid = () => state.user?.username;
export const personById = (id) => ACCOUNTS.find((a) => a.username === id);
export const nameOf = (id) => personById(id)?.name || '待补配';
export const settings = () =>
  (state.configuration ??= {
    people: {},
    fields: {},
    audit: [],
    tags: ['重点', '风险', '需协调'],
    reminders: true,
  });
export const profile = (id) => ({ ...personById(id), ...settings().people[id] });
export const isAdmin = () => state.user?.role === 'admin';
export const now = () => new Date().toLocaleString('zh-CN', { hour12: false });
export const standardTeam = () =>
  ACCOUNTS.filter((a) => !['admin', 'multi', 'dev2', 'qa2'].includes(a.username)).map((a) => ({
    id: a.username,
    post: profile(a.username).post || a.role,
    roles: [a.role],
    retro: a.role === 'project',
  }));
export const defaultApprovers = () => ({
  planning: 'director',
  requirements: 'rdlead',
  软件规格书: 'rdlead',
  软件架构设计: 'director',
  概要设计: 'rdlead',
  详细设计: 'rdlead',
  testing: 'testlead',
  systemTesting: 'systemlead',
});
export function initSamples() {
  for (const id of ['thermal', 'gateway', 'algorithm', 'cloud']) {
    const p = projects[id];
    if (!p || p.team) continue;
    const base = standardTeam();
    p.team =
      id === 'thermal'
        ? [
            ...base,
            { id: 'multi', roles: ['developer', 'product', 'tester'], post: 'developer' },
            { id: 'dev2', roles: ['developer'], post: 'developer' },
          ]
        : id === 'gateway'
          ? [
              ...base.filter((m) => m.id !== 'pjm'),
              { id: 'multi', roles: ['developer'], post: 'developer' },
            ]
          : base.filter((m) => (id === 'cloud' ? ['dev', 'qa'].includes(m.id) : m.id === 'pm'));
    if (id === 'thermal') {
      for (const m of p.team) if (['dev', 'pm', 'qa'].includes(m.id)) m.primary = m.roles;
      p.manager = 'pjm';
      p.reviewers = defaultApprovers();
      Object.assign(p, {
        version: p.version || 'V2.6',
        product: p.product || '智能温控平台',
        parentProject: p.parentProject || '智能温控平台',
        softwareType: p.softwareType || '应用软件',
        upgradeVersion: p.upgradeVersion || 'V2.6',
        softwareCode: p.softwareCode || 'TH-26',
      });
    }
  }
}
export function member(p, id = uid()) {
  return p?.team?.find((m) => m.id === id);
}
export function roles(p = project(), id = uid()) {
  if (!p || !id || profile(id).disabled || id === 'admin') return [];
  if (!p.team)
    return (p.owner === nameOf(id) || p.creator === nameOf(id)) &&
      personById(id)?.role === 'project'
      ? ['project']
      : [];
  return (member(p, id)?.roles || []).filter((r) => r !== 'project' || p.manager === id);
}
export function visible(p, id = uid()) {
  if (!p || !id || id === 'admin' || profile(id).disabled) return false;
  const a = profile(id);
  if (a.scope === 'member') return !!roles(p, id).length;
  if (a.scope === 'assigned') return !!roles(p, id).length || !!a.grants?.includes(p.code);
  return (
    !!roles(p, id).length ||
    !!a.grants?.includes(p.code) ||
    (a.role === 'rdDirector' &&
      ['软件一科', '软件二科', ...(a.depts || [])].includes(p.department)) ||
    (a.role === 'rdManager' && a.department === p.department) ||
    (!p.team && [p.owner, p.creator].includes(a.name))
  );
}
export const visibleEntries = () => Object.entries(projects).filter(([, p]) => visible(p));
export function manager(p = project()) {
  return roles(p).includes('project');
}
// Role defaults are evaluated against project membership, including existing projects
// saved before rdManager had retrospective access. Explicit grants remain valid.
export const defaultRetroAccess = (projectRoles = []) => projectRoles.some(r => can(r, 'retro.manage'));
export function canEditRetro(p = project(), id = uid()) {
  const rs = roles(p, id);
  return defaultRetroAccess(rs) || (rs.length > 0 && !!member(p, id)?.retro);
}
export function candidates(p, r) {
  return (p?.team || []).filter((m) => roles(p, m.id).includes(r)).map((m) => m.id);
}
export function designated(p, r) {
  const ids = candidates(p, r);
  return ids.length === 1 ? ids[0] : ids.find((id) => member(p, id)?.primary?.includes(r)) || '';
}
export function reviewerRoles(k) {
  return (
    {
      planning: ['rdDirector', 'rdManager'],
      requirements: ['rdManager'],
      软件架构设计: ['rdDirector'],
      testing: ['testManager'],
      systemTesting: ['systemTestManager'],
    }[k] || ['rdManager', 'rdDirector']
  );
}
export function reviewer(p, k) {
  const id = p.reviewers?.[k];
  return reviewerRoles(k).some((r) => roles(p, id || '').includes(r)) ? id : '';
}
export function missingReviewer(p, type) {
  return requiredReviewerKeys(type, p.flowCuts).find(k => !reviewer(p,k));
}
export const approvalKey = (req) => (req.stage === 'design' ? req.deliverable.docType : req.stage);
export function approvalRole(req) {
  const p = projects[req.projectId];
  if (!visible(p) || (req.recipient && req.recipient !== uid())) return '';
  return (
    roles(p).find(
      (r) =>
        req.approvers.includes(r) &&
        reviewerRoles(approvalKey(req)).includes(r) &&
        (req.recipient || reviewer(p, approvalKey(req)) === uid()),
    ) || ''
  );
}
export const mine = (req) => req.status === '待审核' && !!approvalRole(req);
export function workOwner(p, key, r) {
  const row = p.plan?.rows.find((t) => t.key === key && !t.invalid);
  return row ? row.owner : designated(p, r);
}
export function assigned(key, r, p = project()) {
  if (!roles(p).includes(r)) return false;
  const t = p?.plan?.rows.find((t) => t.key === key && !t.invalid);
  if (t?.done && key === 'coding')
    return t.owner === uid() && t.role === r && !p.plan.rows.find((x) => x.key === 'review')?.done;
  if (!t) return (!p?.requiresPlan || key === 'closing') && designated(p, r) === uid();
  return t.owner === uid() && t.role === r && !!t.active && !t.done;
}
export function canAuthor(type) {
  if (!type || type === '全部') return false;
  const p = project();
  const rows = p?.plan?.rows || [];
  const prior = rows.find((t) => t.key === 'design:' + type && !t.invalid);
  // 定稿快照保持只读。原主责可在发布前发起同类文档修订。
  if (prior?.done)
    return (
      p.status !== '已结项' &&
      !rows.some((t) => t.key === 'release' && t.done) &&
      prior.owner === uid() &&
      roles(p).includes(prior.role) &&
      (prior.role === 'developer' || (type === '软件规格书' && prior.role === 'product'))
    );

  return (
    assigned('design:' + type, 'developer') ||
    (type === '软件规格书' && assigned('design:' + type, 'product'))
  );
}
export function selectScope() {
  initSamples();
  if (isAdmin()) {
    if (
      ![
        'dashboard',
        'tasks',
        'calendar',
        'contacts',
        'docs',
        'portfolio',
        'asset-gallery',
        'settings',
        'project-basic',
        'project-overview',
        'project-lifecycle',
        'project-adjustment',
        'ops-projects',
        'ops-resources',
        'ops-review',
      ].includes(state.view)
    )
      state.view = 'dashboard';
    state.role = 'admin';
    state.projectId = null;
    return;
  }
  if (!visible(project())) {
    state.projectId = visibleEntries()[0]?.[0] || null;
    if (state.view.startsWith('project-')) state.view = 'portfolio';
  }
  const p = project();
  if (state.scopeId !== state.projectId) {
    state.basicTab = 'basic';
    state.editBasic = false;
    state.overviewTab = 'dashboard';
    state.showLive = false;
    state.scopeId = state.projectId;
    state.roleChoice = null;
    state.taskFilters = {};
  }
  const rs = roles();
  state.role = !state.view.startsWith('project-')
    ? state.user.role
    : rs.includes(state.roleChoice)
      ? state.roleChoice
      : rs.includes(state.user.role)
        ? state.user.role
        : rs[0] || 'observer';
  if (
    state.view === 'settings' ||
    (state.view.startsWith('ops-') && !can(state.user.role, 'operations.view'))
  )
    state.view = 'dashboard';
  if (p && ['reviewer', 'developer'].includes(state.role) && state.lastRole !== state.role)
    state.developmentView = state.role;
  state.lastRole = state.role;
}
export function logEvent(p, action, detail = '', kind = '操作', actor = uid()) {
  if (!p) return;
  (p.journal ??= []).unshift({
    action,
    detail,
    kind,
    actor,
    role: state.role,
    at: now(),
    version: p.version,
  });
}
export function reassignApprovals(p) {
  for (const req of approvalRequests.filter(
    (a) => a.projectId === state.projectId && a.status === '待审核',
  )) {
    const k = approvalKey(req),
      id = reviewer(p, k);
    if (req.recipient === id) continue;
    (req.transitions ??= []).push({ from: req.recipient, to: id, at: now() });
    req.recipient = id;
    req.approvers = reviewerRoles(k)
      .filter((r) => roles(p, id).includes(r))
      .slice(0, 1);
  }
}
export function roleForTask(p, role) {
  return roles(p).includes(role) ? role : null;
}
export const effectiveType = () => flowStore[state.projectId]?.designType || 'II';
