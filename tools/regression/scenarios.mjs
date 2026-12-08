/**
 * Scripted business flows driven only through the UI (data attributes), so they stay
 * valid while the implementation is refactored. A snapshot is recorded after every step.
 */
import { openPage, snapshot, hashSnapshot, loginAs, tick } from './browser.mjs';

const stage = (name) => ({ sel: `[data-action="lifecycle-stage"][data-stage="${name}"]` });
const login = (username) => ({ login: username });
const nav = (name) => ({ nav: name });

/** 审核人在个人工作台「审批中心」处理第一条待审核记录。 */
const decideFirst = (decision, comment, toast) => [
  nav('dashboard'),
  { sel: `[data-approval-action=decide][data-decision=${decision}]` },
  ...(comment ? [{ fill: { '[data-approval-comment]': comment } }] : []),
  { sel: '[data-approval-action=confirm]', toast },
];

const decideFromDocument = (decision, comment, toast, material) => [
  nav('dashboard'),
  { sel: '.approval-widget [data-approval-action=goto]' },
  { check: '#drawer.show [data-approval-detail-id]' },
  { count: ['#drawerFoot button', 2] },
  { absent: '#drawerBody [contenteditable=true], #drawerBody input, #drawerBody select' },
  ...(material ? [material] : []),
  { sel: '#drawerFoot [data-approval-action=decide][data-decision=' + decision + ']' },
  { check: '#modalRoot.show [data-approval-comment]' },
  ...(comment ? [{ fill: { '[data-approval-comment]': comment } }] : []),
  { sel: '[data-approval-action=confirm]', toast },
  { check: '#drawer.show [data-approval-detail-id]' },
  { count: ['#drawerFoot button', 0] },
  { sel: '[data-action=close-drawer]' },
];

const developerSubmitsForReview = (aiMode, smokeResult = '通过') => [
  login('dev'),
  nav('project-lifecycle'),
  stage('development'),
  { sel: '[data-v35=open][data-kind=smoke]' },
  { select: { '#v35SmokeResult': smokeResult } },
  { fill: { '#v35SmokeText': '冒烟执行记录' } },
  { sel: '[data-v35=submit-smoke]' },
  { sel: '[data-v35=open][data-kind=self]' },
  { fill: { '#v35SelfEditor': '自测全部通过' } },
  { sel: '[data-v35=submit-self]' },
  { sel: '[data-v35=open][data-kind=repo]' },
  { sel: '[data-v35=generate-commit]' },
  { sel: '[data-v35=save-repo]' },
  { sel: '[data-v35=open][data-kind=ai]' },
  { select: { '#v35AiMode': aiMode } },
  { sel: '[data-v35=request-ai]' },
];

const reviewerApproves = [
  login('reviewer'),
  nav('project-lifecycle'),
  stage('development'),
  { sel: '[data-v5=choose-task]' },
  { sel: '[data-v5=manual-open]' },
  { selectAll: { '#drawer select': '无新增问题' } },
  { sel: '[data-v5=manual-save]' },
  { sel: '[data-v5=approve]', toast: '正式检视通过' },
  { check: '[data-testing-section=smoke].active' },
  stage('planning'),
  { check: '.fd-node.is-done[data-flow-stage=version-handoff]' },
  { check: '.fd-node.is-current[data-flow-stage=smoke-report]' },
];

const frontKinds = ['smoke', 'single', 'long'];

const testerSubmitsReports = [
  login('qa'),
  nav('project-lifecycle'),
  stage('testing'),
  ...frontKinds.flatMap((kind) => [
    { sel: `[data-testing-section=${kind}]` },
    { sel: '[data-v54-report=new]' },
    { sel: '[data-v54-report=submit]' },
  ]),
  { sel: '[data-approval-action=submit][data-stage=testing]', toast: '已提交测试审核' },
];

const frontReviewPasses = [
  login('testlead'),
  ...decideFromDocument('approve', '', '测试审核已通过', {
    check: '#drawerBody [data-approval-report][open]',
  }),
];

const systemTestingEntry = [
  login('systemqa'),
  nav('project-lifecycle'),
  stage('testing'),
  { sel: '[data-testing-section=system]' },
];

