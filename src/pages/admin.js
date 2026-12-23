import { sampleResources } from '../data/resources.js';
import { assignmentField, renderProjectBanner } from './project/shell.js';
import { renderResources } from './resources.js';
import { App } from '../core/app.js';
import { state } from '../store/state.js';
import { esc, tag } from '../core/dom.js';
import { card as panel, heading as panelHeading, dataTable, row } from '../components/ui.js';
import { commonHead } from '../components/shell.js';
import { openDrawer, closeDrawer } from '../components/overlays.js';
import { setView } from '../core/navigation.js';
import { ACCOUNTS } from '../data/accounts.js';
import { ROLE_LABELS } from '../domain/permissions.js';
import { designDocTypes } from '../domain/stages.js';
import { profile, settings, now, isAdmin, uid } from '../features/scope.js';
import { fields, lists } from '../features/columns.js';
import { btn, options } from './project/plans.js';
import { personalTodo, preference } from './workbench/personal.js';
import {
  adminMenus as menus,
  menuDescriptions as desc,
  checks,
  services,
  showcases,
  stageNames,
} from '../data/admin.js';
const staff = () => ACCOUNTS.map((a) => profile(a.username));
const departments = () => [...new Set(staff().map((a) => a.department))];
const scopeLabels = { default: '按角色授权', member: '仅参与项目', assigned: '参与及指定项目' };
const header = { className: 'mg-head', titleTag: 'h3' };
const heading = (title, action) => panelHeading(title, action, header);
const card = (title, body, actions, cls = '') =>
  panel(title, body, { actions, className: ('mg-card ' + cls).trim(), header });
const wrap = (body, cls = '') =>
  `<section class="page mg-page ${cls}">${commonHead()}${body}</section>`;
const table = (titles, rows) =>
  dataTable(titles, rows, { wrapper: 'mg-scroll', className: 'mg-table', labelCells: true });
const jump = (i, caption = menus[i], style = 'op') => btn('config-tab', caption, i, style);
const search = (label = '姓名、工号或部门') =>
  `<input type="search" class="input mg-search" data-admin-search placeholder="搜索${label}" aria-label="搜索${label}">`;
const empty = '<div class="mg-empty" data-no-results hidden>没有匹配的记录</div>';
const paths = [
  'M3 21v-9h8v9M7 12V4h10v8m-4 9v-9h8v9M2 21h20M10 7h4',
  'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8m2 4a5 5 0 0 1 4 5v1',
  'M4 5h16v15H4zM4 10h16M10 10v10M15 10v10',
  'M7 3h10v6a5 5 0 0 1-10 0zM10 3V1m4 2V1m-2 13v4a4 4 0 0 0 8 0v-3',
];
const metrics = (items) =>
  `<div class="mg-metrics">${items.map(([label, value, note], i) => `<div class="card mg-stat"><div><span>${label}</span><strong>${value}</strong><small>${note}</small></div><i><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[i]}"/></svg></i></div>`).join('')}</div>`;
const badge = (v, yes = '正常', no = '已停用') => tag(v ? yes : no, v ? 'green' : 'gray');
const person = (a) =>
  `<div class="mg-person"><i>${esc(a.name[0])}</i><div>${esc(a.name)}<small>${esc(a.username)}</small></div></div>`;
