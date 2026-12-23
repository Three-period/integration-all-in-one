// 使用应用视口，保留原节点、编辑选区和上层确认弹窗。切换仅改变布局。
export function fullscreenButton() {
  return '<button type="button" class="btn document-full" data-wf="full" aria-pressed="false">全屏</button>';
}

function toggle(root, button, on) {
  root.classList.toggle('wf-full', on);
  button.textContent = on ? '退出全屏' : '全屏';
  button.setAttribute('aria-pressed', String(on));
}

export function setDrawerDocument(drawer, enabled) {
  const head = drawer.querySelector('.drawer-head');
  const previous = head.querySelector('.document-full');
  drawer.classList.remove('wf-full');
  previous?.remove();
  if (enabled)
    head.querySelector('.modal-close').insertAdjacentHTML('beforebegin', fullscreenButton());
}

function topSurface() {
  return (
    document.querySelector('#modalRoot.show .modal') ||
    document.querySelector('#drawer.show') ||
    document.querySelector('[data-document-page].wf-full')
  );
}

export function initDocumentView() {
  // 不经过业务动作分发，也不触发保存、提交或切换文档。
  window.addEventListener(
    'click',
    (e) => {
      const button = e.target.closest('button.document-full');
      if (!button) return;
      const root = button.closest('.drawer.show, .modal, [data-document-page]');
      if (!root || button.disabled) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle(root, button, !root.classList.contains('wf-full'));
    },
    true,
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' && e.key !== 'Tab') return;
      const root = topSurface();
      if (!root?.classList.contains('wf-full') || e.isComposing) return;
      const button = root.querySelector('.document-full');
      if (!button) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggle(root, button, false);
        button.focus({ preventScroll: true });
        return;
      }
      const fields = [
        ...root.querySelectorAll(
          'a[href],button,input,select,textarea,[contenteditable=true],[tabindex="0"],summary',
        ),
      ].filter(
        (el) =>
          !el.matches(':disabled') &&
          el.getClientRects().length &&
          (el.tabIndex !== -1 || el.isContentEditable),
      );
      const first = fields[0] || button;
      const last = fields.at(-1) || button;
      if (!root.contains(e.target) || e.target === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    },
    true,
  );
}
