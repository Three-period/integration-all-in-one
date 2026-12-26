import {visible,uid,workOwner} from '../../features/scope.js'
/** 检视流程 V5（V56）：开发与 AI 检视的作用域 Mock 工作流。 */
import { can } from '../../domain/permissions.js';
import {
  createReviewModel,
  devReviewStore,
  getDevReview,
  getVersionAnchor,
} from '../../store/lifecycle.js';
import { App } from '../../core/app.js';
import { closeDrawer, openDocumentDrawer, openDrawer } from '../../components/overlays.js';
import { commonHead } from '../../components/shell.js';
import { showToast } from '../../components/toast.js';
import { esc } from '../../core/dom.js';
import { setView } from '../../core/navigation.js';
import { projects } from '../../data/projects.js';
import {
  logDevEvent,
  devPanel,
  nowStamp,
  getDevReadiness,
  isRecheckRun,
} from '../../features/dev-review.js';
import { syncHandoff } from '../../features/version-anchor.js';
import { project, state } from '../../store/state.js';
import {
  MANUAL_CHECKS as CHECKS,
  REVIEW_CLOSED_STATUSES as CLOSED,
  REVIEWER_ACTOR as ACTOR,
  currentRun,
  formalSubmitCheck,
  humanItems,
  isIssueEligible,
  openItems,
  reviewApprovalState,
} from '../../domain/review-gates.js';

import {
  feedbackEvidence,
  versionList,
  markFeedbackReviewed,
} from '../../features/test-feedback.js';

let oldAI;
let oldPerformAi;

function h(v) {
  return esc(String(v == null ? '' : v));
}

function stamp() {
  return nowStamp();
}

/** 正式检视准出门禁（规则见 domain/review-gates.js）。 */
function approvalState(d, m) {
  return reviewApprovalState(d, m, state.role);
}

/** 开发能否提交正式人工检视申请。 */
function canSubmit(d, m) {
  return formalSubmitCheck(d, m, getDevReadiness());
}

function issueEligible(d, m, i) {
  return isIssueEligible(chosenTask(m), i);
}

function data() {
  return getDevReview();
}

function newId(prefix, list) {
  var n = 1;
  var ids = (list || []).map(function (x) {
    return x.id || x.taskId || x.groupId || '';
  });
  while (ids.indexOf(prefix + '-' + String(n).padStart(3, '0')) >= 0) n++;
  return prefix + '-' + String(n).padStart(3, '0');
}

function unique(list) {
  return [...new Set(list)];
}

function reviewVersion(d, commit) {
  const anchor = getVersionAnchor();
  return (
    d.commits.find((record) => record.commit === commit)?.releaseVersion ||
    (anchor.handoffCommit === commit ? anchor.handoffVersion : '') ||
    anchor.history.find((record) => record.commit === commit)?.version ||
    project().version ||
    'V1.0.0'
  );
}

function displayReviewVersion(version) {
  if (!/^v?\d+(?:\.\d+){0,2}$/i.test(version)) return version;
  const parts = version.replace(/^v/i, '').split('.');
  while (parts.length < 3) parts.push('0');
  return 'V' + parts.join('.');
}

function model(d) {
  if (!d.reviewV5) {
    d.reviewV5 = createReviewModel();
  }
  var m = d.reviewV5;
  // Existing V55.6 demo/older state: import only a real formalRequest belonging to an existing Commit.
  if (
    !m.process &&
    d.formalRequest &&
    d.commit &&
    (d.commits || []).some(function (c) {
      return c.commit === d.formalRequest.commit;
    })
  ) {
    var id = 'PROC-001',
      task = {
        taskId: 'REV-001',
        processId: id,
        round: 1,
        type: '首次正式检视',
        commit: d.formalRequest.commit,
        version: reviewVersion(d, d.formalRequest.commit),
        aiRunId: (currentRun(d) || {}).id || '',
        issueIds: humanItems(d).map(function (i) {
          return i.id;
        }),
        status: d.approval ? '已完成' : '待处理',
        createdAt: d.formalRequest.at || stamp(),
        owner: d.formalRequest.owner || d.developer,
      };
    m.process = {
      id: id,
      currentCommit: d.commit,
      firstReviewCommit: d.formalRequest.commit,
      firstFormalTaskId: task.taskId,
      manualChecks: {},
      approval: d.approval || null,
    };
    m.tasks.push(task);
    m.selectedTaskId = task.taskId;
    m.counter = 1;
    (d.manual || []).forEach(function (row) {
      if (CHECKS.indexOf(row.kind) >= 0 && ['无新增问题', '发现问题'].indexOf(row.result) >= 0)
        m.process.manualChecks[row.kind] = {
          completed: true,
          result: row.result,
          at: row.at || stamp(),
          commit: row.commit,
          findings: [],
          text: row.text || '',
          richHtml: row.richHtml || '',
        };
    });
    task.issueIds.forEach(function (issueId) {
      var i = d.issues.find(function (x) {
        return x.id === issueId;
      });
      if (i && !i.humanTaskId) i.humanTaskId = task.taskId;
    });
  }
  return m;
}

function createReview(d) {
  var m = model(d),
    check = canSubmit(d, m);
  if (!check.ok) {
    showToast(check.reason, 'warn');
    return false;
  }
  if (!can(state.role, 'dev.submit')) {
    showToast('仅开发工程师可以提交人工检视申请', 'warn');
    return false;
  }
  var r = currentRun(d),
    p = m.process;
  if (!p) {
    p = {
      id: newId('PROC', (d.reviewArchives || []).map((a) => a.process).filter(Boolean)),
      currentCommit: d.commit,
      firstReviewCommit: d.commit,
      firstFormalTaskId: '',
      manualChecks: {},
      approval: null,
    };
    m.process = p;
  }
  p.currentCommit=d.commit
  const early=m.tasks.find(t=>t.early&&!p.firstFormalTaskId)
  if(early){
    early.early=false;early.type=check.type;early.commit=d.commit;early.aiRunId=r.id;early.version=reviewVersion(d,d.commit);early.status='待处理'
    p.firstFormalTaskId=early.taskId;p.firstReviewCommit=d.commit
    for(const i of check.issues){if(!early.issueIds.includes(i.id))early.issueIds.push(i.id);i.humanTaskId=i.reviewTaskId=early.taskId;i.processId=p.id}
    d.formalRequest={commit:d.commit,at:stamp(),owner:d.developer,processId:p.id,reviewTaskId:early.taskId}
    m.selectedTaskId=early.taskId;m.selected=[];logDevEvent('已提交正式检视 · '+early.taskId);return true
  }
  var taskId = newId('REV', [...(d.reviewArchives || []).flatMap((a) => a.tasks), ...m.tasks]),
    task = {
      taskId: taskId,
      processId: p.id,
      round: m.tasks.length + 1,
      type: check.type,
      commit: d.commit,
      version: reviewVersion(d, d.commit),
      aiRunId: (r && r.id) || '',
      issueIds: check.issues.map(function (i) {
        return i.id;
      }),
      status: '待处理',
      createdAt: stamp(),
      owner: d.developer,
    };
  if (!p.firstFormalTaskId) p.firstFormalTaskId = taskId;
  m.tasks.push(task);
  m.selectedTaskId = taskId;
  m.selected = [];
  check.issues.forEach(function (i) {
    i.humanTaskId = taskId;
    i.reviewTaskId = taskId;
    i.processId = p.id;
    if (!i.originCommit) i.originCommit = i.commit;
    i.latestCommit = d.commit;
  });
  d.formalRequest = {
    commit: d.commit,
    at: task.createdAt,
    owner: d.developer,
    processId: p.id,
    reviewTaskId: taskId,
  };
  logDevEvent('提交 ' + task.taskId + ' · ' + task.type + '（过程 ' + p.id + '）');
  return true;
}

