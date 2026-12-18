import {
  documentToolsPanel,
  documentToolsToolbar,
  documentUploadControl,
  normalizeMockDocument,
  registerDocumentTools,
} from '../components/document-tools.js';
/** 需求 / 设计抽屉内联文档（V47）。 */
import { getFlow, stageDocs } from '../store/lifecycle.js';
import {assigned,canAuthor} from './scope.js'
import {documentPanel} from './pre-review.js'
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { logFlowNote } from './lifecycle-flow.js';
import { state } from '../store/state.js';
import {
  isDesignLocked,
  isDesignTypeApplicable,
  isPriorDesignApproved,
} from '../pages/project/design.js';

let baseReqDetailTabBody;

/* V47: replace the duplicate document metadata/comment cards inside requirement/design drawers
   with a single heading-enabled rich document and unified anchored comments. */
function inlineDocKind(kind) {
  return kind === 'requirement'
    ? 'requirement:' + String(state.reqSelected || 'current')
    : 'design:' + String(state.designSelected || 'current');
}

function getInlineDoc(key) {
  return (
    stageDocs[key] ||
    (stageDocs[key] = {
      html: '<h1>1. 文档概述</h1><h2>1.1 功能与范围</h2><p>在这里填写文档正文。</p>',
      comments: [],
    })
  );
}

function renderInlineDoc(kind) {
  const key = inlineDocKind(kind);
  const d = getInlineDoc(state.projectId + ':' + key);
  const design = kind === 'design' && App.designCurrentRecord();
  const readonly = !design?(!assigned('requirements','product')||['待评审','已完成'].includes(state.reqRecords?.find(x=>x.id===state.reqSelected)?.status)):
    (!canAuthor(design.docType) || state.designCategory === '全部' ||
      !isDesignTypeApplicable(design.docType) ||
      !isPriorDesignApproved(design.docType) ||
      (state.designDrawerMode !== 'create' && isDesignLocked(design)));
  return (
    '<section class="v47-doc" data-document-tools="inline" data-v47-rich="' +
    esc(key) +
    '"><div class="v47-doc-bar"><b style="margin-right:auto">在线富文本正文</b>' +
    [
      ['P', '正文'],
      ['H1', '一级标题'],
      ['H2', '二级标题'],
      ['H3', '三级标题'],
      ['bold', '加粗'],
      ['italic', '斜体'],
    ]
      .map(function (x) {
        return (
          '<button type="button" ' +
          (readonly ? 'disabled ' : '') +
          'data-v47="inline-format" data-format="' +
          x[0] +
          '">' +
          x[1] +
          '</button>'
        );
      })
      .join('') +
    documentToolsToolbar() +
    '</div><div class="v47-editor" contenteditable="' +
    !readonly +
    '" data-doc-editor data-v47-inline-editor="' +
    esc(key) +
    '">' +
    normalizeMockDocument(d.html) +
    '</div>' +
    documentToolsPanel() +
    '</section>' +
    (readonly ? '' : documentUploadControl())+documentPanel(key,d,readonly)
  );
}

function saveInlineDoc() {
  var el = document.querySelector('[data-v47-inline-editor]');
  if (!el?.isContentEditable) return;
  var key = el.dataset.v47InlineEditor,
    d = getInlineDoc(state.projectId + ':' + key);
  if (key.startsWith('design:') && !canAuthor(App.designCurrentRecord()?.docType)) return;
  if (d) {
    d.html = el.innerHTML;
    getFlow().docs[key] = d.html;
    if (key.startsWith('requirement:')) getFlow().docs.requirement = d.html;
    if (key.startsWith('design:')) getFlow().docs.design = d.html;
    logFlowNote('保存在线文档 ' + key);
  }
}

/** V47 需求/设计抽屉内联文档 */
export function initInlineDocuments() {
  registerDocumentTools('inline', {
    document: (root) => getInlineDoc(state.projectId + ':' + root.dataset.v47Rich),
    freezeComment: true,
  });
  baseReqDetailTabBody = App.reqDetailTabBody;
  App.reqDetailTabBody = function (r) {
    if (state.reqDetailTab === 'detail' || !state.reqDetailTab)
      return '<div class="req-template">' + renderInlineDoc('requirement') + '</div>';
    return baseReqDetailTabBody(r);
  };

  App.designDetailPanel = function () {
    return '<div class="design-tab-panel">' + renderInlineDoc('design') + '</div>';
  };
  document.addEventListener(
    'click',
    function (e) {
      var n = e.target.closest(
        '[data-v47^="inline-"], [data-req-action="save"], [data-req-action="submit"], [data-design-drawer-action="save"], [data-design-drawer-action="submit"]',
      );
      if (!n) return;
      if (!n.dataset.v47) {
        saveInlineDoc();
        return;
      }
      var box = n.closest('[data-v47-rich]'),
        editor = box && box.querySelector('[data-v47-inline-editor]');
      if (!box) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (n.disabled || !editor.isContentEditable) return;
      if (n.dataset.v47 === 'inline-format') {
        var v = n.dataset.format;
        editor.focus();
        document.execCommand(
          v === 'P' ? 'formatBlock' : /^H[1-3]$/.test(v) ? 'formatBlock' : v,
          false,
          v === 'P' ? 'p' : /^H[1-3]$/.test(v) ? v.toLowerCase() : null,
        );
        return;
      }
    },
    true,
  );
}
