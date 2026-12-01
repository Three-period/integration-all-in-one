/** Shared Mock upload and selection comments for editable deliverables. */
import { currentUser } from '../core/auth.js';
import { esc } from '../core/dom.js';
import { showToast } from './toast.js';

const adapters = new Map();
const previousMock = '当前为展示文档';
const uploadMock =
  '当前文档已经上传，并且在线解析为在线文档，但当前为演示功能，所以并不真实体现文档内容，仅表达功能可用';

export function normalizeMockDocument(content) {
  if (content === previousMock) return uploadMock;
  if (content === '<p>' + previousMock + '</p>') return '<p>' + uploadMock + '</p>';
  return content;
}

export function documentToolsToolbar() {
  return '<button type="button" data-doc-action="open-comments" aria-expanded="false">评论</button>';
}

export function documentFormattingButtons() {
  return '<button type="button" data-v33-doc-cmd="bold">加粗</button><button type="button" data-v33-doc-cmd="italic">斜体</button><button type="button" data-v33-doc-cmd="insertUnorderedList">列表</button>';
}

export function documentUploadControl(actions = '') {
  return (
    '<div class="document-tools-upload"><button class="btn" type="button" data-doc-action="upload">上传文档</button>' +
    '<input type="file" data-doc-file hidden>' +
    actions +
    '</div>'
  );
}

export function documentToolsPanel() {
  return (
    '<aside class="document-tools-panel" aria-label="文档评论" hidden>' +
    '<header><strong>文档评论</strong><button type="button" data-doc-action="close-comments" aria-label="关闭评论">×</button></header>' +
    '<div data-doc-comments></div><div data-doc-comment-form hidden>' +
    '<blockquote data-doc-quote></blockquote><textarea aria-label="评论内容" placeholder="输入评论"></textarea>' +
    '<button class="btn primary" type="button" data-doc-action="post-comment">发表</button></div></aside>'
  );
}

export function registerDocumentTools(kind, adapter) {
  adapters.set(kind, adapter);
}

function editable(editor) {
  return (
    editor.isContentEditable &&
    !editor.closest('[data-readonly], .v49-locked-stage') &&
    !(document.body.hasAttribute('data-stage-readonly') && editor.closest('#drawer, #modalRoot'))
  );
}

function updateComments(root, editor, adapter) {
  const doc = adapter.document(root);
  const writable = editable(editor);
  root.querySelector('[data-doc-comments]').innerHTML = doc.comments.length
    ? doc.comments
        .map(
          (comment, index) =>
            '<article class="document-comment">' +
            (comment.quote ? '<blockquote>' + esc(comment.quote) + '</blockquote>' : '') +
            '<div>' +
            esc(comment.text) +
            '</div>' +
            (comment.author || comment.owner
              ? '<small>' + esc(comment.author || comment.owner) + '</small>'
              : '') +
            (comment.frozen
              ? '<small>已冻结</small>'
              : writable && adapter.freezeComment
                ? '<button type="button" data-doc-action="freeze-comment" data-comment-index="' +
                  index +
                  '">冻结</button>'
                : '') +
            '</article>',
        )
        .join('')
    : '<p>暂无评论</p>';
  const form = root.querySelector('[data-doc-comment-form]');
  form.hidden = !writable || doc.frozen || !form.querySelector('[data-doc-quote]').textContent;
  const freeze = root.querySelector('[data-doc-action="freeze-thread"]');
  if (freeze) freeze.textContent = doc.frozen ? '解冻评论' : '冻结评论';
}

function showComments(root, editor, adapter, quote) {
  const panel = root.querySelector('.document-tools-panel');
  if (quote) panel.querySelector('[data-doc-quote]').textContent = quote;
  panel.hidden = false;
  root.querySelector('[data-doc-action="open-comments"]')?.setAttribute('aria-expanded', 'true');
  updateComments(root, editor, adapter);
}

export function initDocumentTools() {
  function showSelection(event) {
    if (
      event.type === 'keyup' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.key !== 'Shift'
    )
      return;
    const editor = event.target.closest('[data-doc-editor]');
    if (!editor || !editable(editor)) return;
    const selection = window.getSelection();
    if (
      !selection ||
      selection.isCollapsed ||
      !editor.contains(selection.anchorNode) ||
      !editor.contains(selection.focusNode)
    )
      return;
    const quote = selection.toString().trim();
    if (!quote) return;
    const root = editor.closest('[data-document-tools]');
    const adapter = adapters.get(root.dataset.documentTools);
    showComments(root, editor, adapter, quote);
  }

  document.addEventListener('pointerup', showSelection);
  document.addEventListener('keyup', showSelection);
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-doc-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.docAction;
    const upload = button.closest('.document-tools-upload');
    const root = upload ? upload.previousElementSibling : button.closest('[data-document-tools]');
    const editor = root.querySelector('[data-doc-editor]');
    const adapter = adapters.get(root.dataset.documentTools);
    if (action === 'open-comments') {
      showComments(root, editor, adapter);
      return;
    }
    if (action === 'close-comments') {
      root.querySelector('.document-tools-panel').hidden = true;
      root
        .querySelector('[data-doc-action="open-comments"]')
        ?.setAttribute('aria-expanded', 'false');
      return;
    }
    if (!editable(editor)) return;
    if (action === 'upload') {
      upload.querySelector('[data-doc-file]').click();
      return;
    }

    const doc = adapter.document(root);
    if (action === 'freeze-thread') {
      if (!adapter.freezeThread?.(doc)) return;
    } else if (action === 'freeze-comment') {
      const comment = doc.comments[Number(button.dataset.commentIndex)];
      if (adapter.freezeComment && comment) comment.frozen = true;
    } else if (action === 'post-comment' && !doc.frozen) {
      const form = root.querySelector('[data-doc-comment-form]');
      const input = form.querySelector('textarea');
      const quote = form.querySelector('[data-doc-quote]').textContent;
      const value = input.value.trim();
      if (!quote || !value) {
        showToast('请填写评论内容', 'warn');
        return;
      }
      doc.comments.push({ author: currentUser()?.name, quote, text: value });
      input.value = '';
      showToast('评论已发表');
    }
    updateComments(root, editor, adapter);
  });

  document.addEventListener('change', (event) => {
    const fileInput = event.target.closest('[data-doc-file]');
    if (!fileInput || !fileInput.files.length) return;
    const root = fileInput.closest('.document-tools-upload').previousElementSibling;
    const editor = root.querySelector('[data-doc-editor]');
    fileInput.value = '';
    if (!editable(editor)) return;
    editor.innerHTML = '<p>' + uploadMock + '</p>';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    const form = root.querySelector('[data-doc-comment-form]');
    form.querySelector('[data-doc-quote]').textContent = '';
    form.querySelector('textarea').value = '';
    form.hidden = true;
    showToast('已解析为在线文档');
  });
}