function counts(d, m) {
  return CHECKS.filter(function (k) {
    return !!(m.process && m.process.manualChecks[k] && m.process.manualChecks[k].completed);
  }).length;
}

function chosenTask(m) {
  return (
    m.tasks.find(function (t) {
      return t.taskId === m.selectedTaskId;
    }) ||
    m.tasks[m.tasks.length - 1] ||
    null
  );
}

function markTask(d, m) {
  var t = chosenTask(m);
  if (!t || t.status === '已完成') return;
  var gate = approvalState(d, m);
  var pending = t.issueIds.some(function (id) {
    var i = d.issues.find(function (x) {
      return x.id === id;
    });
    return i && !CLOSED.includes(i.status);
  });
  if (gate.gate1 && gate.gate2) t.status = '待准出确认';
  else if (
    pending ||
    gate.blockers.some(function (i) {
      return i.status === '待整改' || i.status === '待复检';
    })
  ) {
    if (t.status !== '已返回整改') t.status = '处理中';
  } else if (t.status !== '已返回整改') t.status = '待处理';
}

function selectedIssues(d, m) {
  return (d.issues || []).filter(function (i) {
    return m.selected.includes(i.id) && issueEligible(d, m, i);
  });
}

function evidencePanel(d) {
  return devPanel(
    '检视资料',
    '<div class="review-evidence">' +
      versionList(d) +
      '<div class="v5-evidence"><b>需求与设计依据</b><p>软件规格书、架构、概要、详细设计</p><button class="v43-evidence-link" data-v43="design">查看设计依据 ›</button></div>' +
      '<div class="v5-evidence"><b>AI 检视资料</b><p>文件一致性、文件正确性、方案与代码一致性、点检项检查</p><button class="btn" data-v5="ai-details">查看四项检视详细资料</button></div>' +
      feedbackEvidence() +
      '</div>',
  );
}

function roundsPanel(d, m) {
  const tasks = m.tasks.slice().sort((a, b) => b.round - a.round);
  var rows = tasks
    .map(function (t) {
      return (
        '<tr><td><b>' +
        h(t.taskId) +
        '</b><small>' +
        h(t.type) +
        '</small></td><td>' +
        h(t.processId) +
        '</td><td>' +
        h(displayReviewVersion(t.version || reviewVersion(d, t.commit))) +
        '</td><td>' +
        h(t.commit) +
        '<small>' +
        h(t.aiRunId || '无 AI 批次') +
        '</small></td><td>' +
        t.issueIds.length +
        '</td><td>' +
        h(t.status) +
        '</td><td>' +
        h(t.owner) +
        '<small>' +
        h(t.createdAt) +
        '</small></td><td><button class="btn" data-v5="choose-task" data-task="' +
        h(t.taskId) +
        '">' +
        (chosenTask(m)?.taskId === t.taskId ? '当前轮次' : '查看轮次') +
        '</button></td></tr>'
      );
    })
    .join('');
  return devPanel(
    '检视人工介入轮次',
    '<div class="review-rounds">' +
      '<div class="table-wrap"><table class="v5-table"><thead><tr><th>待办</th><th>过程</th><th>版本</th><th>Commit / AI</th><th>裁定数</th><th>状态</th><th>发起人 / 时间</th><th>操作</th></tr></thead><tbody>' +
      (rows ||
        '<tr><td colspan="8" class="v5-empty">暂无符合条件的人工检视待办。开发工程师提交正式人工检视后才会生成任务。</td></tr>') +
      '</tbody></table></div></div>',
  );
}

function issueCard(d, m, t) {
  var pending = (d.issues || []).filter(function (i) {
    return t.issueIds.includes(i.id);
  });
  var eligible = pending.filter(function (i) {
    return issueEligible(d, m, i);
  });
  var canEdit = t.status !== '已完成' && can(state.role, 'review.perform');
  var rows = pending
    .map(function (i) {
      var editable = canEdit && issueEligible(d, m, i);
      return (
        '<tr><td><input type="checkbox" data-v5-issue="' +
        h(i.id) +
        '" ' +
        (m.selected.includes(i.id) ? 'checked' : '') +
        (editable ? '' : ' disabled') +
        '></td><td><b>' +
        h(i.id) +
        '</b><small>' +
        h(i.title) +
        '</small></td>' +
        '<td>' +
        h(i.status) +
        '</td><td><button class="btn" data-v5="issue-detail" data-id="' +
        h(i.id) +
        '">查看</button></td></tr>'
      );
    })
    .join('');
  var meeting = m.meetings.filter(function (g) {
    return g.issueIds.some(function (id) {
      return t.issueIds.includes(id);
    });
  });
  return devPanel(
    '开发待裁定问题',
    '<div class="v5-toolbar"><span>待裁定 ' +
      eligible.length +
      ' 条 · 选中 ' +
      m.selected.filter(function (id) {
        return eligible.some(function (i) {
          return i.id === id;
        });
      }).length +
      ' 条</span>' +
      '<button class="btn" data-v5="batch-feedback" ' +
      (!canEdit ? 'disabled' : '') +
      '>反馈整改意见</button>' +
      '<button class="btn" data-v5="batch-noissue" ' +
      (!canEdit ? 'disabled' : '') +
      '>批量确认无问题</button>' +
      '<button class="btn" data-v5="batch-meeting" ' +
      (!canEdit ? 'disabled' : '') +
      '>发起线下裁定评审</button></div>' +
      '<div class="table-wrap"><table class="v5-table"><thead><tr><th>选择</th><th>问题</th><th>状态</th><th>查看</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="4" class="v5-empty">本轮没有待裁定问题。</td></tr>') +
      '</tbody></table></div>' +
      (meeting.length
        ? '<div class="v5-note"><b>关联会议：</b>' +
          meeting
            .map(function (g) {
              return (
                '<button class="btn" data-v5="meeting-open" data-group="' +
                h(g.groupId) +
                '">' +
                h(g.groupId) +
                '（' +
                h(g.status) +
                '）</button>'
              );
            })
            .join('') +
          '</div>'
        : ''),
  );
}

function manualCard(d, m, t) { if(t.early)return '<div class="notice">专业检视中 · 仅处理异议，正式送检后开放人工三项。</div>'
  var n = counts(d, m);
  return devPanel(
    '人工专业检视',
    '<div class="v5-row"><strong>' +
      n +
      ' / 3 已完成</strong><span>' +
      h(
        CHECKS.filter(function (k) {
          return !(m.process && m.process.manualChecks[k] && m.process.manualChecks[k].completed);
        }).join('、') || '三项已全部完成',
      ) +
      '</span>' +
      '<button class="btn primary" data-v5="manual-open" ' +
      (!can(state.role, 'review.perform') || t.status === '已完成' ? 'disabled' : '') +
      '>开展人工专业检视</button></div>',
  );
}

