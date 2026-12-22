import { visible } from '../features/scope.js';
/** 运营看板：项目、资源与 AI 检视运营。 */
import { can } from '../domain/permissions.js';
import { App } from '../core/app.js';
import { operationBoards } from '../data/operations.js';
import { bindResourceEvents, renderResources } from './resources.js';
import { showToast } from '../components/toast.js';
import { projects } from '../data/projects.js';
import { setView } from '../core/navigation.js';
import { renderReviewOperations } from './review/reviewer-tasks.js';
import { state } from '../store/state.js';

function ops2Tabs() {
  return `<div class="ops2-tabs">${operationBoards.map(([tab, title]) => `<button class="ops2-tab ${state.view === 'ops-' + tab ? 'active' : ''}" data-nav="ops-${tab}">${title}</button>`).join('')}</div>`;
}

export function ops2Metric(label, value, foot, kind) {
  return (
    '<div class="ops2-metric ' +
    (kind || '') +
    '"><div class="ops2-metric-label">' +
    label +
    '</div><div class="ops2-metric-value">' +
    value +
    '</div><div class="ops2-metric-foot">' +
    foot +
    '</div></div>'
  );
}

function ops2ProjectButton(id, name, meta) {
  if (!visible(projects[id])) return '';
  return (
    '<button class="ops2-project-chip" data-ops2-action="open-project" data-ops2-project="' +
    id +
    '"><b>' +
    name +
    '</b><small>' +
    meta +
    '</small></button>'
  );
}