function directory(mode) {
  const rights = mode === 'access',
    contacts = mode === 'contacts';
  const dept = state.adminDept || '';
  const people = staff().filter((a) => !dept || a.department === dept);
  const sidebar = `<div class="mg-departments">${heading('部门目录')}${['', ...departments()].map((d) => `<button data-wf="department" class="${dept === d ? 'selected' : ''}" data-key="${esc(d)}"><span>${esc(d || '全部部门')}</span><b>${staff().filter((a) => !d || a.department === d).length}</b></button>`).join('')}</div>`;
  const list = table(
    [
      '姓名 / 工号',
      '部门',
      rights ? '平台角色' : '岗位',
      ...(rights ? ['数据范围'] : []),
      '状态',
      ...(contacts ? [] : ['操作']),
    ],
    people.map((a) =>
      row(
        [
          person(a),
          esc(a.department),
          ROLE_LABELS[rights ? a.role : a.post || a.role],
          ...(rights ? [a.role === 'admin' ? '系统配置' : scopeLabels[a.scope || 'default']] : []),
          badge(!a.disabled, '在用'),
          ...(contacts
            ? []
            : [
                a.role === 'admin'
                  ? tag('当前账号', 'blue')
                  : btn('staff-edit', rights ? '调整权限' : '编辑', a.username, 'op'),
              ]),
        ],
        {
          'data-account': a.username,
          'data-find': [a.name, a.username, a.department, ROLE_LABELS[a.role]].join(' '),
        },
      ),
    ),
  );
  const tools = `<div class="mg-tools"><select class="input" id="staff-filter" aria-label="部门">${options(['', ...departments()], dept, (x) => x || '全部部门')}</select>${search()}</div>`;
  return `<section class="card mg-directory">${sidebar}<div class="mg-people">${heading((rights ? '账号授权' : contacts ? '通讯录' : '人员列表') + ' <small>' + people.length + ' 人</small>', tools)}${list}${empty}</div></section>`;
}
function editStaff(k) {
  const a = profile(k),
    rights = state.configTab === 1;
  if (!a.name || k === 'admin' || state.view !== 'settings' || ![0, 1].includes(state.configTab))
    return;
  const jobs = Object.keys(ROLE_LABELS).filter((r) => !['admin', 'observer'].includes(r));
  const body = rights
    ? `<label>数据范围<select id="access-scope" class="input">${options(Object.keys(scopeLabels), a.scope || 'default', (x) => scopeLabels[x])}</select></label><label>额外可读项目编号<input id="access-grants" class="input" value="${esc(a.grants?.join('，'))}" placeholder="多个编号用逗号分隔"></label><p>仅对“按角色授权”和“参与及指定项目”生效。办理权限仍按项目分工校验。</p><label class="mg-check"><input id="access-disabled" type="checkbox" ${a.disabled ? 'checked' : ''}>停用业务权限</label>`
    : `<label>所属部门<input id="staff-dept" class="input" list="org-options" maxlength="32" value="${esc(a.department)}"><datalist id="org-options">${options(departments())}</datalist></label><label>岗位<select id="staff-post" class="input">${options(jobs, a.post || a.role, (r) => ROLE_LABELS[r])}</select></label><p>岗位用于项目组队时回填，项目角色由项目经理指定。</p>`;
  openDrawer(
    rights ? '调整权限' : '编辑人员',
    `<div class="mg-editor" data-person-editor="${a.username}">${person(a)}${body}</div>`,
    '<button class="btn" data-action="close-drawer">取消</button>' +
      btn('settings-people', '保存配置', '', 'btn primary'),
  );
  document.querySelector('[data-person-editor] .input')?.focus({ preventScroll: true });
}
const auditRows = () =>
  settings().audit.map((r) =>
    typeof r === 'string'
      ? { time: r.slice(0, 19), by: '管理员', title: r.slice(19), detail: '历史配置' }
      : r,
  );