function feedbackCard(d, m, t) {
  return devPanel(
    '规则反馈',
    '<div class="v5-row"><span>候选记录 ' +
      m.feedback.length +
      ' 条</span><button class="btn" data-v5="feedback-open" ' +
      (can(state.role, 'review.perform') && t.status !== '已完成' ? '' : 'disabled') +
      '>新增规则反馈</button></div>' +
      (m.feedback.length
        ? '<div class="v35-list">' +
          m.feedback
            .slice()
            .reverse()
            .map(function (x) {
              return (
                '<div class="v35-list-item"><b>' +
                h(x.id) +
                ' · ' +
                h(x.type) +
                '</b> · ' +
                h(x.status) +
                '<small>' +
                h(x.at) +
                '</small><p>' +
                h(x.text) +
                '</p></div>'
              );
            })
            .join('') +
          '</div>'
        : '<div class="v5-empty">暂无候选规则反馈。</div>'),
  );
}

function exitPanel(d, m) {
  var x = approvalState(d, m),
    done = x.gate1 && x.gate2 && x.hasTask,
    already = !!(m.process && m.process.approval);
  var problems = x.blockers
    .map(function (i) {
      return i.id + '(' + i.status + ')';
    })
    .join('、');
  const gate1Detail = x.gate1
    ? '已通过'
    : problems || (!x.aiValid ? '当前 Commit 的 AI 检视未有效完成' : '尚有问题');
  return (
    '<section class="approval-bar review-exit"><div class="approval-bar-head">' +
    '<div class="approval-bar-main"><h3>准出确认</h3><div class="approval-checks">' +
    '<span class="' +
    (x.gate1 ? 'is-ok' : 'is-pending') +
    '" title="' +
    h(gate1Detail) +
    '">G1 AI 检视问题 · ' +
    (x.gate1 ? '闭环' : '待闭环') +
    '</span><span class="' +
    (x.gate2 ? 'is-ok' : 'is-pending') +
    '" title="' +
    h(x.missing.join('、') || '全部完成') +
    '">G2 人工三项检视 · ' +
    counts(d, m) +
    '/3 完成</span>' +
    (already
      ? '<span class="is-ok" title="版本提测完成 · ' + h(m.process.approval.commit) + '">版本提测完成</span>'
      : '') +
    '</div></div><div class="approval-bar-actions"><button class="btn primary" data-v5="approve" ' +
    (!done || already || !can(state.role, 'review.perform') ? 'disabled' : '') +
    '>检视通过</button></div></div></section>'
  );
}

function professionalPage(d, m) {
  const t = chosenTask(m) || { issueIds: [], status: '已完成' };

  const review = issueCard(d, m, t) + manualCard(d, m, t) + feedbackCard(d, m, t);
  return (
    exitPanel(d, m) +
    roundsPanel(d, m) +
    '<div class="v5-columns"><aside class="v5-left">' +
    evidencePanel(d) +
    '</aside><section class="v5-right">' +
    review +
    '</section></div>'
  );
}

function reviewerPage(d) {
  return '<div class="v5-root">' + professionalPage(d, model(d)) + '</div>';
}

function openBatchFeedback(d, m) {
  var issues = selectedIssues(d, m);
  if (!issues.length) {
    showToast('请选择本轮未锁定且待裁定的问题', 'warn');
    return;
  }
  var body =
    '<div class="v5-root"><div class="v35-notice">共选 ' +
    issues.length +
    ' 条问题；每个问题独立保存反馈意见，缺任何一项不能批量提交。</div>' +
    issues
      .map(function (i, index) {
        return (
          '<section class="v5-issue-block"><h3>' +
          (index + 1) +
          '. ' +
          h(i.id) +
          ' · ' +
          h(i.title) +
          '</h3>' +
          '<p>AI 原问题：' +
          h(i.title) +
          '<br>证据 / 位置：' +
          h(i.evidence || '无') +
          '<br>开发异议：' +
          h(i.dispute || '无') +
          '<br>关联 Commit：' +
          h(i.commit) +
          '</p>' +
          '<label>针对 ' +
          h(i.id) +
          ' 的整改裁定反馈（必填）</label>' +
          '<div class="v5-editor-tools">' +
          editorButtons('v5-batch-editor-' + i.id) +
          '</div>' +
          '<div class="v5-editor" contenteditable="true" data-v5-batch-editor="' +
          h(i.id) +
          '" id="v5-batch-editor-' +
          h(i.id) +
          '">' +
          (m.batchDraft[i.id] || '') +
          '</div></section>'
        );
      })
      .join('') +
    '</div>';
  openDocumentDrawer(
    '批量反馈整改意见 · ' + issues.length + ' 项',
    body,
    '<button class="btn" data-v5="drawer-cancel">取消</button><button class="btn primary" data-v5="batch-feedback-save">批量保存并返回整改</button>',
  );
}

function editorButtons(id) {
  return [
    ['bold', '加粗'],
    ['italic', '斜体'],
    ['insertUnorderedList', '列表'],
    ['formatBlock', '小标题'],
  ]
    .map(function (x) {
      return (
        '<button type="button" class="btn" data-v5="editor-format" data-target="' +
        h(id) +
        '" data-format="' +
        x[0] +
        '">' +
        x[1] +
        '</button>'
      );
    })
    .join('');
}

function openBatchNoIssue(d, m) {
  var items = selectedIssues(d, m);
  if (!items.length) {
    showToast('请先选择待裁定问题', 'warn');
    return;
  }
  openDrawer(
    '批量确认无问题 · 二次确认',
    '<div class="v5-root"><p>将以下 ' +
      items.length +
      ' 条问题分别裁定为无问题并关闭，其他问题保持原状态：</p>' +
      items
        .map(function (i) {
          return '<p><b>' + h(i.id) + '</b> · ' + h(i.title) + '</p>';
        })
        .join('') +
      '<label>裁定依据（可选）<textarea id="v5NoIssueReason" class="input" rows="3"></textarea></label></div>',
    '<button class="btn" data-v5="drawer-cancel">取消</button><button class="btn primary" data-v5="batch-noissue-save">确认关闭所选问题</button>',
  );
}

