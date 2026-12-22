import { adminViews } from '../pages/admin.js';
import { isAdmin, selectScope } from '../features/scope.js';
import { enhanceView } from '../features/platform.js';
/** 根渲染：按 state.view 渲染当前页面、侧边栏与面包屑。 */
import { removeDeletedProjectSamples } from '../data/projects.js';
import { renderAssetGallery } from '../pages/assets.js';
import { refreshApprovalDetail } from '../features/stage-approval.js';
import { App } from '../core/app.js';
import { bindPageEvents } from './events.js';
import { $ } from '../core/dom.js';
import { renderAdjustment } from '../pages/adjustment/adjustment.js';
import { renderPortfolio } from '../pages/portfolio.js';
import { renderProjectOverview } from '../pages/project/overview.js';
import { openCustomizer } from '../pages/workbench/customizer.js';
import {
  renderCalendar,
  renderContacts,
  renderFlows,
  renderMyDocs,
  renderTasks,
  renderWorkbench,
} from '../pages/workbench/workbench.js';
import { reconcileProjectSelection, state } from '../store/state.js';

// 先按角色选择允许的数据入口，再调用对应视图。示例页不会回退到真实业务项目。
const sharedViews = {
  calendar: renderCalendar,
  'asset-gallery': renderAssetGallery,
};
const businessViews = {
  dashboard: renderWorkbench,
  tasks: renderTasks,
  flows: renderFlows,
  contacts: renderContacts,
  docs: renderMyDocs,
  portfolio: renderPortfolio,
  'project-basic': () => App.renderProjectBasic(),
  'project-overview': renderProjectOverview,
  'project-lifecycle': () => App.renderLifecycle(),
  'project-adjustment': renderAdjustment,
  'ops-projects': () => App.renderOps2(),
  'ops-people': () => App.renderOps2(),
  'ops-resources': () => App.renderOps2(),
  'ops-review': () => App.renderOps2(),
};

function renderPage(view) {
  if (Object.hasOwn(sharedViews, view)) return sharedViews[view]();
  const routes = isAdmin() ? adminViews : businessViews;
  return Object.hasOwn(routes, view) ? routes[view](view) : '';
}

function render() {
  if (!isAdmin()) reconcileProjectSelection();
  selectScope();
  // 只读标记由全生命周期页按当前阶段重新设置。
  document.body.removeAttribute('data-stage-readonly');
  App.renderSidebar();
  $('#crumb').innerHTML = App.crumb().replace(' / ', ' / <strong>') + '</strong>';
  $('#appView').innerHTML = renderPage(state.view);
  removeDeletedProjectSamples($('#appView'));
  enhanceView();
  bindPageEvents();
  refreshApprovalDetail();
  if (state.customizerOpen) openCustomizer();
}
App.render = render;
