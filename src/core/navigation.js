/** 视图切换：setView / projectView。 */
import { App } from './app.js';
import { showToast } from '../components/toast.js';
import { $ } from './dom.js';
import { state } from '../store/state.js';

export function setView(view) {
  if (state.view === 'project-overview' && view !== 'project-overview') {
    state.archiveOverview = null;
    state.overviewDocStage = null;
  }
  state.view = view;
  App.render();
  $('.workspace').scrollTop = 0;
}

export function projectView(view) {
  if (!state.projectId && state.user?.role!=='admin') {
    showToast('请先在项目集中选择一个具体项目', 'warn');
    setView('portfolio');
    return;
  }
  setView(view);
}