function meetingHtml(group) {
  var d = data();
  model(d); // ensure the review model exists before reading meeting issues
  var items = group.issueIds
    .map(function (id) {
      return d.issues.find(function (i) {
        return i.id === id;
      });
    })
    .filter(Boolean);
  var locked = group.status === '待线下评审' && can(state.role, 'review.perform');
  return (
    '<div class="v5-root"><div class="v35-notice">会议组 ' +
    h(group.groupId) +
    ' · ' +
    h(group.status) +
    ' · 问题 ID 已独占绑定。</div>' +
    '<label>会议名称 <input id="v5MeetingName" class="input" value="' +
    h(group.name || '') +
    '" ' +
    (!locked ? 'readonly' : '') +
    '></label>' +
    '<label>会议时间 <input id="v5MeetingTime" type="datetime-local" class="input" value="' +
    h(group.time || '') +
    '" ' +
    (!locked ? 'readonly' : '') +
    '></label>' +
    '<label>会议纪要（必填，富文本）</label><div class="v5-editor-tools">' +
    (locked ? editorButtons('v5Minutes') : '') +
    '</div>' +
    '<div class="v5-editor" id="v5Minutes" contenteditable="' +
    (locked ? 'true' : 'false') +
    '">' +
    (group.minutes || '') +
    '</div>' +
    items
      .map(function (i) {
        var decision = group.decisions[i.id] || {};
        return (
          '<section class="v5-issue-block"><b>' +
          h(i.id) +
          ' · ' +
          h(i.title) +
          '</b>' +
          '<p>' +
          h(i.evidence || '') +
          '</p><label>独立裁定结论</label><select data-v5-meeting-verdict="' +
          h(i.id) +
          '" ' +
          (!locked ? 'disabled' : '') +
          '>' +
          ['', '整改', '无问题']
            .map(function (v) {
              return (
                '<option value="' +
                v +
                '" ' +
                (decision.result === v ? 'selected' : '') +
                '>' +
                (v || '请选择结论') +
                '</option>'
              );
            })
            .join('') +
          '</select>' +
          '<label>该问题的执行依据（必填）</label><textarea data-v5-meeting-reason="' +
          h(i.id) +
          '" rows="3" ' +
          (!locked ? 'readonly' : '') +
          '>' +
          h(decision.reason || '') +
          '</textarea></section>'
        );
      })
      .join('') +
    '</div>'
  );
}

function openMeeting(group) {
  var body = meetingHtml(group),
    locked = group.status === '待线下评审' && can(state.role, 'review.perform');
  openDocumentDrawer(
    '线下裁定评审 · ' + group.groupId,
    body,
    locked
      ? '<button class="btn" data-v5="meeting-cancel" data-group="' +
          h(group.groupId) +
          '">取消会议并解除锁定</button>' +
          '<button class="btn primary" data-v5="meeting-save" data-group="' +
          h(group.groupId) +
          '">保存纪要及逐项裁定</button>'
      : '<button class="btn" data-v5="drawer-cancel">关闭</button>',
  );
}

function openManual(d, m) {
  var p = m.process,
    t = chosenTask(m);
  if (!p || !t) return;
  var parts = CHECKS.map(function (k) {
    var record = p.manualChecks[k],
      done = record && record.completed;
    var draft = m.manualDraft[k] || { result: '', rows: [] };
    if (done)
      return (
        '<section class="v5-issue-block"><b>' +
        h(k) +
        ' · 已完成</b><p>结论：' +
        h(record.result) +
        ' · ' +
        h(record.commit) +
        ' · ' +
        h(record.at) +
        '</p><small>发现问题：' +
        h((record.findings || []).join('、') || '无') +
        '；历史记录不因新增 Commit 清除。</small></section>'
      );
    return (
      '<section class="v5-issue-block" data-v5-manual-kind="' +
      h(k) +
      '"><h3>' +
      h(k) +
      '</h3>' +
      '<label>检查结果 <select data-v5-check-result="' +
      h(k) +
      '"><option value="">请选择</option>' +
      '<option value="无新增问题" ' +
      (draft.result === '无新增问题' ? 'selected' : '') +
      '>已完成－无新增问题</option>' +
      '<option value="发现问题" ' +
      (draft.result === '发现问题' ? 'selected' : '') +
      '>已完成－发现问题</option></select></label>' +
      '<div data-v5-finding-list="' +
      h(k) +
      '">' +
      (draft.rows || [])
        .map(function (row, index) {
          return findingRow(k, index, row);
        })
        .join('') +
      '</div>' +
      '<button type="button" class="btn" data-v5="add-finding" data-kind="' +
      h(k) +
      '">＋新增结构化问题</button></section>'
    );
  }).join('');
  openDocumentDrawer(
    '人工专业检视 · 三项独立记录',
    '<div class="v5-root"><div class="v35-notice">已完成 ' +
      counts(d, m) +
      '/3；只提交本次填写的检查，未填写的项目不标记完成。发现问题需填写独立问题条目。</div>' +
      parts +
      '</div>',
    '<button class="btn" data-v5="drawer-cancel">取消</button><button class="btn primary" data-v5="manual-save">保存本次人工检视</button>',
  );
}

function findingRow(kind, index, row) {
  row = row || {};
  return (
    '<div class="v5-finding" data-v5-finding="' +
    h(kind) +
    '" data-index="' +
    index +
    '">' +
    '<label>问题标题 <input data-v5-field="title" value="' +
    h(row.title || '') +
    '"></label>' +
    '<label>问题描述 / 证据（富文本）</label><div class="v5-editor-tools">' +
    editorButtons('v5-find-' + h(kind) + '-' + index) +
    '</div>' +
    '<div class="v5-editor" id="v5-find-' +
    h(kind) +
    '-' +
    index +
    '" data-v5-field="detail" contenteditable="true">' +
    (row.richHtml || '') +
    '</div>' +
    '<label>整改要求 <textarea data-v5-field="requirement">' +
    h(row.requirement || '') +
    '</textarea></label></div>'
  );
}

function openCandidate(d) {
  openDocumentDrawer(
    '候选规则及经验反馈',
    '<div class="v5-root"><label>反馈类型 <select id="v5FeedbackType">' +
      ['误报', '漏检', '规则不完善', '优化经验']
        .map(function (x) {
          return '<option>' + x + '</option>';
        })
        .join('') +
      '</select></label>' +
      '<label>关联 AI / 人工问题 ID（可选） <input id="v5FeedbackIssue" placeholder="如 ISS-001"></label>' +
      '<label>规则 / 规范编号（可选） <input id="v5FeedbackRule" placeholder="如 R-017"></label>' +
      '<label>反馈描述 / 建议（富文本，必填）</label><div class="v5-editor-tools">' +
      editorButtons('v5FeedbackEditor') +
      '</div>' +
      '<div class="v5-editor" id="v5FeedbackEditor" contenteditable="true"></div>' +
      '<label>相关证据 / 版本 <textarea id="v5FeedbackEvidence">' +
      h(d.commit) +
      '</textarea></label>' +
      '</div>',
    '<button class="btn" data-v5="drawer-cancel">取消</button><button class="btn primary" data-v5="feedback-save">保存候选反馈</button>',
  );
}

function openIssue(id) {
  var i = data().issues.find(function (x) {
    return x.id === id;
  });
  if (!i) return;
  openDocumentDrawer(
    '检视问题详情 · ' + h(id),
    '<div class="v5-root"><h3>' +
      h(i.id) +
      ' · ' +
      h(i.title) +
      '</h3><p>状态：' +
      h(i.status) +
      '<br>原始 Commit：' +
      h(i.commit) +
      '</p><p>AI 证据：' +
      h(i.evidence || '无') +
      '</p><p>开发异议：' +
      h(i.dispute || '无') +
      '</p>' +
      '<p>人工裁定：' +
      h(i.verdict || '未裁定') +
      '</p><p>AI 复检：' +
      h(i.recheckedCommit || '未复检') +
      '</p></div>',
  );
}

function addFinding(kind) {
  var container = document.querySelector('[data-v5-finding-list="' + kind + '"]');
  if (!container) return;
  var index = container.querySelectorAll('[data-v5-finding]').length;
  container.insertAdjacentHTML('beforeend', findingRow(kind, index, {}));
}

