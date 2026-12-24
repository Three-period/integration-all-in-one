import { icon } from '../components/icons.js';
/** 登录页：输入账号密码登录；下方列出演示账号，点击即可填入。 */
import { ACCOUNTS, DEMO_PASSWORD } from '../data/accounts.js';
import { ROLE_LABELS } from '../domain/permissions.js';
import { esc } from '../core/dom.js';
import { login } from '../core/auth.js';

/** 显示登录页；登录成功后移除登录页并调用 onLogin(user)。 */
export function renderLogin(onLogin) {
  document.querySelectorAll('.login-page').forEach((el) => el.remove());
  document.body.classList.add('is-login');
  const root = document.createElement('main');
  root.className = 'login-page';
  root.innerHTML = `
    <section class="login-intro" aria-labelledby="loginIntroTitle">
      <div class="login-brand"><span class="brand-mark" aria-hidden="true"></span><div><strong>一体化研发平台</strong><span class="login-brand-en">Integrated R&amp;D Platform</span></div></div>
      <div class="login-intro-content">
        <h2 id="loginIntroTitle">研发全流程在线化<br />AI赋能研发与质量协同</h2>
        <p class="login-intro-sub">统一研发入口，贯通流程、数据、工具与业务资产。</p>
        <div class="login-capabilities">
          <div class="login-capability"><span class="login-capability-icon" aria-hidden="true">${icon('project')}</span><div><strong>研发全生命周期管理</strong><p>贯通立项、需求、设计、开发、测试、发布与结项。</p></div></div>
          <div class="login-capability"><span class="login-capability-icon login-capability-ai" aria-hidden="true">${icon('ai')}</span><div><strong>AI 智能研发与代码检视</strong><p>AI嵌入工作流，构建人机协同闭环。</p></div></div>
          <div class="login-capability"><span class="login-capability-icon login-capability-data" aria-hidden="true">${icon('chart')}</span><div><strong>研发运营与业务资产沉淀</strong><p>统一研发数据，支撑运营分析与经验复用。</p></div></div>
        </div>
      </div>
      <p class="login-intro-foot">统一研发协同 · 全流程质量管理</p>
    </section>
    <div class="login-pane">
    <section class="login-card" aria-labelledby="loginTitle">
      <h1 id="loginTitle">登录工作台</h1>
      <p class="login-sub">请使用企业账号登录研发平台。</p>
      <form class="login-form" novalidate>
        <label class="field"><span>企业账号 / 员工工号</span><input class="input" name="username" placeholder="请输入账号" autocomplete="username" data-login="username" required /></label>
        <label class="field"><span>登录密码</span><input class="input" name="password" type="password" placeholder="请输入密码" autocomplete="current-password" data-login="password" required /></label>
        <p class="login-error" role="alert" data-login="error"></p>
        <button class="btn primary login-submit" type="submit" data-login="submit">登录</button>
      </form>
      <details class="login-demo">
        <summary>演示账号（密码 ${esc(DEMO_PASSWORD)}）</summary>
        <div class="login-demo-list">
          ${ACCOUNTS.map(
            (a) =>
              `<button type="button" class="login-demo-item" data-demo-account="${esc(a.username)}"><b>${esc(ROLE_LABELS[a.role])}</b><span>${esc(a.username)} · ${esc(a.name)}</span></button>`,
          ).join('')}
        </div>
      </details>
    </section></div>`;
  document.body.appendChild(root);

  const form = root.querySelector('form');
  const field = (name) => root.querySelector(`[data-login="${name}"]`);
  root.addEventListener('click', (e) => {
    const item = e.target.closest('[data-demo-account]');
    if (!item) return;
    field('username').value = item.dataset.demoAccount;
    field('password').value = DEMO_PASSWORD;
    field('password').focus();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = login(field('username').value, field('password').value);
    if (!result.ok) {
      field('error').textContent = result.reason;
      return;
    }
    root.remove();
    document.body.classList.remove('is-login');
    onLogin(result.user);
  });
  field('username').focus();
}