const systemReport = [
  { sel: '[data-v54-report=new]' },
  { select: { '[data-v54-field=result]': '通过' } },
  { sel: '[data-v54-report=submit]' },
  { sel: '[data-approval-action=submit][data-stage=systemTesting]', toast: '已提交整机测试审核' },
];

const systemReviewPasses = [
  ...systemTestingEntry,
  { check: '[data-stage=release].is-pending' },
  ...systemReport,
  login('systemlead'),
  ...decideFromDocument('approve', '', '整机测试审核已通过', {
    count: ['#drawerBody [data-approval-report]', 1],
  }),
];

const ecnAndArchive = [
  {
    fill: {
      '[data-release-field=title]': '温控固件发布',
      '[data-release-field=reason]': '发布已通过测试版本',
      '[data-release-field=changeContent]': '交付新版本',
      '[data-release-field=impactScope]': '温控固件',
      '[data-release-field=plannedDate]': '2026-11-30',
    },
  },
  { sel: '[data-closing-page-action=submit-form]', toast: '归档完成，版本已正式发布' },
  { check: '[data-stage=release].is-done' },
  { sel: '[data-closing-page-action=open-record]' },
  { check: '.release-materials [data-commit-link]' },
  { sel: '[data-closing-page-action=open-code-detail]' },
  { check: '#drawerBody [data-commit-link]' },
  { sel: '#drawerFoot [data-closing-page-action=open-record]' },
  { sel: '[data-closing-page-action=open-ecn-detail]' },
  { check: '#drawer [data-release-field=title][readonly]' },
  { sel: '[data-closing-page-action=open-record]' },
  { sel: '[data-closing-page-action=open-documents]' },
  { check: '#drawerBody .archived-project-docs .archive-doc-item' },
  { check: '#drawerBody [data-commit-link]' },
  { sel: '#drawerFoot [data-closing-page-action=open-record]' },
  { check: '[data-stage=release].active' },
  { sel: '#drawerFoot [data-closing-page-action=close-drawer]' },
  nav('project-overview'),
  { sel: '[data-action=overview-tab][data-tab=docs]' },
  { sel: '[data-material-view=packages]' },
  { check: '.req-table [data-project-material-action=package]' },
  { sel: '[data-material-view=types]' },
  { sel: '[data-material-type=code]' },
  { check: '.doc-main [data-commit-link]' },
  nav('project-lifecycle'),
];

const closeProject = [
  stage('closing'),
  { sel: '[data-release-page-action=create]' },
  {
    fill: {
      '[data-release-input=actual]': '2026-11-30',
      '.v33-doc-content': '正式发布版本及测试报告',
    },
  },
  { sel: '[data-release-drawer-action=submit]', toast: '项目结项已完成' },
  { check: '[data-stage=closing].is-current' },
  { check: '[data-release-page-action=open-detail]' },
  { check: '[data-release-page-action=create]:disabled' },
  { check: '#closure-create-reason' },
  { sel: '[data-release-section=review]' },
  { sel: '[data-release-page-action=create]' },
  { fill: { '[data-v491-doc=retro] [data-doc-editor]': '复盘结论：发布流程已完成' } },
  { sel: '[data-release-drawer-action=review-save]', toast: '项目复盘草稿已保存' },
  { sel: '[data-release-page-action=create]:enabled' },
  { sel: '[data-release-drawer-action=review-submit]', toast: '项目复盘已完成' },
  { check: '[data-stage=closing].is-done' },
];

const releaseAndClose = [
  login('pjm'),
  nav('project-lifecycle'),
  stage('release'),
  { sel: '[data-closing-section=ecn]' },
  ...ecnAndArchive,
  ...closeProject,
];

