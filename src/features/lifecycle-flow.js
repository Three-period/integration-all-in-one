import { uid, logEvent } from './scope.js';
import { saveBasic, newProjectForm, readProjectForm, projectAssignments } from '../pages/project/basic.js';
/** 统一 Mock 生命周期（V47）：阶段流转、角色门禁、项目创建与运营数据。 */
import { documentId, flowStore, getDevReview, getFlow } from '../store/lifecycle.js';
import { App } from '../core/app.js';
import { openDocumentDrawer, openModal, closeModal } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { esc } from '../core/dom.js';
import { projects } from '../data/projects.js';
import { latestAiRun } from './dev-review.js';
import { getReleaseGate } from './version-anchor.js';
import {
  designDocTypes,
  designKeysFor,
  isStageDone as isStageDoneRule,
  isStagePrereqMet as isStagePrereqMetRule,
} from '../domain/stages.js';
import { enabledDesignDocs } from '../domain/flow-cuts.js';
import { missingDesignReviews } from '../domain/design.js';
import { project, state } from '../store/state.js';

/* V55.4: the built-in thermal demo starts at development; an explicit Mock reset still starts from planning. */

export function logFlowNote(msg) {logEvent(project(),msg);
  getFlow().history.unshift({ at: new Date().toLocaleString('zh-CN'), text: msg });
}

/** 当前项目某阶段是否已完成（规则见 domain/stages.js），只读取该阶段需要的数据。 */
export function isStageDone(stage) {
  if (stage === 'design' && isStageDone('requirements')) {

    const enabled = requiredDesignDocs();
    if (
      enabled.length < projectDesignDocTypes().length &&
      !missingDesignReviews(enabled, state.designRecords || []).length
    )
      return true;
  }
  return isStageDoneRule(stage, {
    get flowSteps() {
      return getFlow().steps;
    },
    get dev() {
      return getDevReview();
    },
    get gate() {
      return getReleaseGate();
    },
  });
}

export function isStagePrereqMet(stage) {
  return isStagePrereqMetRule(stage, isStageDone);
}

function openProjectModal() {
  openModal(
    'v47-project',
    '新建项目',
    newProjectForm(),
    '<button class="btn" data-v47="cancel-modal">取消</button><button class="btn primary" data-v47="create-project">创建项目</button>',
  );
}

function createProject() {
  if (state.user.role !== 'project') return;
  const root = document.querySelector('#modalRoot.show .wf-basic[data-creating]');
  if (!root) return;
  const p = readProjectForm(root);
  var fields = [
    'name',
    'department',
    'product',
    'parentProject',
    'versionTypes',
    'softwareCode',
    'softwareType',
    'softwareDescription',
    'upgradeVersion',
    'repo',
  ];
  var missing = fields.find(function (k) {
    return !p[k];
  });
  if (missing) {
    showToast(
      '请补全必填字段：' +
        root
          .querySelector('[data-v47-field="' + missing + '"]')
          .closest('.v47-field')
          .querySelector('label').textContent,
      'warn',
    );
    return;
  }
  if(!p.start||!p.end||p.start>p.end)return showToast('请检查计划起止日期','warn')
  Object.assign(p, projectAssignments(root), {
    creator: state.user.name,
    manager: uid(),
    requiresPlan: true,
    period: p.start + ' — ' + p.end,
  });
  p.version ||= 'V1.0.0';
  const id = documentId('demo');
  const prefix = 'PRJ' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-';
  const usedCodes = new Set(Object.values(projects).map((row) => row.code));
  let sequence = Object.keys(projects).length + 1;
  let code = prefix + String(sequence).padStart(2, '0');
  while (usedCodes.has(code)) code = prefix + String(++sequence).padStart(2, '0');
  projects[id] = Object.assign(
    {
      code: code,
      type: '产品开发',
      owner: p.creator,
      ownerDetail: p.creator,
      start: p.createdAt,
      end: '2027-03-31',
      status: '待立项',
      flowStatus: '立项阶段',
      progress: 0,
      health: '健康',
      goal: p.softwareDescription,
      period: '演示项目',
    },
    p,
  );
  flowStore[id] = {
    steps: {},
    docs: {},
    history: [],
    created: true,
    version: p.version || 'V1.0',
    designType: root.querySelector('[data-project-type]').value,
  };
  state.editBasic = state.basicDirty = false;
  state.basicTab = 'basic';
  state.projectId = id;logEvent(project(),'创建项目',p.name);
  state.projectSection = 'basic';
  state.lifecycleStage = 'planning';
  state.view = 'project-basic';
  closeModal();
  App.render();
  showToast('项目创建成功；现在可以从立项开始演示');
}

export const DEMO_DESIGN_TYPE = 'II';

export function projectDesignType() {
  return getFlow().designType || DEMO_DESIGN_TYPE;
}

export function designKeysForProject() {
  return designKeysFor(projectDesignType());
}

/** 当前项目设计阶段需要评审的文档类型（含软件规格书），按评审先后排列。 */
export function requiredDesignDocs() {
  return enabledDesignDocs(projectDesignDocTypes(), project()?.flowCuts);
}

export function projectDesignDocTypes() {
  return designDocTypes(projectDesignType());
}