function parseText(html) {
  var t = document.createElement('div');
  t.innerHTML = html || '';
  return (t.innerText || t.textContent || '').trim();
}

function getHtml(id) {
  var node = document.getElementById(id);
  return node ? node.innerHTML.trim() : '';
}

function captureBatch(m) {
  document.querySelectorAll('[data-v5-batch-editor]').forEach(function (node) {
    m.batchDraft[node.dataset.v5BatchEditor] = node.innerHTML;
  });
}

function saveBatch() {
  var d = data(),
    m = model(d),
    issues = selectedIssues(d, m);
  if (!issues.length) {
    showToast('选中的问题已被其他动作处理，请重新选择', 'warn');
    return;
  }
  captureBatch(m);
  for (var n = 0; n < issues.length; n++) {
    var i = issues[n];
    if (!parseText(m.batchDraft[i.id])) {
      showToast('请填写 ' + i.id + ' 的独立整改反馈', 'warn');
      var node = document.querySelector('[data-v5-batch-editor="' + i.id + '"]');
      if (node) {
        node.focus();
        node.scrollIntoView({ block: 'center' });
      }
      return;
    }
  }
  issues.forEach(function (i) {
    var rich = m.batchDraft[i.id];
    i.verdict = '人工裁定必须整改';
    i.verdictRich = rich;
    i.reply = parseText(rich);
    i.status = '待整改';
    i.humanVerdictAt = stamp();
    i.humanVerdictBy = ACTOR;
    m.verdicts.push({
      issueId: i.id,
      taskId: m.selectedTaskId,
      richHtml: rich,
      result: '整改',
      at: stamp(),
    });
  });
  var t = chosenTask(m);
  if (t) t.status = '已返回整改';
  m.selected = [];
  d.v47NeedsNewCommit = true;
  d.prep = { owner: d.developer, smoke: null, self: null };
  logDevEvent('人工裁定 ' + issues.length + ' 项返回开发整改（逐 issueId 独立反馈）');
  closeDrawer();
  App.render();
  showToast('已分别保存 ' + issues.length + ' 条意见，返回开发整改');
}

function saveNoIssue() {
  var d = data(),
    m = model(d),
    items = selectedIssues(d, m),
    reason = (document.getElementById('v5NoIssueReason') || {}).value || '人工复核确认无问题';
  if (!items.length) {
    showToast('问题已改变状态，请重新勾选', 'warn');
    return;
  }
  items.forEach(function (i) {
    i.status = '已关闭';
    i.verdict = '裁定无问题';
    i.reply = reason;
    i.humanVerdictAt = stamp();
    m.verdicts.push({
      issueId: i.id,
      taskId: m.selectedTaskId,
      result: '无问题',
      reason: reason,
      at: stamp(),
    });
  });
  m.selected = [];
  markTask(d, m);
  closeDrawer();
  App.render();
  showToast('所选 ' + items.length + ' 条问题已独立关闭');
}

function startMeeting() {
  var d = data(),
    m = model(d),
    items = selectedIssues(d, m);
  if (!items.length) {
    showToast('请选择未锁定的待裁定问题', 'warn');
    return;
  }
  var id = newId('MEET', m.meetings);
  var group = {
    groupId: id,
    taskId: m.selectedTaskId,
    issueIds: items.map(function (i) {
      return i.id;
    }),
    status: '待线下评审',
    name: '',
    time: '',
    minutes: '',
    decisions: {},
    createdAt: stamp(),
  };
  m.meetings.push(group);
  items.forEach(function (i) {
    i.meetingGroupId = id;
    i.status = '待线下评审';
  });
  m.selected = [];
  logDevEvent(
    '线下会议 ' +
      id +
      ' 独占锁定 ' +
      items
        .map(function (i) {
          return i.id;
        })
        .join('、'),
  );
  App.render();
  openMeeting(group);
}

function saveMeeting(group) {
  var d = data(),
    m = model(d),
    name = (document.getElementById('v5MeetingName') || {}).value || '',
    time = (document.getElementById('v5MeetingTime') || {}).value || '',
    minutes = getHtml('v5Minutes');
  if (!parseText(minutes)) {
    showToast('会议纪要不能为空', 'warn');
    return;
  }
  var decisions = {};
  for (var id of group.issueIds) {
    var sel = document.querySelector('[data-v5-meeting-verdict="' + id + '"]'),
      note = document.querySelector('[data-v5-meeting-reason="' + id + '"]');
    var result = sel && sel.value,
      reason = note && note.value.trim();
    if (!result || !reason) {
      showToast(id + ' 缺少独立裁定结论或依据', 'warn');
      if (sel) sel.focus();
      return;
    }
    decisions[id] = { result: result, reason: reason };
  }
  group.name = name;
  group.time = time;
  group.minutes = minutes;
  group.decisions = decisions;
  group.status = '已完成';
  group.completedAt = stamp();
  group.issueIds.forEach(function (id) {
    var issue = d.issues.find(function (x) {
      return x.id === id;
    });
    if (!issue) return;
    var decision = decisions[id];
    issue.status = decision.result === '整改' ? '待整改' : '已关闭';
    issue.verdict = '会议 ' + group.groupId + '：' + decision.result;
    issue.reply = decision.reason;
    issue.humanVerdictAt = stamp();
    m.verdicts.push({
      issueId: id,
      taskId: group.taskId,
      meetingGroupId: group.groupId,
      result: decision.result,
      reason: decision.reason,
      at: stamp(),
    });
  });
  var t = chosenTask(m);
  if (
    t &&
    group.issueIds.some(function (id) {
      return (
        (
          d.issues.find(function (i) {
            return i.id === id;
          }) || {}
        ).status === '待整改'
      );
    })
  ) {
    t.status = '已返回整改';
    d.v47NeedsNewCommit = true;
    d.prep = { owner: d.developer, smoke: null, self: null };
  }
  m.selected = [];
  closeDrawer();
  App.render();
  showToast('会议纪要与逐问题裁定已保存');
}

function cancelMeeting(group) {
  var reason = window.prompt('请输入取消会议的原因（必填）', '');
  if (!reason || !reason.trim()) {
    showToast('取消原因不能为空，会议仍保持锁定', 'warn');
    return;
  }
  var d = data();
  model(d);
  group.status = '已取消';
  group.cancelReason = reason.trim();
  group.cancelledAt = stamp();
  group.issueIds.forEach(function (id) {
    var i = d.issues.find(function (x) {
      return x.id === id;
    });
    if (i && i.meetingGroupId === group.groupId && i.status === '待线下评审') {
      i.meetingGroupId = null;
      i.status = i.dispute ? '异议待裁定' : '待人工处置';
    }
  });
  closeDrawer();
  App.render();
  showToast('会议已取消，问题锁定已解除，审计记录保留');
}

