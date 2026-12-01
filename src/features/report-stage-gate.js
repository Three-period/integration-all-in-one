import {
  documentToolsPanel,
  documentToolsToolbar,
  documentUploadControl,
  registerDocumentTools,
} from '../components/document-tools.js';
/** 测试报告 / 复盘的只读阶段门禁与富文档（V49.1）。 */
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { project, state } from '../store/state.js';

/** V49.1 测试报告 / 复盘只读门禁 */
export function initReportStageGate() {
  /* V49.1: scoped read-only stage gate and rich documents for testing reports / retrospective. */

  const css = document.createElement('style');
  css.id = 'v491-styles';
  css.textContent = `
  .v491-doc{border:1px solid #e1e7f0;border-radius:10px;background:#fff;margin:10px 0;overflow:hidden}
  .v491-toolbar{display:flex;flex-wrap:wrap;gap:6px;padding:10px 12px;border-bottom:1px solid #e6eaf0;background:#fafbfe;align-items:center}
  .v491-toolbar button{background:#fff;border:1px solid #d9e0eb;border-radius:5px;padding:6px 9px;font-size:12px;cursor:pointer;color:#344054}
  .v491-editor{min-height:210px;padding:20px;line-height:1.8;outline:0;white-space:normal;overflow-wrap:anywhere}
  .v491-editor:focus{box-shadow:inset 0 0 0 2px #9fc1ef}
  .v491-editor h1{font-size:23px;margin:12px 0}.v491-editor h2{font-size:19px;margin:11px 0}.v491-editor h3{font-size:16px;margin:10px 0}
  .v49-locked-stage input:disabled,.v49-locked-stage select:disabled,.v49-locked-stage textarea:disabled,.v49-locked-stage button:disabled{cursor:not-allowed!important;opacity:.62}
  .v49-locked-stage [contenteditable="false"]{opacity:.65;cursor:default}
  `;
  document.head.appendChild(css);
  function e(s) {
    return esc(String(s == null ? '' : s));
  }
  function strip(h) {
    const d = document.createElement('div');
    d.innerHTML = String(h || '');
    return (d.textContent || '').trim();
  }
  function docFor(kind) {
    if (kind === 'retro') {
      const d = App.closingReviewRecord();
      if (d.v491Rich == null) {
        d.v491Rich =
          '<h1>1. 项目总结</h1><p>' +
          e(d.summary || '请填写项目复盘总结。') +
          '</p><h2>1.1 成果与经验</h2><p>' +
          e(d.achievements || '') +
          '</p><h2>1.2 风险与改进措施</h2><p>' +
          e(d.actions || '') +
          '</p>';
      }
      if (!Array.isArray(d.v491Comments)) d.v491Comments = [];
      return { item: d, htmlKey: 'v491Rich', commentsKey: 'v491Comments' };
    }
    const r = App.getTestReport(kind);
    if (!r.richHtml)
      r.richHtml =
        '<h1>1. 测试概况</h1><p>填写本次' +
        e(App.testingReportInfo(kind)[0]) +
        '的测试范围。</p><h2>1.1 执行结果</h2><p>' +
        e(r.conclusion || '请填写测试结果。') +
        '</p><h3>1.1.1 异常与风险</h3><p>填写发现的问题与风险。</p>';
    if (!Array.isArray(r.richComments)) r.richComments = [];
    return { item: r, htmlKey: 'richHtml', commentsKey: 'richComments' };
  }
  registerDocumentTools('report', {
    document(root) {
      const d = docFor(root.dataset.v491Doc);
      return { comments: d.item[d.commentsKey] };
    },
    freezeComment: true,
  });
  function rich(kind, editable = true) {
    const d = docFor(kind);
    return (
      '<section class="v491-doc" data-document-tools="report" data-v491-doc="' +
      e(kind) +
      '"><div class="v491-toolbar"><span style="font-weight:600;font-size:12px;margin-right:8px">富文本正文</span>' +
      [
        ['p', '正文'],
        ['h1', 'H1 一级'],
        ['h2', 'H2 二级'],
        ['h3', 'H3 三级'],
        ['bold', '加粗'],
        ['italic', '斜体'],
        ['insertUnorderedList', '列表'],
      ]
        .map(
          (x) =>
            '<button type="button" ' +
            (editable ? '' : 'disabled ') +
            'data-v491="format" data-format="' +
            x[0] +
            '">' +
            x[1] +
            '</button>',
        )
        .join('') +
      documentToolsToolbar() +
      '</div><div class="v491-editor" contenteditable="' +
      editable +
      '" aria-label="在线富文本正文" data-doc-editor data-v491-editor>' +
      d.item[d.htmlKey] +
      '</div>' +
      documentToolsPanel() +
      '</section>' +
      documentUploadControl()
    );
  }
  function saveRich(root) {
    if (!root) return;
    const kind = root.dataset.v491Doc,
      d = docFor(kind),
      edit = root.querySelector('[data-v491-editor]');
    if (!edit) return;
    d.item[d.htmlKey] = edit.innerHTML;
    if (kind === 'retro') d.item.summary = strip(edit.innerHTML);
    else d.item.conclusion = strip(edit.innerHTML);
  }
  // Reuse V37 report tabs and storage; only replace the editable report body.
  App.renderTestReportBody = function (section, active) {
    const r = App.getTestReport(section),
      tab = active || state.v37ReportTab || 'detail';
    const tabs =
      '<div class="testing-report-tabs">' +
      [
        ['detail', '详细信息'],
        ['version', '关联版本'],
        ['history', '报告历史'],
      ]
        .map(
          (t) =>
            '<button class="testing-report-tab ' +
            (tab === t[0] ? 'active' : '') +
            '" data-v37-report-tab="' +
            t[0] +
            '" data-v37-section="' +
            section +
            '">' +
            t[1] +
            '</button>',
        )
        .join('') +
      '</div>';
    if (tab === 'detail')
      return (
        tabs +
        '<div class="testing-template"><div class="testing-template-head"><span>' +
        e(App.testingReportInfo(section)[0]) +
        ' · ' +
        e(r.status) +
        '</span><span class="mini-note">在线文档 · Mock</span></div><div style="padding:15px">' +
        rich(section) +
        '</div></div>'
      );
    if (tab === 'version')
      return (
        tabs +
        '<div class="card-pad"><h3 class="section-title">关联版本</h3><p>当前项目：' +
        e(project().name) +
        '</p><p>关联版本：' +
        e(r.version) +
        '</p><p>状态：' +
        e(r.status) +
        '</p></div>'
      );
    return (
      tabs +
      '<div class="card-pad"><h3 class="section-title">报告历史</h3>' +
      (r.history.length
        ? r.history
            .slice()
            .reverse()
            .map(
              (h) =>
                '<div class="doc-row"><div class="grow"><strong>' +
                e(h.name) +
                ' · ' +
                e(h.status) +
                '</strong><small>' +
                e(h.version) +
                ' · ' +
                e(h.owner) +
                ' · ' +
                e(h.at) +
                '</small><div class="mini-note">' +
                e(h.conclusion) +
                '</div></div></div>',
            )
            .join('')
        : '<div class="empty">暂无保存记录</div>') +
      '</div>'
    );
  };
  App.collectTestReport = function () {
    const r = App.getTestReport(state.testingSection);
    const root = document.querySelector('[data-v491-doc="' + state.testingSection + '"]');
    if (root) saveRich(root);
    return r;
  };
  App.renderClosingReview = function (editable, commit) {
    const actions = editable
      ? ['review-save', 'review-submit']
          .map(
            (action) =>
              '<button class="btn' +
              (action === 'review-submit' ? ' primary' : '') +
              '" data-release-page-action="' +
              action +
              '" data-release-commit="' +
              e(commit) +
              '">' +
              (action === 'review-submit' ? '提交复盘' : '保存草稿') +
              '</button>',
          )
          .join('')
      : '';
    return (
      '<section class="release-panel"><div class="release-panel-head"><h3>项目复盘</h3>' +
      '<div class="release-actions">' +
      actions +
      '</div></div><div class="release-review">' +
      '<div class="release-review-editor"><div class="release-review-body" style="padding:14px">' +
      rich('retro', editable) +
      '</div></div></div></section>'
    );
  };
  App.collectClosingReview = function () {
    const editor = document.querySelector('[data-v491-doc="retro"] [data-v491-editor]');
    if (!editor?.isContentEditable) return null;
    return { v491Rich: editor.innerHTML, summary: strip(editor.innerHTML) };
  };

  document.addEventListener(
    'click',
    function (ev) {
      const b = ev.target.closest('[data-v37-report-action],[data-v37-report-tab]');
      if (!b) return;
      if (b.matches('[data-v37-report-action],[data-v37-report-tab]')) {
        const root = document.querySelector('[data-v491-doc="' + state.testingSection + '"]');
        if (root) saveRich(root);
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    function (ev) {
      const btn = ev.target.closest('[data-v491]');
      if (!btn) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const root = btn.closest('[data-v491-doc]');
      if (!root) return;
      const editor = root.querySelector('[data-v491-editor]');
      if (btn.disabled || !editor.isContentEditable) return;
      const format = btn.dataset.format;
      const block = ['p', 'h1', 'h2', 'h3'].includes(format);
      editor.focus();
      document.execCommand(block ? 'formatBlock' : format, false, block ? format : null);
    },
    true,
  );
  // Apply true DOM read-only semantics to future phases, not CSS/pointer blocking alone.
  function secureStage() {
    document.querySelectorAll('.v49-locked-stage').forEach((root) => {
      root.querySelectorAll('input,select,textarea,button').forEach((el) => {
        if (el.matches('[data-doc-action="open-comments"], [data-doc-action="close-comments"]'))
          return;
        if (!el.disabled) {
          el.disabled = true;
          el.setAttribute('aria-disabled', 'true');
        }
      });
      root.querySelectorAll('[contenteditable]').forEach((el) => {
        if (el.getAttribute('contenteditable') !== 'false')
          el.setAttribute('contenteditable', 'false');
        el.setAttribute('aria-readonly', 'true');
      });
      root.querySelectorAll('a,[role="button"]').forEach((el) => {
        if (el.getAttribute('tabindex') !== '-1') el.setAttribute('tabindex', '-1');
        el.setAttribute('aria-disabled', 'true');
      });
    });
  }
  secureStage();
  const target = document.getElementById('appView');
  if (target) {
    const observer = new MutationObserver(secureStage);
    observer.observe(target, { childList: true, subtree: true });
  }
  for (const name of ['beforeinput', 'input', 'change', 'submit', 'paste', 'drop'])
    document.addEventListener(
      name,
      function (ev) {
        const root = ev.target.closest && ev.target.closest('.v49-locked-stage');
        if (!root) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
      },
      true,
    );
}