export const scenarios = [
  {
    name: '项目资料预设阶段、展开演示代码及打开版本资料包',
    steps: [
      login('pjm'),
      nav('project-overview'),
      { sel: '[data-action=overview-tab][data-tab=docs]' },
      { count: ['.doc-tree details > summary', 6] },
      { sel: '[data-material-type=软件规格书]' },
      { count: ['.doc-main .doc-list > details', 2] },
      { sel: '[data-material-type=code]' },
      { sel: '.doc-main details summary' },
      { check: '.doc-main details[open] [data-commit-link]' },
      { sel: '[data-material-view=packages]' },
      { count: ['[data-project-material-action=package]', 2] },
      { sel: '[data-project-material-action=package]' },
      { check: '#drawerBody .doc-list details[open]' },
      { check: '#drawerBody [data-commit-link]' },
      { sel: '[data-project-material-action=close]' },
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-overview'),
      { sel: '[data-action=overview-tab][data-tab=docs]' },
      { count: ['.doc-tree details > summary', 6] },
      { absent: '.doc-main .archive-doc-item' },
    ],
  },

  {
    name: '测试总体方案由测试工程师编辑，开发冒烟仅引用已保存章节',
    steps: [
      login('dev'),
      nav('project-lifecycle'),
      stage('development'),
      { sel: '[data-v35=open][data-kind=smoke]' },
      { check: '#drawerBody .v35-empty' },
      { sel: '[data-action=close-drawer]' },
      login('qa'),
      nav('project-lifecycle'),
      stage('design'),
      { sel: '[data-design-page-action=open-test-plan]' },
      {
        fill: {
          '[data-test-plan-section=overview]': '<i>总体测试范围</i>',
          '[data-test-plan-section=smoke]': '<strong>设备启动检查</strong>',
        },
      },
      { sel: '[data-design-page-action=save-test-plan]', toast: '测试总体方案已保存' },
      stage('planning'),
      { check: '.fd-node.is-done[data-flow-stage=test-plan]' },
      login('dev'),
      nav('project-lifecycle'),
      stage('design'),
      { sel: '[data-design-page-action=open-test-plan]' },
      { check: '[data-test-plan-section=smoke][contenteditable=false] strong' },
      { absent: '[data-design-page-action=save-test-plan]' },
      stage('development'),
      { sel: '[data-v35=open][data-kind=smoke]' },
      { check: '#drawerBody .v33-doc-content strong' },
      { absent: '#drawerBody .v33-doc-content i' },
    ],
  },
  {
    name: '测试退回、修复送检、回归失败与同一缺陷关闭',
    steps: [
      ...developerSubmitsForReview('pass'),
      { sel: '[data-v5=dev-submit]' },
      { sel: '[data-action=close-drawer]' },
      ...reviewerApproves,
      ...testerSubmitsReports,
      ...frontKinds.flatMap((kind) => [
        { sel: '[data-testing-section=' + kind + ']' },
        { check: '[data-feedback=open-return][data-kind=' + kind + ']' },
      ]),
      { sel: '[data-testing-section=system]' },
      { absent: '[data-v54-report=new]' },
      ...frontReviewPasses,
      ...systemTestingEntry,
      { check: '[data-feedback=open-return][data-kind=system]' },
      { sel: '[data-testing-section=defects]' },
      { sel: '[data-testing-page-action=create-defect]' },
      { check: '#drawerBody [data-edit-system-defect]' },
      { sel: '[data-testing-drawer-action=cancel]' },
      { sel: '[data-testing-section=system]' },
      ...['首轮', '次轮'].flatMap((round, index) => [
        { sel: index ? '[data-feedback=open-return][data-id]' : '[data-feedback=open-return]' },
        { sel: '[data-feedback=submit]', toast: '请填写问题现象' },
        {
          fill: {
            '[data-return-field=phenomenon]': round + '断线未重连',
            '[data-return-field=requirement]': '恢复重试',
            '[data-return-field=expected]': '自动重连',
          },
        },
        { sel: '[data-feedback=submit]', toast: '已退回整改' },
        { check: '[data-stage=development].is-current' },
        login('reviewer'),
        nav('project-lifecycle'),
        stage('development'),
        { sel: '[data-feedback=view-defect]' },
        { check: '#drawer.show' },
        { sel: '[data-action=close-drawer]' },
        ...developerSubmitsForReview('pass').flatMap((step) =>
          step.sel === '[data-v35=save-repo]'
            ? [
                { sel: step.sel, toast: '请填写本次 Commit 的整改说明' },
                {
                  fill: {
                    '#repairSummary': round + '增加重连',
                    '#v35Repo': 'https://gitlab.example/' + round,
                  },
                },
                step,
              ]
            : [step],
        ),
        { sel: '[data-v5=dev-submit]' },
        { sel: '[data-action=close-drawer]' },
        login('reviewer'),
        nav('project-lifecycle'),
        stage('development'),
        ...reviewerApproves.slice(3),
        ...testerSubmitsReports,
        ...frontReviewPasses,
        ...systemTestingEntry,
        { sel: '[data-testing-section=defects]' },
        { check: '[data-feedback=close-verified]' },
      ]),
      { sel: '[data-feedback=close-verified]', toast: '缺陷已关闭' },
      login('pjm'),
      nav('project-lifecycle'),
      stage('development'),
      { sel: '[data-workspace=view-reviewer]' },
      { check: '[data-v5=approve][disabled]' },
      { sel: '[data-v5=ai-details]' },
      { sel: '[data-action=close-drawer]' },
      { sel: '[data-feedback=view-version]', nth: 2 },
      { check: '#drawer a[data-commit-link][href*="/-/commit/"]' },
      { sel: '[data-action=close-drawer]' },
      { sel: '[data-workspace=view-developer]' },
      { sel: '[data-v35=open][data-kind=repo]' },
      { check: '#drawer [data-feedback=view-version]' },
    ],
  },
  {
    name: '冒烟结果未通过时不能申请 AI 检视',
    steps: [
      ...developerSubmitsForReview('pass', '失败').slice(0, -1),
      { check: '[data-v35=request-ai][disabled]' },
      { sel: '[data-action=close-drawer]' },
    ],
  },
  {
    name: '主流程：开发 → 检视 → 测试审核（先退回）→ ECN → 归档发布 → 结项与复盘',
    steps: [
      login('pm'),
      nav('project-lifecycle'),
      stage('design'),
      { sel: '[data-design-category=软件规格书]' },
      { sel: '[data-design-page-action=create]' },
      { fill: { '#drawerBody [data-v47-inline-editor]': '首轮审核软件规格书正文' } },
      { sel: '[data-design-drawer-action=submit]' },
      login('director'),
      ...decideFromDocument('approve', '', '设计文档审核已通过', {
        contains: ['#drawerBody .v491-editor', '首轮审核软件规格书正文'],
      }),
      ...developerSubmitsForReview('pass'),
      { sel: '[data-v5=dev-submit]' },
      { sel: '[data-action=close-drawer]' },
      ...reviewerApproves,
      ...testerSubmitsReports,
      login('testlead'),
      ...decideFirst('reject', '', '退回时请填写审核意见'),
      { fill: { '[data-approval-comment]': '测试报告缺少异常场景' } },
      { sel: '[data-approval-action=confirm]', toast: '测试审核已退回' },
      login('qa'),
      nav('project-lifecycle'),
      stage('testing'),
      ...frontKinds.flatMap((kind) => [
        { sel: '[data-testing-section=' + kind + ']' },
        { sel: '[data-v54-report=open]' },
        { sel: '[data-v54-report=submit]' },
      ]),
      { sel: '[data-approval-action=submit][data-stage=testing]', toast: '已提交测试审核' },
      ...frontReviewPasses,
      ...systemTestingEntry,
      ...systemReport,
      login('systemlead'),
      ...decideFromDocument('reject', '补充整机验证结论', '整机测试审核已退回', {
        count: ['#drawerBody [data-approval-report]', 1],
      }),
      ...systemTestingEntry,
      { sel: '[data-v54-report=open]' },
      { sel: '[data-v54-report=submit]' },
      { sel: '[data-approval-action=submit][data-stage=systemTesting]' },
      login('systemlead'),
      ...decideFirst('approve', '', '整机测试审核已通过'),
      ...releaseAndClose,
      stage('planning'),
      { check: '.lc-node.kind-end.is-done' },
      { check: '[data-stage=closing].is-done' },
      nav('project-adjustment'),
      { sel: '[data-change-page-action=create]' },
      {
        fill: {
          '[data-change-input=name]': '发布后软件变更',
          '[data-change-input=content]': '修正固件配置',
        },
      },
      { sel: '[data-change-drawer-action=save]', toast: '变更草稿已保存' },
      { select: { '[data-change-inline=status][data-change-id^=CHG-NEW-]': '评审通过' } },
      ...developerSubmitsForReview('pass').slice(0, 12),
      { sel: '[data-v35=save-repo]', toast: '已发布版本被冻结' },
      { selectFirst: '#releaseChange' },
      { fill: { '#nextReleaseVersion': 'V2.7' } },
      { sel: '[data-v35=save-repo]', toast: 'Commit 已提交' },
      stage('release'),
      { sel: '[data-closing-section=versions]' },
      { check: '[data-closing-page-action=open-record]' },
      { sel: '[data-closing-page-action=open-record]' },
      { sel: '[data-closing-page-action=open-code-detail]' },
      { check: '#drawerBody [data-commit-link]' },
      { sel: '#drawerFoot [data-closing-page-action=open-record]' },
      { absent: '[data-closing-page-action=archive-all]' },
      { sel: '[data-action=close-drawer]' },
      stage('development'),
      { sel: '[data-v35=open][data-kind=ai]' },
      { select: { '#v35AiMode': 'pass' } },
      { sel: '[data-v35=request-ai]' },
      { sel: '[data-v5=dev-submit]' },
      { sel: '[data-action=close-drawer]' },
      ...reviewerApproves,
      ...testerSubmitsReports,
      ...frontReviewPasses,
      ...systemReviewPasses,
      login('pjm'),
      nav('project-lifecycle'),
      stage('release'),
      { sel: '[data-closing-section=ecn]' },
      { check: '[data-release-reuse][value*=":design:"]:not(:checked)' },
      { sel: '[data-release-reuse][value*=":design:"]' },
      ...ecnAndArchive.slice(0, 2),
      { sel: '[data-closing-section=versions]' },
      { sel: '[data-closing-page-action=open-record]' },
      { sel: '[data-closing-page-action=open-documents]' },
      { sel: '#drawerFoot [data-closing-page-action=open-record]' },
      { sel: '#drawerFoot [data-closing-page-action=close-drawer]' },
      nav('project-overview'),
      { sel: '[data-action=overview-tab][data-tab=docs]' },
      { sel: '[data-material-view=packages]' },
      { count: ['.req-table [data-project-material-action=package]', 2] },
      { sel: '[data-material-view=types]' },
      { sel: '[data-material-type=软件规格书]' },
      { count: ['.doc-main .doc-list > details', 2] },
    ],
  },
  {
    name: 'AI 发现问题 → 异议与整改 → 复检 → 关闭异议 → 检视通过',
    steps: [
      ...developerSubmitsForReview('issues'),
      { sel: '[data-v35=ai-section][data-section=issues]' },
      { sel: '#drawer input[type=checkbox]', nth: 1 },
      { sel: '[data-v35=batch-dispute]' },
      { fill: { '#v45DisputeText': '该问题为误报' } },
      { sel: '[data-v35=confirm-dispute-batch]' },
      { sel: '[data-v35=open][data-kind=ai]' },
      { sel: '[data-v35=ai-section][data-section=issues]' },
      { sel: '#drawer input[type=checkbox]', nth: 0 },
      { sel: '[data-v35=batch-fix]' },
      { sel: '[data-action=close-drawer]' },
      { sel: '[data-v35=open][data-kind=smoke]' },
      { fill: { '#v35SmokeText': '复检冒烟通过' } },
      { sel: '[data-v35=submit-smoke]' },
      { sel: '[data-v35=open][data-kind=self]' },
      { fill: { '#v35SelfEditor': '复检自测通过' } },
      { sel: '[data-v35=submit-self]' },
      { sel: '[data-v35=open][data-kind=repo]' },
      { sel: '[data-v35=generate-commit]' },
      { sel: '[data-v35=save-repo]' },
      { sel: '[data-v35=open][data-kind=ai]' },
      { sel: '[data-v35=request-ai]' },
      { sel: '[data-v5=dev-submit]' },
      { sel: '[data-action=close-drawer]' },
      login('reviewer'),
      nav('project-lifecycle'),
      stage('development'),
      { sel: '[data-v5=choose-task]' },
      { sel: '#appView input[type=checkbox]', nth: 0 },
      { sel: '[data-v5=batch-noissue]' },
      { fill: { '#v5NoIssueReason': '确认为误报' } },
      { sel: '[data-v5=batch-noissue-save]' },
      { sel: '[data-v5=manual-open]' },
      { selectAll: { '#drawer select': '无新增问题' } },
      { sel: '[data-v5=manual-save]' },
      { sel: '[data-v5=approve]', toast: '正式检视通过' },
    ],
  },
  {
    name: '新项目：立项审核 → 未开始阶段只读 → 需求审核（先退回）→ 设计文档逐份审核 → 设计阶段完成',
    steps: [
      login('qa'),
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-lifecycle'),
      stage('design'),
      { sel: '[data-design-page-action=open-test-plan]' },
      { check: '[data-test-plan-section=smoke][contenteditable=false]' },
      { absent: '[data-design-page-action=save-test-plan]' },
      login('pjm'),
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-lifecycle'),
      stage('requirements'),
      { sel: '[data-req-drawer-action=create]', toast: '仅可查看' },
      stage('planning'),
      { sel: '[data-approval-action=submit][data-stage=planning]', toast: '已提交立项审核' },
      login('director'),
      ...decideFromDocument('approve', '', '立项审核已通过'),
      login('pm'),
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-lifecycle'),
      stage('requirements'),
      { sel: '[data-req-drawer-action=create]' },
      { sel: '[data-req-action=submit]', toast: '已提交需求审核' },
      login('rdlead'),
      ...decideFirst('reject', '请补充验收标准', '需求审核已退回'),
      login('pm'),
      nav('project-lifecycle'),
      stage('requirements'),
      { sel: '[data-req-drawer-action=create]' },
      { sel: '[data-req-action=submit]', toast: '已提交需求审核' },
      login('rdlead'),
      ...decideFromDocument('approve', '', '需求审核已通过', { check: '#drawerBody .v491-editor' }),
      login('qa'),
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-lifecycle'),
      stage('planning'),
      { check: '.fd-node.is-current[data-flow-stage=test-plan]' },
      stage('design'),
      { sel: '[data-design-page-action=open-test-plan]' },
      { check: '[data-test-plan-section=smoke][contenteditable=true]' },
      ...['软件规格书', '概要设计', '详细设计'].flatMap((type) => [
        login('pm'),
        nav('project-lifecycle'),
        stage('design'),
        { sel: `[data-design-category=${type}]` },
        { sel: '[data-design-page-action=create]' },
        { sel: '[data-design-drawer-action=submit]', toast: '已提交设计文档审核' },
        { absent: '[data-design-inline-field=status]' },
        ...(type === '软件规格书'
          ? [
              login('director'),
              ...decideFirst('reject', '补充设计依据', '设计文档审核已退回'),
              login('pm'),
              nav('project-lifecycle'),
              stage('design'),
              { sel: '[data-design-category=软件规格书]' },
              { check: '.design-table .tag.red' },
              { sel: '.design-table button.design-document-link' },
              { sel: '[data-design-drawer-action=submit]', toast: '已提交设计文档审核' },
            ]
          : []),
        login('director'),
        ...decideFirst('approve', '', '设计文档审核已通过'),
      ]),
      login('pm'),
      nav('project-lifecycle'),
      { check: '[data-stage=design].is-done' },
      { check: '[data-stage=development].is-current' },
    ],
  },
  {
    name: '项目经理可恢复裁剪，裁剪后需求和软件规格书仍需提交',
    steps: [
      login('pjm'),
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-lifecycle'),
      stage('planning'),
      { sel: '.fd-svg [data-flow-cut="test:long"]', toast: '裁剪长运测试' },
      { check: '.fd-node.is-cut[aria-label*="长运测试"]' },
      { sel: '.fd-svg [data-flow-cut="test:long"]', toast: '恢复长运测试' },
      { sel: '.fd-svg [data-flow-cut=requirements]', toast: '裁剪需求审核' },
      { check: '.fd-node.is-cut' },
      { sel: '.fd-svg [data-flow-cut=requirements]', toast: '恢复需求审核' },
      { sel: '.fd-svg [data-flow-cut=requirements]' },
      { sel: '.fd-svg [data-flow-cut="design:软件规格书"]' },
      { sel: '[data-approval-action=submit][data-stage=planning]' },
      login('director'),
      ...decideFirst('approve', '', '立项审核已通过'),
      login('pm'),
      nav('portfolio'),
      { sel: '[data-action=open-project][data-project=gateway]' },
      nav('project-lifecycle'),
      stage('planning'),
      { absent: '[data-flow-cut]' },
      stage('requirements'),
      { sel: '[data-req-drawer-action=create]' },
      { sel: '[data-req-action=submit]', toast: '需求审核已自动通过' },
      { check: '[data-stage=design].is-current' },
      stage('design'),
      { sel: '[data-design-category=软件规格书]' },
      { sel: '[data-design-page-action=create]' },
      { sel: '[data-design-drawer-action=submit]', toast: '设计文档审核已自动通过' },
      { sel: '[data-design-category=概要设计]' },
      { check: '[data-design-page-action=create]:enabled' },
    ],
  },
  {
    name: '裁剪非必经节点后仅凭必经交付完成发布和归档',
    steps: [
      ...[
        login('pjm'),
        stage('planning'),
        ...[
          'requirements-delivery',
          'design-delivery:软件规格书',
          'design-delivery:概要设计',
          'design-delivery:详细设计',
          'testPlan',
          'test:single',
          'test:long',
          'testing',
          'test:system',
          'emergency',
          'closing',
        ].map((key) => ({ sel: '.fd-svg [data-flow-cut="' + key + '"]' })),
        { check: '.fd-node.is-cut[aria-label*="整机测试审核"]' },
        { sel: '[data-approval-action=submit][data-stage=planning]' },
        login('director'),
        ...decideFirst('approve', '', '立项审核已通过'),
        ...developerSubmitsForReview('pass'),
        { sel: '[data-v5=dev-submit]' },
        { sel: '[data-action=close-drawer]' },
        ...reviewerApproves,
        login('qa'),
        stage('testing'),
        { sel: '[data-testing-section=smoke]' },
        { sel: '[data-v54-report=new]' },
        { sel: '[data-v54-report=submit]' },
        { check: '[data-stage=release].is-current' },
        login('pjm'),
        stage('release'),
        { absent: '[data-closing-section=emergency-form]' },
        { sel: '[data-closing-section=ecn]' },
        ...ecnAndArchive.slice(0, 2),
        { check: '[data-stage=closing].is-done' },
      ].flatMap((step) =>
        step.login
          ? [
              step,
              nav('portfolio'),
              { sel: '[data-action=open-project][data-project=gateway]' },
              nav('project-lifecycle'),
            ]
          : [step],
      ),
    ],
  },
  {
    name: '紧急临时下发无需审批，补 ECN 后归档发布',
    steps: [
      ...developerSubmitsForReview('pass'),
      { sel: '[data-v5=dev-submit]' },
      { sel: '[data-action=close-drawer]' },
      ...reviewerApproves,
      ...testerSubmitsReports,
      ...frontReviewPasses,
      ...systemReviewPasses,
      login('qa'),
      nav('project-lifecycle'),
      stage('release'),
      { absent: '[data-closing-section=emergency-form]' },
      { sel: '[data-closing-section=ecn]' },
      { absent: '[data-closing-page-action=submit-form]' },
      login('director'),
      nav('project-lifecycle'),
      stage('release'),
      { sel: '[data-closing-section=pcn]' },
      { check: '[data-release-field=title][readonly]' },
      { absent: '[data-closing-page-action=save-form]' },
      { sel: '[data-closing-section=home]' },
      { sel: '[data-closing-section=emergency-form]' },
      {
        fill: {
          '[data-release-field=reason]': '现场临时验证',
          '[data-release-field=scope]': '试点设备',
        },
      },
      { sel: '[data-closing-page-action=dispatch-emergency]', toast: '已临时下发' },
      { absent: '[data-stage=closing].is-current' },
      { sel: '[data-closing-page-action=open-record]' },
      { sel: '[data-closing-page-action=open-ecn]' },
      ...ecnAndArchive,
      stage('closing'),
      { check: '[data-release-page-action=create]:disabled' },
      { check: '#closure-create-reason' },
      { absent: '[data-release-drawer-action=submit]' },
      login('rdlead'),
      nav('project-lifecycle'),
      ...closeProject,
    ],
  },
];