export function recordConfig(title, kind, before) {
  const [people, oldFields, tags, reminders, pause] = JSON.parse(before),
    s = settings();
  const changes = [];
  const diff = (name, old, next) => {
    if (old !== next) changes.push(name + ' · ' + (old || '无') + ' → ' + (next || '无'));
  };
  if (kind === 'settings-people')
    for (const [id, a] of Object.entries(s.people)) {
      const v = { ...ACCOUNTS.find((x) => x.username === id), ...people[id] },
        who = v.name + ' ';
      diff(who + '部门', v.department, a.department || v.department);
      diff(who + '岗位', ROLE_LABELS[v.post || v.role], ROLE_LABELS[a.post || v.role]);
      diff(who + '数据范围', scopeLabels[v.scope || 'default'], scopeLabels[a.scope || 'default']);
      diff(who + '额外授权', v.grants?.join('、') || '', a.grants?.join('、') || '');
      diff(who + '业务权限', v.disabled ? '停用' : '启用', a.disabled ? '停用' : '启用');
    }
  if (kind === 'settings-fields')
    for (const f of fields(state.fieldList)) {
      const old = oldFields[f.id] || {
        label: f.originalLabel,
        description: '',
        enabled: true,
        initial: true,
      };
      diff(lists[state.fieldList] + ' · ' + f.originalLabel + ' 显示名', old.label, f.label);
      diff(f.originalLabel + ' 说明', old.description, f.description);
      for (const [k, label] of [
        ['enabled', '启用'],
        ['initial', '默认显示'],
      ])
        diff(f.label + ' ' + label, old[k] ? '是' : '否', f[k] ? '是' : '否');
    }
  if (kind === 'settings-tags') diff('项目标签', tags.join('、'), s.tags.join('、'));
  if (kind === 'settings-notices') {
    diff('工作日提醒', reminders ? '开启' : '关闭', s.reminders ? '开启' : '关闭');
    diff('站内投递', pause ? '暂停' : '开启', s.pause ? '暂停' : '开启');
  }
  if (changes.length)
    s.audit.unshift({ title, detail: changes.join('；'), by: profile(uid()).name, time: now() });
}
function audit(short = false) {
  const list = auditRows();
  if (!list.length)
    return '<p class="mg-empty">尚无配置变更，保存人员、字段或通知设置后将在这里记录。</p>';
  return (
    table(
      short ? ['时间', '配置项', '操作人'] : ['时间', '配置项', '操作人', '变更内容'],
      list
        .slice(0, short ? 4 : undefined)
        .map((r) =>
          row(
            [
              esc(r.time),
              esc(r.title),
              esc(r.by),
              ...(short ? [] : [`<div class="mg-detail">${esc(r.detail)}</div>`]),
            ],
            { 'data-find': Object.values(r).join(' ') },
          ),
        ),
    ) + empty
  );
}
function dictionary() {
  const s = settings(),
    key = state.fieldList;
  return (
    card(
      '标签管理',
      `<div class="mg-tools"><input class="input" id="tags" aria-label="新增标签" placeholder="输入新增标签（多个用逗号分隔）">${btn('settings-tags', '保存标签')}</div>` + table(['标签名称', '启用'], (s.tagOptions || s.tags.map((label) => ({label, enabled: true}))).map((item) => row([esc(item.label), `<input type="checkbox" aria-label="启用${esc(item.label)}" data-config-tag="${esc(item.label)}" ${item.enabled ? 'checked' : ''}>`]))),
    ) +
    card(
      '列表字段',
      `<div class="mg-tools mg-dictionary"><label>适用列表</label><select class="input" id="field-list" aria-label="适用列表">${options(Object.keys(lists), key, (k) => lists[k])}</select></div>` +
        table(
          ['原始字段', '显示名称', '字段说明', '启用', '默认显示'],
          fields(key).map((f) =>
            row(
              [
                esc(f.originalLabel),
                `<input class="input" value="${esc(f.label)}" aria-label="显示名称">`,
                `<input class="input" aria-label="字段说明" value="${esc(f.description)}" placeholder="选填">`,
                ...['enabled', 'initial'].map(
                  (k) =>
                    `<input type="checkbox" aria-label="${k === 'enabled' ? '启用' : '默认显示'}${esc(f.label)}" ${f[k] ? 'checked' : ''}>`,
                ),
              ],
              { 'data-field-id': f.id },
            ),
          ),
        ),
      '<div class="mg-tools">' + btn('field-add', '增加字段') + btn('settings-fields', '保存字段', '', 'btn primary') + '</div>',
    )
  );
}
function settingsBody() {
  const s = settings();
  switch (state.configTab) {
    case 0:
      return directory('org');
    case 1:
      return (
        directory('access') +
        card(
          '角色权限对照',
          table(
            ['角色', '职责', '数据范围'],
            [
              ['项目经理', '立项、组队、排期、发布、结项', '本人管理项目'],
              ['产品经理', '需求、获指派的软件规格书', '所属及授权项目'],
              ['开发工程师', '设计、编码、整改及复检', '所属项目'],
              ['检视工程师', '异议裁定和准出确认', '所属项目'],
              ['测试工程师 / 测试主管', '编写测试方案、执行测试 / 审核和退回', '所属项目'],
              ['整机测试工程师 / 主管', '整机测试 / 整机审核', '所属项目'],
              ['研发主管 / 研发总监', '专业审核、主管可办理发布', '本部门 / 控制部门'],
              ['质量主管', '质量跟踪', '授权项目'],
              ['系统管理员', '平台配置及审计', '配置记录和独立示例'],
            ].map((x) => row(x)),
          ),
        )
      );
    case 2:
      return dictionary();
    case 3:
      return (
        card(
          '项目流程模板',
          table(
            ['项目类别', '设计交付顺序', '适用范围'],
            ['I', 'II', 'III', 'IV'].map((x) =>
              row([x + ' 类', designDocTypes(x).join(' → '), tag('标准模板', 'blue')]),
            ),
          ),
          tag('只读'),
        ) +
        card(
          '必经节点',
          `<div class="mg-chips">${['需求审核', '软件编码', '版本提测', '测试审核'].map((x) => tag(x, 'blue')).join('')}</div><p class="mg-note">当前按项目类别生成流程。自定义模板编辑暂未开放。</p>`,
        )
      );
    case 4:
      return (
        card(
          '站内消息规则',
          table(
            ['通知类型', '触发条件', '收件人'],
            [
              ['任务指派', '前置工作已通过', '任务主责'],
              ['计划变更', '改期或转派生效', '变更涉及的成员'],
              ['审核通知', '提交审核', '指定审核人'],
              ['临期提醒', '开始或截止前一个工作日', '任务主责'],
              ['等待前置', '计划开始时尚未移交', '上游负责人、主责及项目经理'],
              ['异议裁定', '开发提交异议', '检视工程师'],
            ].map((x) => row(x)),
          ),
          badge(!s.pause, '站内投递中', '已暂停'),
        ) +
        card(
          '投递设置',
          `<div class="mg-options"><label><input type="checkbox" id="reminders" ${s.reminders ? 'checked' : ''}>开启工作日提醒（周一至周五）</label><label><input type="checkbox" id="pause" ${s.pause ? 'checked' : ''}>暂停站内投递，保留待投递消息</label>${btn('settings-notices', '保存并重试积压消息', '', 'btn primary')}</div>`,
        )
      );
    case 5:
      return card('配置变更记录', audit(), search('操作人、日期或配置项'));
    case 6:
      return card(
        '服务连接',
        table(
          ['服务名称', '用途', '关联模块', '传递内容', '连接状态'],
          services.map((r) => row([...r, tag('模拟连接', 'blue')])),
        ),
        tag('未接入外部服务'),
      );
  }
}
export function renderSettings() {
  if (!isAdmin()) return '';
  return wrap(heading(menus[state.configTab]) + settingsBody(), 'mg-settings');
}

