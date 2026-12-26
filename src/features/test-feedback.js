/** Each return, repair and regression refers to the same project defect and exact Commit. */
import { SAMPLE_REPO, SAMPLE_COMMIT, SAMPLE_BRANCH } from '../data/testing-sample.js';
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { project, state } from '../store/state.js';
import { bugBlank, ensureBugRecords } from '../store/bugs.js';
import {
  createReviewModel,
  documentId,
  getDevReview,
  getFlow,
} from '../store/lifecycle.js';
import { closeDrawer, closeModal, openDocumentDrawer, openModal } from '../components/overlays.js';
import { showToast } from '../components/toast.js';
import { canExecuteTest, canReturnTest } from './test-stage-access.js';
import { getReleaseGate } from './version-anchor.js';
import { freezeAndRestart, freezesMaterials, invalidateDownstreamTests } from './test-return.js';
import { testReturnTargets } from '../pages/project/planning.js';
import { setView } from '../core/navigation.js';
import { syncReleaseTask, syncSystemTestingTask } from './testing-tasks.js';

const kinds = { smoke: '冒烟测试', single: '单板测试', long: '长运测试', system: '整机测试' };
const fields = { phenomenon: '问题现象', requirement: '整改要求', expected: '预期结果' };
const timestamp = () => new Date().toLocaleString('zh-CN', { hour12: false });

export function projectFeedback() {
  return (state.bugRecords || []).filter(
    (row) => row.projectId === state.projectId && row.testFeedback,
  );
}
export function repairsDue() {
  return projectFeedback().filter((row) => ['待整改', '待检视'].includes(row.status));
}
function button(action, label, attrs = {}) {
  const attributes = Object.entries(attrs)
    .map(([k, v]) => ' data-' + k + '="' + esc(v) + '"')
    .join('');
  return (
    '<button type="button" class="btn" data-feedback="' +
    action +
    '"' +
    attributes +
    '>' +
    esc(label) +
    '</button>'
  );
}
function line(label, value) {
  return '<p><strong>' + esc(label) + '</strong>　' + esc(value || '—') + '</p>';
}
function defectRow(row) {
  return (
    '<div class="v5-row"><span><b>' +
    esc(row.name) +
    '</b><small>' +
    esc(row.id) +
    '</small> · ' +
    esc(kinds[row.testFeedback.kind]) +
    ' · ' +
    esc(row.status) +
    '</span>' +
    button('view-defect', '查看', { id: row.id }) +
    '</div>'
  );
}
export function feedbackList(title) {
  const rows = projectFeedback();
  return rows.length
    ? '<section class="v35-panel development-feedback"><h3>' +
        esc(title) +
        '</h3><div class="development-feedback-rows">' +
        rows.map(defectRow).join('') +
        '</div></section>'
    : '';
}
export function feedbackEvidence() {
  return (
    '<div class="v5-evidence"><b>缺陷反馈</b>' +
    (projectFeedback().map(defectRow).join('') || '<p>暂无测试退回的缺陷。</p>') +
    '</div>'
  );
}
function feedbackRounds(rounds) {
  return rounds
    .map(
      (r, i) =>
        '<section class="v5-evidence"><h4>第 ' +
        (i + 1) +
        ' 轮 · ' +
        esc(r.foundCommit) +
        '</h4>' +
        line('测试反馈', r.actor + ' · ' + r.at) +
        (r.returnTarget ? line('退回阶段', r.returnTarget) : '') +
        Object.entries(fields)
          .map(([k, label]) => line(label, r[k]))
          .join('') +
        r.repairs
          .map((fix) => line('开发整改', [fix.commit, fix.owner, fix.at, fix.summary].join(' · ')))
          .join('') +
        (r.review
          ? line('检视准出', [r.review.commit, r.review.actor, r.review.at].join(' · '))
          : '') +
        (r.verification
          ? line(
              '回归验证',
              [
                r.verification.result,
                r.verification.commit,
                r.verification.actor,
                r.verification.at,
              ].join(' · '),
            )
          : '') +
        '</section>',
    )
    .join('');
}