/** V47 统一 Mock 生命周期与角色门禁 */
export function initLifecycleFlow() {
  App.openAiResultsEvidence = function () {
    var d = getDevReview(),
      r = latestAiRun();
    var names = ['文件一致性', '文件正确性', '方案与代码一致性', '点检项检查'];
    var aiIssues = d.issues.filter(function (issue) {
      return (
        issue.source === 'AI 检视' &&
        (issue.commit === d.commit || issue.recheckedCommit === d.commit)
      );
    });
    function row(title, detail) {
      return (
        '<div class="v47-ai-item"><b>' + esc(title) + '</b><small>' + esc(detail) + '</small></div>'
      );
    }
    // Show example evidence only where a current-Commit AI check actually exists.
    // The illustrative Mock rows below do not imply real GitLab or model execution.
    function detailFor(index, check) {
      if (!check) return row('尚未执行', '当前 Commit 无此项 AI 检视结果，不展示已完成结论。');
      var info = row(
        '检查结果：' + check.result,
        'AI 批次 ' + r.id + ' · ' + (check.detail || '未提供详细说明'),
      );
      if (check.result !== '通过')
        return info + row('待核实', '本项尚未通过，不能标记为 AI 已检视通过。');
      var examples = [
        [
          row('src/device/connection.ts', 'Mock：文件与 Commit 匹配'),
          row('config/reconnect.yaml', 'Mock：文件存在且版本匹配'),
          row('interfaces/device.proto', 'Mock：接口文件核对完成'),
        ],
        [
          row('config/reconnect.yaml', 'Mock：语法与引用检查通过'),
          row('src/device/connection.ts', 'Mock：基础格式、导入关系检查通过'),
          row('interfaces/device.proto', 'Mock：依赖与字段完整性检查通过'),
        ],
        [row('D-009 · 断线重试规则一致', 'Mock：已执行方案与代码一致性检查并通过')],
        [
          row('R-017 · 异常状态回收', 'Mock：通过'),
          row('N-021 · 错误日志追踪标识', 'Mock：通过'),
          row('R-025 · 函数长度阈值', 'Mock：通过'),
          row('R-031 · 重复逻辑', 'Mock：通过'),
          row('N-013 · 接口异常错误码', 'Mock：通过'),
          row('D-009 · 设计与代码一致性', 'Mock：通过'),
        ],
      ];
      var rows = examples[index].join('');
      if (index === 2 && aiIssues.length) {
        rows += aiIssues
          .map(function (issue) {
            return row(
              issue.id + ' · ' + issue.title + ' · ' + issue.status,
              '对应依据：' +
                (issue.evidence || '未提供') +
                '；原 Commit：' +
                issue.commit +
                '；当前 Commit：' +
                d.commit +
                '；整改或复检：' +
                (issue.recheckedAt || issue.verdict || issue.reply || '待处理'),
            );
          })
          .join('');
      }
      return (
        info +
        row('下列是已完成检查的 Mock 明细', '仅用于原型展示，不代表真实文件已接受 AI 检视。') +
        rows
      );
    }
    var notice =
      '<div class="notice">当前 Commit：' +
      esc(d.commit || '未关联') +
      ' · AI 批次：' +
      esc(r ? r.id : '尚未执行') +
      '。点击任一检查项展开该项下一级详情；仅显示当前 Commit 的 AI 检视状态。演示数据（Mock）。</div>';
    var groups = names
      .map(function (name, i) {
        var check =
          r && Array.isArray(r.checks)
            ? r.checks.find(function (item) {
                return item.name === name;
              }) || r.checks[i]
            : null;
        var result = check ? check.result : '未执行';
        return (
          '<div class="v47-ai-group"><button type="button" class="v47-ai-trigger" data-v47="ai-expand" data-ai="' +
          i +
          '" aria-expanded="false"><b>' +
          (i + 1) +
          '. ' +
          esc(name) +
          '</b><span>' +
          esc(result) +
          '　⌄</span></button>' +
          '<div class="v47-ai-body" data-ai-detail="' +
          i +
          '" hidden>' +
          detailFor(i, check) +
          '</div></div>'
        );
      })
      .join('');
    openDocumentDrawer(
      'AI 四类检查 · 文件/规则/整改闭环',
      '<div class="review-evidence-detail"><h4>AI 执行记录</h4>' +
        (d.runs
          .filter((x) => x.commit === d.commit)
          .slice()
          .reverse()
          .map((x) => row(x.id, [x.commit, x.result, x.at].filter(Boolean).join(' · ')))
          .join('') || row('未执行', '当前版本暂无批次')) +
        notice +
        groups +
        '</div>',
    );
  };
  document.addEventListener(
    'click',
    function (e) {
      var node = e.target.closest('[data-v47], [data-action="new-project"]');
      if (!node) return;
      if (node.dataset.action === 'new-project') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if(state.user.role==='project')openProjectModal();
        return;
      }
      var a = node.dataset.v47;
      if (!a) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (a === 'go-home') {
        state.view = 'dashboard';
        App.render();
        return;
      }
      if (a === 'cancel-modal') {
        closeModal();
        return;
      }
      if (a === 'create-project') {
        createProject();
        return;
      }
      if (a === 'save-basic') {
        saveBasic();
        return;
      }
      if (a === 'ai-expand') {
        var target = document.querySelector('[data-ai-detail="' + node.dataset.ai + '"]');
        if (target) target.hidden = !target.hidden;
        return;
      }
    },
    true,
  );
}