function ops2ProjectBoard() {
  return (
    '<div class="ops2-grid cols-2"><div class="ops2-card"><div class="ops2-card-head"><strong>项目健康度矩阵</strong></div><div class="ops2-matrix"><div class="ops2-quadrant good"><strong>高进度 · 高质量</strong>' +
    ops2ProjectButton('thermal', '液冷控制算法', '进度 72% · 质量 94%') +
    '</div><div class="ops2-quadrant mid"><strong>低进度 · 高质量</strong>' +
    ops2ProjectButton('gateway', '边缘网关适配', '进度 48% · 质量 91%') +
    '</div><div class="ops2-quadrant bad"><strong>高进度 · 低质量</strong>' +
    ops2ProjectButton('cloud', '设备云平台 3.0', '进度 81% · 质量 68%') +
    '</div><div class="ops2-quadrant bad"><strong>低进度 · 低质量</strong>' +
    ops2ProjectButton('algorithm', '智能温控预研', '进度 39% · 质量 62%') +
    '</div></div></div><div class="ops2-card"><div class="ops2-card-head"><strong>重点项目关注</strong></div><div class="ops2-card-body"><div class="ops2-list"><div class="ops2-list-row" data-sample-projects="algorithm"><span class="mini-avatar">液</span><div class="grow"><strong>液冷控制算法预研</strong><small>王凯 · 进度 72% · 更新于刚刚</small></div><span class="tag orange">设备延期</span></div><div class="ops2-list-row" data-sample-projects="cloud"><span class="mini-avatar">云</span><div class="grow"><strong>设备云平台 3.0</strong><small>陈思 · 进度 81% · 更新于 10 分钟前</small></div><span class="tag red">质量风险</span></div><div class="ops2-list-row" data-sample-projects="gateway"><span class="mini-avatar">网</span><div class="grow"><strong>边缘网关适配</strong><small>赵敏 · 进度 48% · 更新于 18 分钟前</small></div><span class="tag blue">正常</span></div></div></div></div></div><div class="ops2-grid cols-2" style="margin-top:12px"><div class="ops2-card"><div class="ops2-card-head"><strong>延期风险预警</strong><span class="tag red">3 项异常</span></div><div class="ops2-card-body"><div class="ops2-alert" data-sample-projects="thermal"><b>整机联调环境交付延期</b><span>关键路径阻塞 · 已滞留 3 天 · 责任人：王凯</span></div><div class="ops2-alert" data-sample-projects="cloud"><b>设备云平台 3.0 · 版本验收即将逾期</b><span>里程碑：测试报告审核 · 剩余 2 天 · 责任人：赵敏</span></div><div class="ops2-alert" data-sample-projects="gateway"><b>边缘网关适配 · 接口联调任务阻塞</b><span>预计影响发布节点 · 责任人：李明</span></div></div></div><div class="ops2-card"><div class="ops2-card-head"><strong>质量趋势图</strong></div><div class="ops2-trend"><div class="ops2-trend-col"><i style="height:45%"></i><i class="alt" style="height:62%"></i></div><div class="ops2-trend-col"><i style="height:58%"></i><i class="alt" style="height:68%"></i></div><div class="ops2-trend-col"><i style="height:72%"></i><i class="alt" style="height:76%"></i></div><div class="ops2-trend-col"><i style="height:80%"></i><i class="alt" style="height:86%"></i></div><div class="ops2-trend-col"><i style="height:88%"></i><i class="alt" style="height:92%"></i></div></div><div class="ops2-xlabels"><span>4月</span><span>5月</span><span>6月</span><span>7月</span><span>8月</span></div><div class="ops2-legend"><span><i></i>发布通过率</span><span><i class="alt"></i>缺陷闭环率</span></div></div></div><div class="ops2-grid cols-2" style="margin-top:12px"><div class="ops2-card"><div class="ops2-card-head"><strong>缺陷闭环监控</strong><span class="tag red">未关闭 12</span></div><div class="ops2-card-body"><div class="ops2-list"><div class="ops2-list-row" data-sample-projects="thermal"><span class="tag red">严重</span><div class="grow"><strong>高并发设备消息上报丢包</strong><small>DFT-202608-0198 · 已超期 3 天 · 孙宁</small></div><button class="op" data-ops2-action="notify" data-ops2-person="孙宁">提醒</button></div><div class="ops2-list-row" data-sample-projects="thermal"><span class="tag orange">一般</span><div class="grow"><strong>断线重连状态同步延迟</strong><small>DFT-202608-0197 · 待处理 · 李明</small></div><button class="op" data-ops2-action="notify" data-ops2-person="李明">提醒</button></div></div></div></div><div class="ops2-card"><div class="ops2-card-head"><strong>测试进度总览</strong></div><div class="ops2-table-wrap"><table class="ops2-table"><thead><tr><th>项目</th><th>用例总数</th><th>已执行</th><th>通过</th><th>失败</th><th>剩余</th></tr></thead><tbody><tr data-sample-projects="algorithm"><td>液冷控制算法</td><td>128</td><td>105</td><td class="up">96</td><td class="down">9</td><td>23</td></tr><tr data-sample-projects="cloud"><td>设备云平台 3.0</td><td>96</td><td>80</td><td class="up">73</td><td class="down">7</td><td>16</td></tr><tr data-sample-projects="gateway"><td>边缘网关适配</td><td>64</td><td>42</td><td class="up">38</td><td class="down">4</td><td>22</td></tr></tbody></table></div></div></div>'
  );
}