function jobs() {
  const done = preference('config-checks', []);
  return checks
    .map(
      ([name, info, i], j) =>
        `<div class="mg-line"><input type="checkbox" data-admin-check="${j}" aria-label="${name}" ${done.includes(j) ? 'checked' : ''}><div><b>${name}</b><small>${info}</small></div>${jump(i, done.includes(j) ? '已核对' : '去核对')}</div>`,
    )
    .join('');
}
function home() {
  const active = staff().filter((a) => !a.disabled).length;
  const cols = Object.keys(lists).flatMap((k) => fields(k));
  const stats = metrics([
    ['在用账号', active, '共 ' + staff().length + ' 个账号'],
    ['组织部门', departments().length, '含研发、质量等部门'],
    ['已启用字段', cols.filter((f) => f.enabled).length, '覆盖 4 张列表'],
    [
      '站内消息',
      settings().pause ? '暂停' : '开启',
      settings().reminders ? '工作日提醒已开启' : '工作日提醒已关闭',
    ],
  ]);
  const shortcuts = `<div class="mg-quick">${[0, 1, 2, 4, 5, 6].map((i) => `<button data-wf="config-tab" data-key="${i}"><span>${menus[i]}</span><small>${['部门与成员', '数据访问范围', '标签和列表字段', '', '站内投递规则', '配置变更记录', '服务连接状态'][i]}</small></button>`).join('')}</div>`;
  const bars = departments()
    .map((d) => [d, staff().filter((p) => p.department === d).length])
    .sort((a, b) => b[1] - a[1]);
  return wrap(
    card('数据摘要', stats, '', 'mg-home-summary') +
      `<div class="mg-grid">${card('管理工作', jobs(), tag('个人检查清单', 'blue'))}${card('常用功能', shortcuts)}${card('部门人员分布', bars.map(([d, n]) => `<div class="mg-bar"><span>${esc(d)}</span><div><i style="width:${(n / staff().length) * 100}%"></i></div><strong>${n} 人</strong></div>`).join(''), jump(0, '查看人员'))}${card('我的待办', personalTodo(), btn('memo', '添加'), 'mg-todo')} </div>` +
      card('最近配置变更', audit(true), jump(5, '查看全部')),
  );
}
// 只读示例与业务项目共用界面组件，数据始终来自独立样本。
function samples(v) {
  const i = state.demoIndex;
  const p = showcases[i];
  const jumpSample = (j) => btn('sample', '查看概况', j, 'op');
  const ribbon = tag('独立示例 · 只读', 'blue');
  const bar = (n) => `<span class="mg-progress"><i style="width:${n}%"></i></span>${n}%`;
  const list = () =>
    table(
      ['项目名称', '产品方向', '负责人', '当前阶段', '进度', '版本', '操作'],
      showcases.map(([name, type, owner, stage, pct, ver], j) =>
        row(
          [
            name,
            type,
            owner,
            tag(stage, pct === 100 ? 'green' : 'blue'),
            bar(pct),
            ver,
            jumpSample(j),
          ],
          { 'data-find': `${name} ${type} ${owner}` },
        ),
      ),
    ) + empty;
  if (v === 'portfolio')
    return wrap(heading('项目集', ribbon) + card('示例项目', list(), search('项目、产品或负责人')));
  if (v.startsWith('ops-')) {
    const count = (k) => showcases.reduce((n, p) => n + p[k], 0);
    const names = {
      'ops-projects': '项目运营',
      'ops-resources': '资源分配',
      'ops-review': 'AI 检视',
    };
    const content =
      v === 'ops-projects'
        ? list()
        : v === 'ops-review'
          ? table(
              ['项目', '版本', '检视批次', '已通过', '待处理'],
              showcases.map((p) => row([p[0], p[5], p[10], p[11], p[10] - p[11]])),
            )
          : renderResources();
    if (v === 'ops-resources')
      return wrap(heading(names[v] + '看板', ribbon) + content, 'ops2-page');
    return wrap(
      heading(names[v] + '看板', ribbon) +
        metrics([
          ['项目总数', showcases.length, '含已结项项目'],
          ['投入人员', count(9), '按项目汇总'],
          ['检视批次', count(10), '全阶段累计'],
          ['已通过批次', count(11), '待处理 ' + (count(10) - count(11)) + ' 批'],
        ]) +
        card(names[v] + '明细', content),
      'ops2-page',
    );
  }
  const stage = stageNames.indexOf(p[3]);
  const top = renderProjectBanner({
    name: p[0] + ' ' + p[5],
    code: 'DEMO-' + String(i + 1).padStart(3, '0'),
    type: p[1],
    department: p[8],
    owner: p[2],
    period: '未设置',
    status: p[4] === 100 ? '已结项' : '进行中',
  });
  const path = `<div class="mg-path">${stageNames.map((s, j) => `<div><i class="${j < stage || p[4] === 100 ? 'done' : j === stage ? 'current' : ''}">${j + 1}</i>${s}<small>${j < stage || p[4] === 100 ? '已完成' : j === stage ? '执行中' : '待开始'}</small></div>`).join('')}</div>`;
  const members = sampleResources(showcases).filter((m) => m.department === p[8]);
  const team = `<div class="wf-basic"><h3 class="wf-group" id="member-heading">项目组成员</h3><div id="team-fields" class="v47-form">${[
    ...new Set(members.map((m) => m.post)),
  ]
    .map((label, index) =>
      assignmentField(
        'sample-' + index,
        label,
        members
          .filter((m) => m.post === label)
          .map((m) => m.name)
          .join('、'),
      ),
    )
    .join('')}</div></div>`;
  const basic = card(
    '项目基础信息',
    `<div class="mg-facts">${[
      ['产品方向', p[1]],
      ['负责部门', p[8]],
      ['项目经理', p[2]],
      ['交付版本', p[5]],
      ['项目目标', p[6]],
      ['当前工作', p[7]],
    ]
      .map(([k, v]) => `<div><small>${k}</small>${v}</div>`)
      .join('')}</div>${v === 'project-basic' ? team : ''}`,
  );
  const flow = card('全生命周期', path);
  const tasks = card(
    '阶段分工',
    table(
      ['阶段', '工作内容', '办理角色', '状态'],
      [
        '立项与资源确认',
        '需求定稿',
        '设计文档评审',
        '软件编码与检视',
        '测试报告与回归',
        '发布及资料归档',
        '结项与复盘',
      ].map((x, j) =>
        row([
          stageNames[j],
          j === stage ? p[7] : x,
          ['项目经理', '产品经理', '研发主管', '开发工程师', '测试工程师', '研发主管', '项目经理'][
            j
          ],
          j < stage || p[4] === 100
            ? tag('已完成', 'green')
            : j === stage
              ? tag('执行中', 'blue')
              : tag('待开始'),
        ]),
      ),
    ),
  );
  const changes = card(
    '项目调整记录',
    table(
      ['调整类别', '内容', '负责人', '状态'],
      [
        row(['人员调整', p[8] + '确认项目成员，共 ' + p[9] + ' 人', p[2], tag('已生效', 'green')]),
        row(['计划调整', p[7] + '纳入交付计划', p[2], tag('已生效', 'green')]),
      ],
    ),
  );
  return wrap(
    top +
      {
        'project-basic': basic,
        'project-overview': basic + flow + tasks,
        'project-lifecycle': flow + tasks,
        'project-adjustment': changes,
      }[v],
  );
}
function manuals() {
  return wrap(
    card(
      '管理手册',
      menus
        .map(
          (m, i) =>
            `<div class="mg-line"><div><b>${m}</b><small>${desc[i]}</small></div>${jump(i, '打开')}</div>`,
        )
        .join(''),
    ),
  );
}