export function openFeedbackDetail(row) {
  openDocumentDrawer(
    '缺陷反馈 · ' + row.id,
    '<div class="review-evidence-detail">' +
      line('所属项目', row.project) +
      line('测试环节', kinds[row.testFeedback.kind]) +
      line('状态', row.status) +
      line('开发负责人', row.resolver) +
      feedbackRounds(row.testFeedback.rounds) +
      '</div>',
    undefined,
    row.projectId,
  );
}
function commitAddress(address, commit) {
  if (!address || !commit) return '';
  try {
    const url = new URL(/^[\w.-]+\//.test(address) ? 'https://' + address : address);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    const repoPath = url.pathname
      .split('/-/')[0]
      .replace(/\/+$/, '')
      .replace(/\.git$/, '');
    if (!repoPath || repoPath === '/') return '';
    url.pathname = repoPath + '/-/commit/' + encodeURIComponent(commit);
    url.search = url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}
function gitlabLink(url, { mock = false, commit = false, label = url, branch } = {}) {
  const attributes =
    (commit ? ' data-commit-link' : '') +
    (mock ? ' data-feedback="preview-gitlab"' : ' target="_blank" rel="noopener noreferrer"') +
    (mock && branch ? ' data-gitlab-branch="' + esc(branch) + '"' : '');
  return (
    '<a href="' +
    esc(url) +
    '"' +
    attributes +
    '>' +
    esc(label) +
    '</a>' +
    (mock ? ' <small>示例</small>' : '')
  );
}
export function archivedCommitLink(address, commit, branch) {
  const url = commitAddress(address, commit);
  return url
    ? gitlabLink(url, {
        commit: true,
        mock: address === SAMPLE_REPO,
        label: '查看 GitLab 版本',
        branch,
      })
    : '';
}

function repoLink(address) {
  try {
    const url = new URL(/^[\w.-]+\//.test(address) ? 'https://' + address : address);
    if (['https:', 'http:'].includes(url.protocol)) {
      return gitlabLink(url.href, { mock: url.href === SAMPLE_REPO });
    }
  } catch {
    // Older demo records may have a repository label instead of a URL.
  }
  const sample = gitlabLink(SAMPLE_REPO, { mock: true });
  return address ? esc(address) + ' · ' + sample : sample;
}
export function versionList(d) {
  return (
    '<div class="v5-evidence"><b>GitLab 仓库 / Commit</b><p>当前关联　' +
    repoLink(d.repo || SAMPLE_REPO) +
    ' · ' +
    esc(d.branch) +
    '</p>' +
    (d.commits
      .slice()
      .reverse()
      .map(
        (c) =>
          '<div class="v5-row"><span>' +
          esc(c.commit) +
          ' · ' +
          (c.commit === d.commit ? '当前版本' : '历史版本') +
          ' · ' +
          esc(c.owner) +
          '</span>' +
          button('view-version', '查看', { commit: c.commit }) +
          '</div>',
      )
      .join('') ||
      '<p>示例版本 · ' +
        SAMPLE_COMMIT +
        ' ' +
        button('view-version', '查看', { commit: SAMPLE_COMMIT }) +
        '</p>') +
    '</div>'
  );
}
function openVersion(d, commit) {
  const record =
    d.commits.find((c) => c.commit === commit) ||
    (!d.commits.length && commit === SAMPLE_COMMIT
      ? {
          repo: SAMPLE_REPO,
          commit,
          branch: SAMPLE_BRANCH,
          owner: '开发工程师（示例）',
          at: '示例记录',
        }
      : null);
  if (!record) return;
  openDocumentDrawer(
    'GitLab 版本 · ' + commit,
    '<div class="review-evidence-detail">' + renderCommitDetails(d, commit, record) + '</div>',
    undefined,
    state.projectId,
  );
}

export function renderReleaseCommitDetails(d, release) {
  const { commit, archive } = release;
  const source = archive?.source?.commit === commit ? archive.source : null;
  const record = d.commits.find((item) => item.commit === commit);
  return renderCommitDetails(d, commit, record, {
    source,
    development: archive?.development,
    repo: release.repo,
  });
}

function renderCommitDetails(d, commit, record, release) {
  const active = commit === d.commit;
  const value = (key) => release?.source?.[key] ?? record?.[key];
  const address = value('repo') ?? release?.repo ?? (active ? d.repo : '');
  const realLink = commitAddress(address, commit);
  const link = realLink || (!release ? commitAddress(SAMPLE_REPO, SAMPLE_COMMIT) : '');
  const storedApproval = release?.development?.review;
  const approval =
    (storedApproval?.commit === commit ? storedApproval : null) ||
    (active && (!release || d.approval?.commit === commit) ? d.approval : null) ||
    d.reviewArchives?.find((item) => item.commit === commit)?.approval;
  const archivedRuns = release?.development?.runs?.filter((run) => run.commit === commit);
  const runs = archivedRuns?.length ? archivedRuns : d.runs.filter((run) => run.commit === commit);
  const show = (label, content) => line(label, content || (release ? '未记录' : ''));
  const related = (round) =>
    round.foundCommit === commit ||
    round.repairs.some((fix) => fix.commit === commit) ||
    (release && round.verification?.commit === commit);
  const defects = projectFeedback().filter((row) => row.testFeedback.rounds.some(related));
  return (
    (release ? show('Commit', commit) : '') +
    '<p>仓库地址　' +
    (release && !realLink ? esc(address || '未记录') : repoLink(address || SAMPLE_REPO)) +
    '</p><p>GitLab 提交链接　' +
    (link
      ? gitlabLink(link, { commit: true, mock: !realLink || address === SAMPLE_REPO })
      : '未记录') +
    '</p>' +
    show('分支', value('branch') ?? (active ? d.branch : '未记录')) +
    show('开发提交', [value('owner'), value('at')].filter(Boolean).join(' · ')) +
    show('整改说明', value('fixSummary')) +
    show('AI 检视', runs.map((run) => run.id + ' · ' + run.result).join('，')) +
    show('检视准出', approval ? [approval.reviewer, approval.at].filter(Boolean).join(' · ') : '') +
    (release
      ? '<div class="detail-section"><h4>关联测试缺陷与整改记录</h4>' +
        (defects.length
          ? defects
              .map(
                (row) =>
                  '<section class="v5-evidence">' +
                  show('缺陷', [row.id, row.name].filter(Boolean).join(' · ')) +
                  show('测试环节', kinds[row.testFeedback.kind]) +
                  feedbackRounds(row.testFeedback.rounds.filter(related)) +
                  '</section>',
              )
              .join('')
          : '<p>暂无关联测试缺陷</p>') +
        '</div>'
      : defects.map(defectRow).join(''))
  );
}

export function returnControl(kind) {
  kind = Object.hasOwn(kinds, kind) ? kind : '';
  const gate = getReleaseGate();
  const available = kind ? canReturnTest(kind) : Object.keys(kinds).some(canReturnTest);
  const context = { kind, commit: gate.commit, project: state.projectId };
  if (!available)
    return '<button class="btn" disabled title="当前角色或测试环节不可退回">退回整改</button>';
  return button('open-return', '退回整改', context);
}

export function testingRegressionActions(row) {
  if (!row.testFeedback || row.status !== '待回归验证') return '';
  const gate = getReleaseGate();
  const { kind, verifyCommit } = row.testFeedback;
  if (!canExecuteTest(kind) || verifyCommit !== gate.commit) return '';
  const context = { kind, commit: gate.commit, project: state.projectId, id: row.id };
  return (
    button('close-verified', '回归通过并关闭', context) +
    button('open-return', '回归未通过', context)
  );
}

export function bindRepairCommit(d, record) {
  const fixes = repairsDue();
  for (const row of fixes) {
    row.status = '待检视';
    row.updated = record.at;
    row.testFeedback.rounds.at(-1).repairs.push({
      commit: record.commit,
      summary: record.fixSummary,
      owner: record.owner,
      at: record.at,
    });
  }
  record.defectIds = fixes.map((row) => row.id);
  d.commits.push(record);
}
export function markFeedbackReviewed(commit, at) {
  for (const row of projectFeedback()) {
    const round = row.testFeedback.rounds.at(-1);
    if (row.status === '待检视' && round.repairs.at(-1)?.commit === commit) {
      row.status = '待回归验证';
      round.review = { commit, at, actor: state.user.name };
    }
    // Any other outstanding regressions are now run on the latest handed-off build.
    if (row.status === '待回归验证'){ row.testFeedback.verifyCommit = commit;row.testFeedback.verifyVersion=project().version}
  }
}
export function archiveReviewProcess(d) {
  const review = d.reviewV5;
  if (!review?.process && !d.approval) return;
  (d.reviewArchives ??= []).push({
    commit: d.commit,
    approval: d.approval,
    process: review?.process,
    tasks: review?.tasks || [],
    meetings: review?.meetings || [],
    verdicts: review?.verdicts || [],
    feedback: review?.feedback || [],
  });
  d.reviewV5 = createReviewModel();
}

function returnDraftOptions(kind) {
  return testReturnTargets(kind).map((node) =>
    '<option value="' + esc(node.key) + '"' + (node.key === 'coding' ? ' selected' : '') +
    '>' + esc(node.label) + '</option>',
  ).join('');
}

function showReturnImpact(modal, kind) {
  const select = modal.querySelector('[data-return-target]');
  const target = testReturnTargets(kind).find((node) => node.key === select?.value);
  if (!target) return;
  modal.querySelector('[data-return-impact]').textContent = '退回至' + target.label + '。登记缺陷，当前报告及待审结论失效。' +
    (freezesMaterials(target)
      ? '当前文档和代码将冻结到项目资料，并开启下一版本。'
      : target.report ? '沿用当前资料版本和 Commit，重新执行相关测试。'
        : '沿用当前资料版本，整改后提交新的 GitLab Commit。');
}

function returnForCorrection(d, defect, round, target, gate) {
  const freeze = freezesMaterials(target);
  if (freeze) freezeAndRestart(target, gate, d, round.at, round.actor);
  invalidateDownstreamTests(target, gate.commit);
  if (!target.report) {
    archiveReviewProcess(d);
    const current = d.commits.find((c) => c.commit === d.commit);
    if (current) {
      current.repo ??= d.repo;
      current.branch ??= d.branch;
    }
    d.handoff = false;
    d.approval = null;
    d.formalRequest = null;
    d.prep = { owner: d.developer, smoke: null, self: null };
    d.v47NeedsNewCommit = true;
    if (!freeze) project().flowStatus = '开发阶段';
  } else {
    project().flowStatus = target.report === 'system' ? '整机测试' : '测试阶段';
    project().progress = target.report === 'system' ? 70 : 60;
    state.testingSection = target.report;
  }
  defect.testFeedback.rounds.push(round);
  defect.testFeedback.verifyCommit = target.report ? gate.commit : '';
  defect.status = target.report ? '待回归验证' : '待整改';
  defect.updated = round.at;
  const flow = getFlow();
  flow.testReturnRevision = (flow.testReturnRevision || 0) + 1;
  d.log.unshift({
    at: round.at,
    commit: round.foundCommit,
    text: kinds[defect.testFeedback.kind] + '退回至' + target.label + ' · ' + defect.id,
  });
}

function openReturnDestination(target) {
  if (target.stage === 'planning') {
    state.projectSection = 'basic';
    setView('project-basic');
    return;
  }
  if (['requirements', 'design'].includes(target.stage)) {
    state.lifecycleStage = target.stage;
    state.projectSection = 'lifecycle';
    if (target.stage === 'design') {
      App.designInit();
      state.designTestPlanOpen = target.key === 'testPlan';
      if (target.docType) state.designCategory = target.docType;
    }
    setView('project-lifecycle');
    return;
  }
  App.render();
}

export function initTestFeedback() {
  document.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('[data-return-kind], [data-return-target]')) return;
    const modal = input.closest('#modalRoot.show');
    if (!modal) return;
    const kind = modal.querySelector('[data-return-kind]')?.value ||
      modal.querySelector('[data-feedback=submit]')?.dataset.kind;
    if (input.matches('[data-return-kind]'))
      modal.querySelector('[data-return-target]').innerHTML = returnDraftOptions(kind);
    showReturnImpact(modal, kind);
  });
  document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-feedback]');
    if (!el) return;
    const { feedback: action, id, commit, project: pid } = el.dataset;
    if (action === 'preview-gitlab') {
      event.preventDefault();
      openModal(
        'gitlab-preview',
        el.hasAttribute('data-commit-link') ? 'GitLab 提交示例' : 'GitLab 仓库示例',
        line('地址', el.href) + line('分支', el.dataset.gitlabBranch || SAMPLE_BRANCH),
        '<button class="btn" data-action="close-modal">关闭</button>',
      );
      return;
    }
    const kind =
      el.dataset.kind ||
      (action === 'submit'
        ? document.querySelector('#modalRoot.show [data-return-kind]')?.value
        : '');
    const row = id ? projectFeedback().find((item) => item.id === id) : null;
    if (action === 'view-defect') {
      if (row) openFeedbackDetail(row);
      return;
    }
    const d = getDevReview();
    if (action === 'view-version') return openVersion(d, commit);
    const gate = getReleaseGate();
    if (action === 'submit' && !kind) {
      showToast('请选择发现问题的测试环节', 'warn');
      return;
    }
    const returning = !id && (action === 'open-return' || action === 'submit');
    const allowed = kind
      ? Object.hasOwn(kinds, kind) && (returning ? canReturnTest(kind) : canExecuteTest(kind))
      : action === 'open-return' && Object.keys(kinds).some(canReturnTest);
    if (
      !allowed ||
      pid !== state.projectId ||
      !commit ||
      gate.commit !== commit ||
      gate.testPass ||
      (id &&
        (!row ||
          row.status !== '待回归验证' ||
          row.testFeedback.kind !== kind ||
          row.testFeedback.verifyCommit !== commit))
    ) {
      showToast('测试版本或缺陷状态已变化，请查看当前记录。', 'warn');
      return;
    }
    const attrs = { project: pid, kind, commit, revision: getFlow().testReturnRevision || 0, ...(id ? { id } : {}) };
    if (action === 'open-return') {
      const body =
        '<div data-owner-project="' +
        esc(pid) +
        '">' +
        line('提测 Commit', commit) +
        (kind
          ? line('测试环节', kinds[kind])
          : '<label class="field">测试环节 *<select data-return-kind required><option value="">请选择</option>' +
            Object.entries(kinds)
              .filter(([key]) => canReturnTest(key))
              .map(([key, label]) => '<option value="' + key + '">' + label + '</option>')
              .join('') +
            '</select></label>') +
        '<label class="field">退回阶段 *<select data-return-target required aria-describedby="returnImpact">' +
        returnDraftOptions(kind) +
        '</select></label><p id="returnImpact" class="mini-note" data-return-impact></p>' +
        Object.entries(fields)
          .map(
            ([key, label]) =>
              '<label class="field">' +
              label +
              ' *<textarea required rows="3" data-return-field="' +
              key +
              '"></textarea></label>',
          )
          .join('') +
        '</div>';
      openModal(
        'test-feedback',
        id ? '回归未通过 · 再次退回整改' : '退回整改',
        body,
        '<button class="btn" data-action="close-modal">取消</button>' +
          button('submit', '提交并退回', attrs),
      );
      showReturnImpact(document.querySelector('#modalRoot.show'), kind);
      return;
    }
    const at = timestamp(),
      actor = state.user.name;
    if (action === 'close-verified' && row) {
      row.testFeedback.rounds.at(-1).verification = { result: '通过', commit, at, actor };
      row.status = '已关闭';
      row.updated = at;
      row.actual = at;
      row.conclusion = '回归通过 · ' + commit;
      syncSystemTestingTask();
      syncReleaseTask();
      App.render();
      showToast('回归验证通过，缺陷已关闭');
      return;
    }
    if (action !== 'submit') return;
    const selected = document.querySelector('#modalRoot.show [data-return-target]')?.value;
    const target = testReturnTargets(kind).find((node) => node.key === selected);
    if (!target || Number(el.dataset.revision) !== (getFlow().testReturnRevision || 0)) {
      showToast('流程已变化，请重新选择退回阶段', 'warn');
      return;
    }
    const round = { foundVersion:gate.version,foundCommit: commit, at, actor, repairs: [], returnTarget: target.label };
    for (const [key, label] of Object.entries(fields)) {
      const input = document.querySelector('#modalRoot.show [data-return-field="' + key + '"]');
      if (!input?.value.trim()) {
        input?.focus();
        showToast('请填写' + label, 'warn');
        return;
      }
      round[key] = input.value.trim();
    }
    ensureBugRecords();
    const defect = row || {
      ...bugBlank(),
      id: documentId('DFT'),
      name: round.phenomenon.slice(0, 60),
      summary: round.phenomenon,
      description: round.requirement,
      creator: actor,
      created: at,
      version: commit,
      reviewer: '检视工程师',
      resolver: d.developer,
      testFeedback: { kind, rounds: [] },
    };
    if (row) row.testFeedback.rounds.at(-1).verification = { result: '未通过', commit, at, actor };
    else state.bugRecords.unshift(defect);
    returnForCorrection(d, defect, round, target, gate);
    closeModal();
    closeDrawer();
    openReturnDestination(target);
    showToast('已退回整改 · ' + target.label + ' · ' + defect.id);
  });
}