function ops3ProjectAnalytics() {
  return '<section class="ops3-analysis"><div class="ops3-grid"><div class="ops2-card ops3-card"><div class="ops2-card-head"><strong>项目状态分布</strong></div><div class="ops3-card-body"><div class="ops3-ring-layout"><div class="ops3-ring"><span><b>24</b><small>项目总数</small></span></div><div class="ops3-legend"><div><i class="blue"></i><span>进行中</span><b>16 · 67%</b></div><div><i class="light-blue"></i><span>已完成</span><b>5 · 21%</b></div><div><i class="orange"></i><span>待开始</span><b>2 · 8%</b></div><div><i class="red"></i><span>已延期</span><b>1 · 4%</b></div></div></div></div></div><div class="ops2-card ops3-card"><div class="ops2-card-head"><strong>项目类型分布</strong></div><div class="ops3-card-body"><div class="ops3-hbars"><div class="ops3-hbar"><span>产品开发</span><div><i style="width:92%"></i></div><b>10</b></div><div class="ops3-hbar"><span>预研项目</span><div><i style="width:66%"></i></div><b>7</b></div><div class="ops3-hbar"><span>紧急定制</span><div><i class="orange" style="width:42%"></i></div><b>4</b></div><div class="ops3-hbar"><span>设备适配</span><div><i class="light" style="width:30%"></i></div><b>3</b></div></div><div class="ops3-card-note"><span>产品开发占比最高</span><b>41.7%</b></div></div></div><div class="ops2-card ops3-card"><div class="ops2-card-head"><strong>项目健康等级</strong></div><div class="ops3-card-body"><div class="ops3-health"><div><span class="ops3-health-label"><i class="good"></i>健康</span><b>14</b><em>58%</em></div><div><span class="ops3-health-label"><i class="normal"></i>关注</span><b>7</b><em>29%</em></div><div><span class="ops3-health-label"><i class="warn"></i>预警</span><b>2</b><em>8%</em></div><div><span class="ops3-health-label"><i class="danger"></i>高风险</span><b>1</b><em>4%</em></div></div><div class="ops3-stacked"><i class="good" style="width:58%"></i><i class="normal" style="width:29%"></i><i class="warn" style="width:8%"></i><i class="danger" style="width:5%"></i></div></div></div></div><div class="ops3-grid ops3-grid-wide"><div class="ops2-card ops3-card"><div class="ops2-card-head"><strong>月度交付计划与实际</strong></div><div class="ops3-card-body"><div class="ops3-vchart"><div class="ops3-vitem"><div><i style="height:62%"></i><i class="alt" style="height:45%"></i></div><span>4月</span></div><div class="ops3-vitem"><div><i style="height:76%"></i><i class="alt" style="height:58%"></i></div><span>5月</span></div><div class="ops3-vitem"><div><i style="height:84%"></i><i class="alt" style="height:70%"></i></div><span>6月</span></div><div class="ops3-vitem"><div><i style="height:72%"></i><i class="alt" style="height:64%"></i></div><span>7月</span></div><div class="ops3-vitem"><div><i style="height:94%"></i><i class="alt" style="height:82%"></i></div><span>8月</span></div></div><div class="ops3-chart-legend"><span><i></i>计划交付</span><span><i class="alt"></i>实际交付</span><b>本月按时交付率 92%</b></div></div></div><div class="ops2-card ops3-card"><div class="ops2-card-head"><strong>风险与质量分布</strong></div><div class="ops3-card-body"><div class="ops3-risk-row"><span>高风险项目</span><div><i class="danger" style="width:22%"></i></div><b class="down">3</b></div><div class="ops3-risk-row"><span>中风险项目</span><div><i class="warn" style="width:45%"></i></div><b>6</b></div><div class="ops3-risk-row"><span>低风险项目</span><div><i class="good" style="width:82%"></i></div><b>15</b></div><div class="ops3-divider"></div><div class="ops3-inline-stats"><div><small>缺陷闭环率</small><strong>86%</strong><span class="up">较上月 +8%</span></div><div><small>版本发布通过率</small><strong>94%</strong><span class="up">较上月 +4%</span></div><div><small>阻塞任务</small><strong class="down">7</strong><span>需重点跟进</span></div></div></div></div></div></section>';
}

function renderOps2() {
  if (!can(state.role, 'operations.view'))
    return '<section class="page ops2-page"><div class="notice warn">当前角色没有运营看板的查看权限。</div><button class="btn primary" data-v47="go-home">返回个人工作台</button></section>';
  const body =
    state.view === 'ops-review'
      ? renderReviewOperations()
      : state.view === 'ops-resources'
        ? renderResources()
        : ops3ProjectAnalytics() + ops2ProjectBoard();
  return '<section class="page"><div class="ops2-page">' + ops2Tabs() + body + '</div></section>';
}
App.renderOps2 = renderOps2;

export function initOperations() {
  bindResourceEvents();
  document.addEventListener('click', function (e) {
    var ops = e.target.closest('[data-ops2-action]');
    if (ops) {
      e.preventDefault();
      e.stopPropagation();
      var action = ops.dataset.ops2Action;
      if (action === 'open-project') {
        if (!projects[ops.dataset.ops2Project]) return;
        state.projectId = ops.dataset.ops2Project;
        setView('project-overview');
        return;
      }
      if (action === 'notify') {
        showToast('已向 ' + (ops.dataset.ops2Person || '负责人') + ' 发送提醒');
        return;
      }
    }
  });
}