function manualSave() {
  var d = data(),
    m = model(d),
    p = m.process;
  if (!p) return;
  var changes = [],
    checks = CHECKS.filter(function (k) {
      return !(p.manualChecks[k] && p.manualChecks[k].completed);
    });
  for (var k of checks) {
    var select = document.querySelector('[data-v5-check-result="' + k + '"]'),
      result = select && select.value;
    if (!result) continue;
    var rows = [...document.querySelectorAll('[data-v5-finding="' + k + '"]')].map(function (el) {
      var title = el.querySelector('[data-v5-field="title"]'),
        description = el.querySelector('[data-v5-field="detail"]'),
        requirement = el.querySelector('[data-v5-field="requirement"]');
      return {
        title: (title && title.value.trim()) || '',
        richHtml: (description && description.innerHTML.trim()) || '',
        requirement: (requirement && requirement.value.trim()) || '',
      };
    });
    if (result === '发现问题') {
      if (!rows.length) {
        showToast(k + '：发现问题必须至少新增一条结构化问题', 'warn');
        return;
      }
      var missing = rows.findIndex(function (r) {
        return !r.title || !parseText(r.richHtml) || !r.requirement;
      });
      if (missing >= 0) {
        showToast(k + ' 第 ' + (missing + 1) + ' 条缺少问题标题、证据或整改要求', 'warn');
        return;
      }
    }
    changes.push({ kind: k, result: result, rows: result === '发现问题' ? rows : [] });
  }
  if (!changes.length) {
    showToast('请至少完成一项尚未保存的检查', 'warn');
    return;
  }
  changes.forEach(function (change) {
    // Allocate IDs after every insert: multiple findings in one check must never share an ID.
    var ids = [];
    change.rows.forEach(function (row) {
      var issueId = newId('HUM', d.issues);
      var issue = {
        id: issueId,
        source: '人工检视',
        title: row.title,
        evidence: parseText(row.richHtml),
        richHtml: row.richHtml,
        requirement: row.requirement,
        kind: change.kind,
        commit: d.commit,
        originCommit: d.commit,
        latestCommit: d.commit,
        run: (currentRun(d) || {}).id || '',
        status: '待整改',
        reviewTaskId: m.selectedTaskId,
        processId: p.id,
        createdBy: ACTOR,
        createdAt: stamp(),
        reply: '',
      };
      d.issues.push(issue);
      ids.push(issueId);
    });
    p.manualChecks[change.kind] = {
      completed: true,
      result: change.result,
      findings: ids,
      commit: d.commit,
      at: stamp(),
      reviewTaskId: m.selectedTaskId,
    };
    d.manual.push({
      kind: change.kind,
      commit: d.commit,
      result: change.result,
      text: '人工专业检视（V5）',
      at: stamp(),
      processId: p.id,
      reviewTaskId: m.selectedTaskId,
    });
  });
  var task = chosenTask(m);
  if (
    task &&
    changes.some(function (c) {
      return c.rows.length;
    })
  ) {
    task.status = '已返回整改';
    d.v47NeedsNewCommit = true;
    d.prep = { owner: d.developer, smoke: null, self: null };
  } else markTask(d, m);
  logDevEvent(
    '人工专业检视保存 ' +
      changes
        .map(function (c) {
          return c.kind + ' · ' + c.result;
        })
        .join('；'),
  );
  closeDrawer();
  App.render();
  showToast('人工专业检视已保存 ' + changes.length + ' 项；已完成 ' + counts(d, m) + '/3');
}

function saveCandidate() {
  var d = data(),
    m = model(d),
    rich = getHtml('v5FeedbackEditor'),
    txt = parseText(rich);
  if (!txt) {
    showToast('请填写规则反馈建议', 'warn');
    return;
  }
  var id = newId('FB', m.feedback);
  var ref = (document.getElementById('v5FeedbackIssue') || {}).value || '';
  var item = {
    id: id,
    type: (document.getElementById('v5FeedbackType') || {}).value || '规则不完善',
    relatedIssueIds: ref.split(/[,，\s]+/).filter(Boolean),
    ruleId: (document.getElementById('v5FeedbackRule') || {}).value || '',
    richHtml: rich,
    text: txt,
    evidence: (document.getElementById('v5FeedbackEvidence') || {}).value || '',
    commit: d.commit,
    at: stamp(),
    owner: ACTOR,
    status: '候选',
  };
  m.feedback.push(item);
  logDevEvent('新增候选规则反馈 ' + id);
  closeDrawer();
  App.render();
  showToast('已保存候选规则反馈；不影响检视准出');
}

function approve(d, m) {
  var g = approvalState(d, m);
  if (!g.passed) {
    showToast('准出受阻：请核对未闭环问题及人工三项记录', 'warn');
    return;
  }
  if (m.process.approval || d.handoff || m.process.currentCommit!==d.commit||d.v47NeedsNewCommit)return;
  var at = stamp(),
    record = {
      processId: m.process.id,
      commit: d.commit,
      at: at,
      reviewer: ACTOR,
      closedIssueIds: (d.issues || [])
        .filter(function (i) {
          return CLOSED.includes(i.status);
        })
        .map(function (i) {
          return i.id;
        }),
    };
  m.process.approval = record;
  d.approval = { commit: d.commit, at: at, reviewer: ACTOR, processId: record.processId };
  d.handoff = true;
  if (syncHandoff() !== d.commit) {
    m.process.approval = null;
    d.approval = null;
    d.handoff = false;
    showToast('移交 Commit 校验失败', 'warn');
    return;
  }
  logDevEvent('检视过程 ' + m.process.id + ' 已通过版本提测，移交 ' + d.commit + ' 至冒烟测试');
  m.tasks.forEach(function (t) {
    t.status = '已完成';
  });
  var p = project();
  p.status = '进行中';
  p.flowStatus = '测试阶段';
  markFeedbackReviewed(d.commit, at);
  p.progress = Math.max(Number(p.progress) || 0, 60);
  state.lifecycleStage = 'testing';
  App.testingInit();
  state.testingSection = 'smoke';
  state.projectSection = 'lifecycle';
  state.view = 'project-lifecycle';
  App.render();
  showToast('正式检视通过，版本提测完成，已进入冒烟测试');
}

function updateDevDrawer() {
  if (!can(state.role, 'dev.submit')) return;
  var root = document.getElementById('drawerBody');
  if (!root) return;
  root.querySelectorAll('[data-v35="request-formal"]').forEach(function (btn) {
    btn.remove();
  });
  root.querySelectorAll('[data-v35="handoff"]').forEach(function (btn) {
    var section = btn.closest('.v35-panel');
    if (section) section.remove();
  });
  var d = data(),
    m = model(d),
    check = canSubmit(d, m);
  var block = document.createElement('section');
  block.className = 'v35-panel v5-dev-review-entry';
  block.innerHTML =
    '<div class="v35-panel-head"><h3>提交人工检视</h3></div><div class="v35-panel-body">' +
    '<div class="v35-notice ' +
    (check.ok ? '' : 'warn') +
    '">' +
    h(
      check.ok
        ? '已满足提交条件 · ' + check.type + ' · 待裁定 ' + check.issues.length + ' 条'
        : check.reason,
    ) +
    '</div>' +
    '<button class="btn primary" data-v5="dev-submit" ' +
    (!check.ok ? 'disabled' : '') +
    '>提交人工检视</button>' +
    (m.process
      ? '<p class="v35-mini">过程 ' +
        h(m.process.id) +
        ' · 历史待办 ' +
        m.tasks.length +
        ' 条 · 人工检查 ' +
        counts(d, m) +
        '/3</p>'
      : '') +
    '</div>';
  root.appendChild(block);
}