export const adminViews = {
  settings: renderSettings,
  dashboard: home,
  tasks: () => wrap(card('管理工作', jobs(), tag('个人检查清单', 'blue'))),
  docs: manuals,
  contacts: () => wrap(directory('contacts')),
  portfolio: samples,
  'project-basic': samples,
  'project-overview': samples,
  'project-lifecycle': samples,
  'project-adjustment': samples,
  'ops-projects': samples,
  'ops-resources': samples,
  'ops-review': samples,
};
export function adminAction(a, k) {
  if (!isAdmin()) return;
  if (a === 'staff-find') {
    closeDrawer();
    state.configTab = 0;
    state.adminDept = '';
    state.navGroups.settings = true;
    setView('settings');
    const input = document.querySelector('[data-admin-search]');
    input.value = k;
    filterAdmin(k);
    return;
  }
  if (a === 'staff-edit') return editStaff(k);
  if (a === 'department') {
    state.adminDept = k;
    return App.render();
  }
  if (a === 'sample' && showcases[+k]) {
    state.demoIndex = +k;
    state.navGroups.project = true;
    return setView('project-overview');
  }
}
export function adminSearch(query) {
  if (!isAdmin()) return;
  const q = query.toLowerCase(),
    items = [
      ...menus.map((m, i) => [m + desc[i], jump(i)]),
      ...staff().map((a) => [
        a.name + a.username + a.department,
        btn('staff-find', a.name + ' · ' + a.department, a.username, 'op'),
      ]),
    ];
  openDrawer(
    '搜索人员和系统设置',
    `<div class="mg-page">${
      items
        .filter(([label]) => label.toLowerCase().includes(q))
        .map(([, v]) => `<div class="mg-line">${v}</div>`)
        .join('') || '没有匹配的记录'
    }</div>`,
  );
}
export function adminMessages() {
  if (isAdmin())
    openDrawer(
      '系统通知',
      `<div class="mg-page">${card('站内消息', settings().pause ? '当前暂停投递，消息已保留。' : '站内通知已开启。', jump(4, '调整'))}${card('配置记录', audit(true))}</div>`,
    );
}
export function filterAdmin(q) {
  state.adminQuery = q;
  let count = 0;
  for (const el of document.querySelectorAll('[data-find]')) {
    el.hidden = !el.dataset.find.toLowerCase().includes(q.trim().toLowerCase());
    if (!el.hidden) count++;
  }
  const blank = document.querySelector('[data-no-results]');
  if (blank) blank.hidden = !!count;
}
