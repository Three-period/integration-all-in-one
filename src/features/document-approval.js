/** 文档驱动的阶段审批与报告列表（V54）。 */
import { openDeliverableApproval } from './stage-approval.js';
import { App } from '../core/app.js';
import { closeDrawer, openDocumentDrawer } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { $, esc } from '../core/dom.js';
import { isTestKindEnabled, reportReadiness as reportReadinessRule, testReviewSource } from '../domain/testing.js';
import { getVersionAnchor } from '../store/lifecycle.js';
import { getHandoffCommit, getReleaseGate } from './version-anchor.js';
import { canExecuteTest, testKindInScope } from './test-stage-access.js';
import { project, state } from '../store/state.js';
import { syncReleaseTask, syncSystemTestingTask } from './testing-tasks.js';

/** V54 文档驱动的阶段审批 */
export function initDocumentApproval() {
  /* V54.0: unify document-driven stage approval and report-list workflow.
   * No changes to V52 Commit lineage, R3 approval or I–IV branch mapping. */

  const selectedReports = new Map();
  const selectionKey = (kind) => state.projectId + '/' + kind;
  var REPORT_KINDS = ['smoke', 'single', 'long', 'system'];
  var REPORT_NAMES = {
    smoke: '冒烟测试报告',
    single: '单板测试报告',
    long: '长运测试报告',
    system: '整机测试报告',
  };
  function isReportKindEnabled(kind) {
    return isTestKindEnabled(project(), kind);
  }
  function reportStamp() {
    return new Date().toLocaleString('zh-CN', { hour12: false });
  }
  function escReportText(str) {
    return esc(String(str == null ? '' : str));
  }

  // Report list storage is project/type scoped; migrate meaningful V53.1 single-record
  // data without overwriting existing histories, rich content or frozen comments.
  var oldRecord = App.getTestReport;
  function reportBucket(kind) {
    if (!state.v54Reports) state.v54Reports = Object.create(null);
    var pid = state.projectId;
    if (!state.v54Reports[pid]) state.v54Reports[pid] = Object.create(null);
    var bucket = state.v54Reports[pid][kind];
    if (!bucket) {
      bucket = { rows: [] };
      state.v54Reports[pid][kind] = bucket;
      var old = state.v37Reports && state.v37Reports[pid] && state.v37Reports[pid][kind];
      if (old && (old.status !== '草稿' || old.conclusion || (old.history && old.history.length))) {
        var copy = Object.assign(
          { id: 'LEGACY-' + pid + '-' + kind, createdAt: old.at || reportStamp() },
          old,
        );
        if (!Array.isArray(copy.history)) copy.history = [];
        bucket.rows.push(copy);
        selectedReports.set(selectionKey(kind), copy.id);
      }
    }
    return bucket;
  }
  App.getTestReport = function (kind) {
    if (REPORT_KINDS.indexOf(kind) < 0) return oldRecord(kind);
    var b = reportBucket(kind);
    if (
      state.v54Draft &&
      state.v54Draft.projectId === state.projectId &&
      state.v54Draft.kind === kind
    )
      return state.v54Draft.row;
    return (
      b.rows.find(function (r) {
        return r.id === selectedReports.get(selectionKey(kind));
      }) ||
      b.rows[0] ||
      oldRecord(kind)
    );
  };
  function reportRows(kind) {
    return reportBucket(kind).rows;
  }
  function reportReadiness(kind, commit) {
    var enabled = isReportKindEnabled(kind);
    const rows = enabled ? reportRows(kind) : [];
    // A rejected report must be revised and re-submitted; an older ready report
    // of the same kind and Commit cannot silently replace it.
    const review = getVersionAnchor()[kind === 'system' ? 'systemTestReview' : 'testReview'];
    const source = review?.commit === commit && ['已退回', '待审核'].includes(review.status) ? review.source : null;
    const candidates = source?.kind === kind ? rows.filter(row => row.id === source.reportId) : rows;
    return reportReadinessRule(enabled, candidates, commit);
  }
  /** 测试审核前检查：各类测试报告是否已提交并绑定当前提测 Commit。 */
  function reportRequirements(stage, commit = getHandoffCommit()) {
    var result = { commit, items: [], missing: [] };
    REPORT_KINDS.filter((kind) => !stage || testKindInScope(kind, stage)).forEach(function (kind) {
      var r = reportReadiness(kind, commit);
      result.items.push({
        kind: kind,
        name: REPORT_NAMES[kind],
        status: r.skipped ? '不适用' : r.ready ? '已提交' : '未完成',
        row: r.row,
        ready: r.ready,
        skipped: r.skipped,
      });
      if (!r.ready) result.missing.push(REPORT_NAMES[kind]);
    });
    return result;
  }

  function canWriteReport(kind) {
    if (!canExecuteTest(kind)) return false;
    if (kind === 'system' || kind === 'smoke') return true;
    const commit = getHandoffCommit();
    return REPORT_KINDS.slice(0, REPORT_KINDS.indexOf(kind)).every(
      (prior) => reportReadiness(prior, commit).ready,
    );
  }

  App.testReportRequirements = reportRequirements;
  App.getSubmittedTestReports = (commit, ids) =>
    REPORT_KINDS.flatMap((kind) =>
      reportRows(kind).filter((row) => row.commit === commit && ids.includes(row.id)),
    );

  App.getTestReviewSource = (commit, ids, stage) =>
    testReviewSource(REPORT_KINDS.map(kind => ({
      kind, row: reportRows(kind).find(row => row.commit === commit && ids.includes(row.id)),
    })), stage);

  App.setTestReportReview = (commit, ids, approved) => {
    for (const row of App.getSubmittedTestReports(commit, ids)) {
      row.status = approved ? '审核通过' : '已退回';
      row.updatedAt = reportStamp();
      row.history ??= [];
      row.history.push({
        name: row.name,
        owner: row.owner,
        version: row.version,
        commit,
        status: row.status,
        conclusion: row.conclusion,
        result: row.result,
        richHtml: row.richHtml,
        at: row.updatedAt,
      });
    }
  };
  App.testReportsForCommit = (commit) => REPORT_KINDS.flatMap((kind) =>
    reportRows(kind).filter((row) => row.commit === commit),
  );
  App.invalidateTestReports = (commit, kinds) => {
    for (const kind of kinds) {
      for (const row of reportRows(kind)) {
        if (row.commit === commit) row.status = '已失效';
      }
    }
    if (state.v54Draft?.projectId === state.projectId && kinds.includes(state.v54Draft.kind))
      state.v54Draft = null;
  };

  App.testReportStarted = (kind, commit) => reportRows(kind).some((row) => row.commit === commit);

  // The testing section is now a read-only report index. The existing V491 rich
  // editor (H1/H2/H3, comments, freeze) lives in the right-hand drawer only.
  function renderReportList(kind) {
    var b = reportBucket(kind),
      enabled = isReportKindEnabled(kind),
      q = (state.v54ReportQuery || '').trim().toLowerCase(),
      filter = state.v54ReportFilter || '全部';
    var rows = b.rows.filter(function (r) {
      return (
        (!q ||
          (String(r.name || '') + ' ' + String(r.owner || '') + ' ' + String(r.version || ''))
            .toLowerCase()
            .includes(q)) &&
        (filter === '全部' || r.status === filter)
      );
    });
    var items = rows
      .map(function (r) {
        var view =
          !canWriteReport(kind) ||
          !['草稿', '已退回'].includes(r.status) ||
          (r.commit && r.commit !== getHandoffCommit());
        return (
          '<tr><td><button class="testing-link" data-v54-report="open" data-kind="' +
          kind +
          '" data-id="' +
          escReportText(r.id) +
          '">' +
          escReportText(r.name || REPORT_NAMES[kind]) +
          '</button></td>' +
          '<td>' +
          escReportText(r.version || '—') +
          '</td><td>' +
          escReportText(r.status || '草稿') +
          '</td>' +
          '<td>' +
          escReportText(r.owner || '—') +
          '</td><td>' +
          escReportText(r.updatedAt || r.createdAt || '—') +
          '</td>' +
          '<td><button class="op" data-v54-report="open" data-kind="' +
          kind +
          '" data-id="' +
          escReportText(r.id) +
          '">' +
          (view ? '查看' : '编辑') +
          '</button></td></tr>'
        );
      })
      .join('');
    return (
      '<div class="testing-report-panel v54-report-list">' +
      (!enabled
        ? '<div class="v53-readonly-hint">当前项目不涉及' +
          REPORT_NAMES[kind] +
          '，页面仅供查看。</div>'
        : '') +
      '<div class="testing-report-head"><div><h3>' +
      REPORT_NAMES[kind] +
      '</h3></div>' +
      '<div class="testing-report-actions">' +
      (canWriteReport(kind)
        ? '<button class="btn primary" data-v54-report="new" data-kind="' +
          kind +
          '">＋ 新建测试报告</button>'
        : '') +
      '</div></div>' +
      '<div class="v54-report-tools"><input class="input search" data-v54-report-query placeholder="搜索报告名称 / 负责人 / 版本" value="' +
      escReportText(state.v54ReportQuery || '') +
      '">' +
      '<select class="input" data-v54-report-filter><option value="全部">全部状态</option>' +
      ['草稿', '待评审', '审核通过', '已退回']
        .map(function (x) {
          return '<option' + (filter === x ? ' selected' : '') + '>' + x + '</option>';
        })
        .join('') +
      '</select>' +
      '<button class="btn" data-v54-report="clear">重置</button><span class="mini-note">共 ' +
      rows.length +
      ' 份报告</span></div>' +
      '<div class="testing-table-wrap"><table class="testing-table"><thead><tr><th>报告名称</th><th>关联版本</th><th>状态</th><th>负责人</th><th>最近更新</th><th>操作</th></tr></thead><tbody>' +
      (items || '<tr><td colspan="6"><div class="testing-empty">暂无报告。</div></td></tr>') +
      '</tbody></table></div>' +
      '</div>'
    );
  }
  App.renderTestingReport = renderReportList;
  function renderReportDrawer(kind, row, mode) {
    state.testingSection = kind;
    state.v37ReportTab = 'detail';
    var readOnly = !canWriteReport(kind) || mode === 'view';
    var detail =
      '<div class="v54-report-drawer"><div class="v54-drawer-meta">' +
      '<label>报告名称<input class="input" data-v54-field="name" value="' +
      escReportText(row.name || REPORT_NAMES[kind]) +
      '"' +
      (readOnly ? ' disabled' : '') +
      '></label>' +
      '<label>负责人<input class="input" data-v54-field="owner" value="' +
      escReportText(row.owner || '赵敏') +
      '"' +
      (readOnly ? ' disabled' : '') +
      '></label>' +
      '<label>关联版本<input class="input" readonly value="' +
      escReportText(row.version || project().version || 'V1.0') +
      '"></label>' +
      '<label>报告状态<input class="input" readonly value="' +
      escReportText(row.status || '草稿') +
      '"></label>' +
      (kind === 'system'
        ? '<label>整机测试结果<select class="input" data-v54-field="result"' +
          (readOnly ? ' disabled' : '') +
          '><option value="">请选择</option>' +
          ['通过', '未通过']
            .map(
              (result) =>
                '<option' + (row.result === result ? ' selected' : '') + '>' + result + '</option>',
            )
            .join('') +
          '</select></label>'
        : '') +
      '</div>' +
      App.renderTestReportBody(kind, 'detail') +
      '</div>';
    if (readOnly) {
      detail = detail
        .replace(/contenteditable="true"/g, 'contenteditable="false"')
        .replace(/<button(?=[^>]*data-v491)/g, '<button disabled');
    }
    var foot = '<button class="btn" data-v54-report="close">关闭</button>';
    if (!readOnly)
      foot +=
        '<button class="btn" data-v54-report="save">保存草稿</button>' +
        '<button class="btn primary" data-v54-report="submit">提交报告</button>';
    openDocumentDrawer(
      (mode === 'new' ? '新建' : '') + REPORT_NAMES[kind] + ' · ' + (readOnly ? '查看' : '编辑'),
      detail,
      foot,
    );
    $('#drawer').classList.add('req-drawer-large');
  }
  function openReport(kind, id) {
    if (openDeliverableApproval('report', id)) return;
    var b = reportBucket(kind),
      row = b.rows.find(function (r) {
        return r.id === id;
      });
    if (!row) return;
    state.v54Draft = null;
    selectedReports.set(selectionKey(kind), id);
    renderReportDrawer(
      kind,
      row,
      isReportKindEnabled(kind) &&
        ['草稿', '已退回'].includes(row.status) &&
        (!row.commit || row.commit === getHandoffCommit())
        ? 'edit'
        : 'view',
    );
  }
  function newReport(kind) {
    if (!isReportKindEnabled(kind)) {
      showToast('当前项目未启用本项测试', 'warn');
      return;
    }
    if (!getHandoffCommit()) {
      showToast('请先完成 R3 人工检视，正式移交 Commit 后才能编写测试报告', 'warn');
      return;
    }
    if (!canWriteReport(kind)) {
      showToast('当前角色或测试阶段无法新增本类报告', 'warn');
      return;
    }
    var id = 'RPT-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    var x = getReleaseGate();
    var row = {
      id: id,
      name: REPORT_NAMES[kind],
      owner: state.user.name,
      status: '草稿',
      version: x.version || project().version || 'V1.0',
      commit: x.commit,
      conclusion: '',
      richHtml: '',
      richComments: [],
      history: [],
      createdAt: reportStamp(),
      updatedAt: reportStamp(),
    };
    state.v54Draft = { projectId: state.projectId, kind, row };
    renderReportDrawer(kind, row, 'new');
  }
  function saveReport(submit) {
    var kind = state.testingSection;
    if (!canWriteReport(kind)) {
      showToast('当前报告不可编辑', 'warn');
      return;
    }
    var z = getReleaseGate();
    if (!z.commit) {
      showToast('无正式移交 Commit，无法保存测试报告', 'warn');
      return;
    }
    var row = App.getTestReport(kind);
    if (!['草稿', '已退回'].includes(row.status) || (row.commit && row.commit !== z.commit)) {
      showToast('该报告属于历史提测版本，请为当前 Commit 新建报告', 'warn');
      return;
    }
    var root = document.querySelector('#drawer [data-v491-doc="' + kind + '"]');
    if (root) {
      // V491 comments/formatting use v37Record(kind), which now resolves the
      // exact selected report or the uncommitted draft.
      App.collectTestReport();
    }
    document.querySelectorAll('#drawer [data-v54-field]').forEach(function (input) {
      if (['name', 'owner', 'result'].includes(input.dataset.v54Field))
        row[input.dataset.v54Field] = input.value.trim();
    });
    if (!row.name) {
      showToast('请填写报告名称', 'warn');
      return;
    }
    if (submit && !String(row.conclusion || '').trim()) {
      showToast('请先完成报告正文再提交', 'warn');
      return;
    }
    if (submit && kind === 'system' && !['通过', '未通过'].includes(row.result)) {
      showToast('请选择整机测试结果', 'warn');
      return;
    }
    row.commit = z.commit;
    row.version = z.version || project().version || row.version;
    row.status = submit ? '待评审' : '草稿';
    row.updatedAt = reportStamp();
    row.history.push({
      name: row.name,
      owner: row.owner,
      version: row.version,
      commit: row.commit,
      status: row.status,
      conclusion: row.conclusion,
      result: row.result,
      richHtml: row.richHtml,
      at: row.updatedAt,
    });
    var bucket = reportBucket(kind);
    if (
      state.v54Draft &&
      state.v54Draft.projectId === state.projectId &&
      state.v54Draft.kind === kind
    ) {
      bucket.rows.unshift(row);
      selectedReports.set(selectionKey(kind), row.id);
      state.v54Draft = null;
    }
    closeDrawer();
    if (submit) {
      const gate = getReleaseGate();
      if (gate.testPass) project().flowStatus = '发布阶段';
      else if (gate.preTestPass) project().flowStatus = '整机测试';
      syncSystemTestingTask();
      syncReleaseTask();
    }
    App.render();
    showToast(
      submit
        ? '报告已提交，请在测试阶段提交' + (kind === 'system' ? '整机测试审核' : '测试审核')
        : '测试报告草稿已保存',
    );
  }
  document.addEventListener(
    'click',
    function (e) {
      var b = e.target.closest('[data-v54-report]');
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      var a = b.dataset.v54Report,
        kind = b.dataset.kind || state.testingSection;
      if (a === 'new') return newReport(kind);
      if (a === 'open') return openReport(kind, b.dataset.id);
      if (a === 'save' || a === 'submit') return saveReport(a === 'submit');
      if (a === 'close') {
        state.v54Draft = null;
        closeDrawer();
        return;
      }
      if (a === 'clear') {
        state.v54ReportQuery = '';
        state.v54ReportFilter = '全部';
        App.render();
        return;
      }
    },
    true,
  );
  document.addEventListener(
    'input',
    function (e) {
      if (!e.target.matches('[data-v54-report-query]')) return;
      state.v54ReportQuery = e.target.value;
      // Keep input focus while filtering the list.
      var panel = e.target.closest('.v54-report-list');
      if (panel) {
        var oldSelection = e.target.selectionStart;
        panel.outerHTML = renderReportList(state.testingSection);
        var next = document.querySelector('[data-v54-report-query]');
        if (next) {
          next.focus();
          try {
            next.setSelectionRange(oldSelection, oldSelection);
          } catch {
            // Some input types do not support selection ranges; keep focus only.
          }
        }
      }
    },
    true,
  );
  document.addEventListener(
    'change',
    function (e) {
      if (!e.target.matches('[data-v54-report-filter]')) return;
      state.v54ReportFilter = e.target.value;
      App.render();
    },
    true,
  );
}