function entries() {
  var out = [];
  Object.keys(devReviewStore).forEach(function (pid) {
    var d = devReviewStore[pid],
      m = d && d.reviewV5;
    if (!m||!visible(projects[pid])||workOwner(projects[pid],'review','reviewer')!==uid()) return;
    m.tasks.forEach(function (t) {
      out.push({
        pid: pid,
        type: 'formal',
        title: t.type + ' · ' + d.task,
        id: t.taskId,
        commit: t.commit,
        status: t.status,
        taskId: t.taskId,
        round: t.round,
      });
    });
  });
  return out.sort(function (a, b) {
    return b.round - a.round;
  });
}

/** V56 检视流程 V5 */
export function initReviewProcess() {
  App.renderReviewerWorkspace = function (d) {
    return reviewerPage(d);
  };
  oldAI = App.openAiReviewDrawer;
  App.openAiReviewDrawer = function () {
    oldAI();
    updateDevDrawer();
  };
  oldPerformAi = App.performAiReview;
  App.performAiReview = function (mode) {
    var d = data(),
      oldRun = (currentRun(d) || {}).id || '',
      oldCount = d.issues.length;
    var wasRecheck = isRecheckRun();
    if (mode === 'pass' && wasRecheck) {
      // Recheck accepted issues; never close merely because Commit changed.
      d.issues.forEach(function (i) {
        if (i.status === '待整改' && i.commit !== d.commit) i.status = '待复检';
      });
    }
    oldPerformAi(mode);
    var r = currentRun(d);
    if (!r || r.id === oldRun) return;
    var m = model(d);
    d.issues.slice(oldCount).forEach(function (i) {
      if (!i.originCommit) i.originCommit = i.commit;
      i.latestCommit = d.commit;
      if (m.process) i.processId = m.process.id;
    });
    if (mode === 'pass' && r.result === '完成') {
      d.issues.forEach(function (i) {
        if (i.status === '待人工处置' && i.aiFailedRunId && i.commit !== d.commit) {
          i.status = '已闭环';
          i.recheckedCommit = d.commit;
          i.recheckRunId = r.id;
          i.resolution = 'AI 再次有效复检通过（Mock）';
        }
        if (
          ['待复检', '待整改'].includes(i.status) &&
          i.commit !== d.commit &&
          (i.source === '人工检视' || i.humanVerdictBy === ACTOR || i.meetingGroupId)
        ) {
          i.status = '已关闭';
          i.latestCommit = d.commit;
          i.recheckedCommit = d.commit;
          i.recheckedAt = stamp();
          i.resolution = 'AI 复检通过（Mock）';
          i.recheckRunId = r.id;
        }
        if (i.source === 'AI 执行异常' && i.status === '待人工处置' && i.commit === d.commit) {
          i.status = '已关闭';
          i.resolution = '重新执行 AI 检视成功（Mock）';
          i.recheckRunId = r.id;
        }
      });
    } else if (mode === 'issues') {
      d.issues.forEach(function (i) {
        if (i.status === '待复检' && i.commit !== d.commit) i.status = '待整改';
      });
      if (wasRecheck) {
        // Distinct NEW finding in a recheck, rather than creating a second ID for a failed old finding.
        var title = '复检发现新增接口映射与设计方案不一致';
        if (
          !d.issues.some(function (i) {
            return i.title === title && i.commit === d.commit;
          })
        ) {
          d.issues.push({
            id: newId('ISS', d.issues),
            source: 'AI 检视',
            title: title,
            evidence: '当前复检批次 ' + r.id + ' · 独立新增问题（Mock）',
            commit: d.commit,
            run: r.id,
            status: '待整改',
            createdAt: stamp(),
            dispute: '',
            reply: '',
          });
        }
      }
    }
    if (mode === 'fail') {
      // Preserve existing issue IDs when AI cannot verify a recheck.
      var candidates = openItems(d).filter(function (i) {
        return ['待整改', '待复检'].includes(i.status) && i.commit !== d.commit;
      });
      if (candidates.length) {
        candidates.forEach(function (i) {
          i.status = '待人工处置';
          i.aiFailedRunId = r.id;
          i.reply = (i.reply || '') + '；' + r.id + ' AI 复检无法判断，待人工处置';
        });
      } else if (
        !d.issues.some(function (i) {
          return i.source === 'AI 执行异常' && i.commit === d.commit && i.status === '待人工处置';
        })
      ) {
        var id = newId('ERR', d.issues);
        d.issues.push({
          id: id,
          source: 'AI 执行异常',
          title: 'AI 检视执行失败 / 无法判断',
          evidence: '批次 ' + r.id + ' · ' + d.commit,
          commit: d.commit,
          run: r.id,
          status: '待人工处置',
          createdAt: stamp(),
          dispute: 'AI 无法判断',
        });
      }
    }
    if (m.process) {
      var last = m.tasks[m.tasks.length - 1];
      if (last && last.status !== '已完成') markTask(d, m);
    }
    App.openAiReviewDrawer();
  };
  App.reviewerTaskEntries = entries;
  App.openReviewerTask = function (pid) {
    if (!projects[pid]) return;
    state.projectId = pid;
    state.developmentView = 'reviewer';
    var d = data(),
      m = model(d);
    m.selectedTaskId = (m.tasks[m.tasks.length - 1] || {}).taskId || '';
    state.projectSection = 'lifecycle';
    state.lifecycleStage = 'development';
    setView('project-lifecycle');
  };
  App.renderReviewerTaskTable = function () {
    var list = entries();
    return (
      '<div class="card table-wrap"><table class="v5-table"><thead><tr><th>检视待办</th><th>项目</th><th>Commit</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
      (list
        .map(function (t) {
          return (
            '<tr><td>' +
            h(t.id) +
            ' · ' +
            h(t.title) +
            '</td><td>' +
            h(projects[t.pid].name) +
            '</td><td>' +
            h(t.commit) +
            '</td><td>' +
            h(t.status) +
            '</td><td><button class="btn" data-v5="personal-open" data-pid="' +
            h(t.pid) +
            '" data-task="' +
            h(t.taskId) +
            '">进入专业检视</button></td></tr>'
          );
        })
        .join('') || '<tr><td colspan="5">暂无正式检视任务，须由开发工程师主动提交。</td></tr>') +
      '</tbody></table></div>'
    );
  };
  App.renderReviewerTasksPage = function () {
    return (
      '<section class="page">' +
      commonHead(
        '个人工作台 / 我的任务',
        '检视任务待办',
        '正式人工介入任务统一从 reviewTasks 读取，不按单个异议即时生成模拟待办。',
      ) +
      App.renderReviewerTaskTable() +
      '</section>'
    );
  };
  App.renderReviewerTodoWidget = function () {
    const pending = entries().filter((task) => task.status !== '已完成');
    if (!pending.length) return '';
    return (
      '<div class="mini-list">' +
      pending
        .slice(0, 4)
        .map(function (t) {
          return (
            '<div class="mini-list-row"><div class="grow"><strong>' +
            h(t.id) +
            ' · ' +
            h(t.title) +
            '</strong><small>' +
            h(t.commit) +
            ' · ' +
            h(t.status) +
            '</small></div><button class="op" data-v5="personal-open" data-pid="' +
            h(t.pid) +
            '" data-task="' +
            h(t.taskId) +
            '">处理</button></div>'
          );
        })
        .join('') +
      '<div><button class="btn" data-v41-task="all">查看全部检视待办</button></div></div>'
    );
  };
  App.renderReviewerSummaryWidget = function () {
    return (
      '<div class="compact-metrics"><div class="compact-metric"><span>正式人工检视待办</span><b>' +
      entries().filter(function (t) {
        return t.status !== '已完成';
      }).length +
      '</b></div><div class="compact-metric"><span>累计人工介入轮次</span><b>' +
      entries().length +
      '</b></div></div>'
    );
  };
  document.addEventListener(
    'click',
    function (event) {
      var b = event.target.closest('[data-v5]');
      if (!b) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      var action = b.dataset.v5,
        d = data(),
        m = model(d);
      if (action === 'drawer-cancel') {
        closeDrawer();
        return;
      }
      if (action === 'choose-task') {
        m.selectedTaskId = b.dataset.task;
        m.selected = [];
        App.render();
        return;
      }
      if (action === 'personal-open') {
        var pid = b.dataset.pid;
        if (!projects[pid]) return;
        state.projectId = pid;
        state.developmentView = 'reviewer';
        d = data();
        m = model(d);
        m.selectedTaskId = b.dataset.task;
        state.projectSection = 'lifecycle';
        state.lifecycleStage = 'development';
        setView('project-lifecycle');
        return;
      }
      if (action === 'dev-submit') {
        if (createReview(d)) {
          App.openAiReviewDrawer();
          showToast('已生成一条新的正式人工检视待办');
        }
        return;
      }
      if (
        !can(state.role, 'review.perform') &&
        !['ai-details', 'issue-detail', 'meeting-open'].includes(action)
      ) {
        showToast('仅检视工程师可编辑检视内容', 'warn');
        return;
      }
      if (action === 'ai-details') {
        App.openAiResultsEvidence();
        return;
      }
      if (action === 'issue-detail') {
        openIssue(b.dataset.id);
        return;
      }
      if(!m.process?.firstFormalTaskId&&['approve','manual-open','manual-save','feedback-save'].includes(action))return;
      if (!m.process || m.process.approval) {
        if (!['meeting-open', 'editor-format'].includes(action)) return;
      }
      if (action === 'batch-feedback') {
        openBatchFeedback(d, m);
        return;
      }
      if (action === 'batch-feedback-save') {
        saveBatch();
        return;
      }
      if (action === 'batch-noissue') {
        openBatchNoIssue(d, m);
        return;
      }
      if (action === 'batch-noissue-save') {
        saveNoIssue();
        return;
      }
      if (action === 'batch-meeting') {
        startMeeting();
        return;
      }
      if (action === 'meeting-open') {
        let group = m.meetings.find(function (x) {
          return x.groupId === b.dataset.group;
        });
        if (group) openMeeting(group);
        return;
      }
      if (action === 'meeting-save') {
        let group = m.meetings.find(function (x) {
          return x.groupId === b.dataset.group;
        });
        if (group && group.status === '待线下评审') saveMeeting(group);
        return;
      }
      if (action === 'meeting-cancel') {
        let group = m.meetings.find(function (x) {
          return x.groupId === b.dataset.group;
        });
        if (group && group.status === '待线下评审') cancelMeeting(group);
        return;
      }
      if (action === 'manual-open') {
        openManual(d, m);
        return;
      }
      if (action === 'manual-save') {
        manualSave();
        return;
      }
      if (action === 'add-finding') {
        addFinding(b.dataset.kind);
        return;
      }
      if (action === 'feedback-open') {
        openCandidate(d, m);
        return;
      }
      if (action === 'feedback-save') {
        saveCandidate();
        return;
      }
      if (action === 'approve') {
        approve(d, m);
        return;
      }
      if (action === 'editor-format') {
        var e = document.getElementById(b.dataset.target);
        if (!e) return;
        e.focus();
        document.execCommand(
          b.dataset.format,
          false,
          b.dataset.format === 'formatBlock' ? 'h3' : null,
        );
        return;
      }
    },
    true,
  );
  document.addEventListener(
    'change',
    function (e) {
      var box = e.target.closest('[data-v5-issue]');
      if (box) {
        var m = model(data()),
          id = box.dataset.v5Issue;
        m.selected = box.checked
          ? unique(m.selected.concat(id))
          : m.selected.filter(function (x) {
              return x !== id;
            });
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    function (event) {
      var node = event.target.closest(
        '[data-v35="confirm-dispute-batch"],[data-v35="confirm-dispute"]',
      );
      if (!node || state.lifecycleStage !== 'development' || state.role !== 'developer') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      var d = data(),
        f = document.getElementById('v45DisputeText') || document.getElementById('v40DisputeText');
      var reason = f && f.value.trim();
      if (!reason) {
        showToast('请填写对应问题的具体异议理由', 'warn');
        return;
      }
      var ids = node.dataset.v35 === 'confirm-dispute' ? [node.dataset.id] : d.v45DisputeIds || [];
      var matched = d.issues.filter(function (i) {
        return ids.includes(i.id) && ['待整改', '待处理', '待开发确认'].includes(i.status);
      });
      if (!matched.length) {
        showToast('问题状态已改变，请重新选择', 'warn');
        return;
      }
      const reviewer=workOwner(project(),'review','reviewer')
      if(!reviewer)return showToast('请先由项目经理补配检视主责','warn')
      const m=model(d)
      m.process??={id:newId('PROC',(d.reviewArchives||[]).map(a=>a.process).filter(Boolean)),currentCommit:d.commit,firstReviewCommit:'',firstFormalTaskId:'',manualChecks:{},approval:null}
      let task=m.tasks.at(-1)
      if(!task||task.status==='已完成'){
      task={taskId:newId('REV',[...(d.reviewArchives||[]).flatMap(a=>a.tasks),...m.tasks]),processId:m.process.id,round:m.tasks.length+1,type:'异议裁定',early:!m.process.firstFormalTaskId,commit:d.commit,version:reviewVersion(d,d.commit),aiRunId:currentRun(d)?.id,issueIds:[],status:'待处理',createdAt:stamp(),owner:d.developer,recipient:reviewer}
      m.tasks.push(task)
      }
      m.selectedTaskId=task.taskId
      matched.forEach(function (i) {
        if(!task.issueIds.includes(i.id))task.issueIds.push(i.id)
        i.originCommit||=i.commit;i.processId=m.process.id;i.humanTaskId=task.taskId;i.reviewTaskId=task.taskId
        ;(i.disputeHistory??=[]).push({reason,commit:d.commit,run:i.run,recipient:reviewer,at:stamp()})
        i.dispute = reason;
        i.status = '异议待裁定';
        i.disputeAt = stamp();
        i.disputeOwner = d.developer;
      });
      d.v45Selection = [];
      d.v45DisputeIds = [];
      var modal = document.getElementById('modalRoot');
      if (modal) {
        modal.classList.remove('show');
        modal.innerHTML = '';
      }
      logDevEvent(
        '提交异议 ' +
          matched
            .map(function (i) {
              return i.id;
            })
            .join('、') +
          '，已交检视主责裁定',
      );
      d.section = 'issues';
      App.openAiReviewDrawer();
      showToast('异议已交检视主责，其他问题可继续整改');
    },
    true,
  );
}