export function runStep(s) {
  const visible = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
  const fire = (e, type) => e.dispatchEvent(new Event(type, { bubbles: true }));
  if (s.absent) return document.querySelector(s.absent) ? 'UNEXPECTED ' + s.absent : 'ok';
  if (s.check) return document.querySelector(s.check) ? 'ok' : 'CHECK FAILED ' + s.check;
  if (s.contains) {
    const [selector, value] = s.contains;
    return document.querySelector(selector)?.textContent.includes(value)
      ? 'ok'
      : 'MISSING TEXT ' + value;
  }
  if (s.count) {
    const [selector, expected] = s.count;
    const actual = document.querySelectorAll(selector).length;
    return actual === expected
      ? 'ok'
      : 'EXPECTED ' + expected + ' · FOUND ' + actual + ' · ' + selector;
  }
  if (s.nav) {
    document.querySelectorAll('[data-nav-group]').forEach((g) => {
      if (!g.closest('.nav-group.is-open')) g.click();
    });
    const e = document.querySelector(`#sidebar [data-nav="${s.nav}"]`);
    if (!e) return 'NOT FOUND nav ' + s.nav;
    e.click();
    return 'ok';
  }
  const setValues = (map, all) => {
    for (const [sel, v] of Object.entries(map)) {
      const list = all ? [...document.querySelectorAll(sel)] : [document.querySelector(sel)];
      if (!list[0]) return 'NOT FOUND ' + sel;
      list.forEach((e) => {
        if (e.isContentEditable) e.innerHTML = v;
        else e.value = v;
        fire(e, 'input');
        fire(e, 'change');
      });
    }
    return 'ok';
  };
  if (s.fill) return setValues(s.fill, false);
  if (s.select) return setValues(s.select, false);
  if (s.selectAll) return setValues(s.selectAll, true);
  if (s.selectFirst) {
    const select = document.querySelector(s.selectFirst);
    const option = select?.options[1];
    if (!option?.value) return 'NO OPTION ' + s.selectFirst;
    return setValues({ [s.selectFirst]: option.value }, false);
  }
  const el = [...document.querySelectorAll(s.sel)].filter(visible)[s.nth || 0];
  if (!el) return 'NOT FOUND ' + s.sel;
  if (el instanceof SVGElement) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  else el.click();
  return 'ok';
}

export async function runScenarios(url) {
  const results = [];
  const errors = [];
  for (const sc of scenarios) {
    const { browser, page, errors: errs, ctx, settle, fresh } = await openPage(url);
    try {
      await fresh();
      const steps = [];
      for (let i = 0; i < sc.steps.length; i++) {
        ctx.label = `${sc.name} #${i + 1}`;
        await tick(page);
        const step = sc.steps[i];
        let status = await page.evaluate(step.login ? loginAs : runStep, step.login || step);
        await settle();
        const snap = await page.evaluate(snapshot);
        // 预期提示：动作后应出现包含该文字的提示。
        if (status === 'ok' && step.toast && !snap.toasts.some((t) => t.includes(step.toast)))
          status = `EXPECTED TOAST「${step.toast}」，实际「${snap.toasts.join(' / ') || '无'}」`;
        steps.push({
          ctx: ctx.label,
          act: JSON.stringify(step),
          status,
          toasts: snap.toasts,
          snap: hashSnapshot(snap),
        });
      }
      results.push({ name: sc.name, steps });
    } finally {
      errors.push(...errs);
      await browser.close();
    }
  }
  return { results, errors };
}
