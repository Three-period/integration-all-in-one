// 运营演示数据。各项目分配比例、未来四周计划工时以及最近四周任务完成率。
function member(
  name,
  department,
  post,
  allocation,
  hours,
  completion,
  cycle,
  defects,
  risk = '正常',
  work,
) {
  return { name, department, post, allocation, hours, completion, cycle, defects, risk, work };
}
export const resources = [
  member(
    '赵敏',
    '质量部',
    '测试工程师',
    { 液冷控制算法: 72, 边缘网关适配: 40 },
    [45, 36, 28, 22],
    [82, 89, 87, 94],
    4.8,
    2.5,
    '设备待交付',
    { lead: 1, join: 2, progress: 72, remaining: 24 },
  ),
  member(
    '李明',
    '软件一科',
    '检视工程师',
    { 设备云平台: 74, 液冷控制算法: 34 },
    [43, 38, 26, 24],
    [84, 88, 93, 92],
    4.4,
    3.6,
    '关键任务并行',
  ),
  member(
    '王凯',
    '软件一科',
    '项目经理',
    { 液冷控制算法: 68, 边缘网关适配: 36 },
    [42, 36, 32, 24],
    [82, 87, 91, 95],
    4.1,
    2.7,
    '排期重叠',
    { lead: 2, join: 1, progress: 68, remaining: 18 },
  ),
  member(
    '陈璐',
    '软件二科',
    '测试工程师',
    { 边缘网关适配: 56, 设备云平台: 45 },
    [41, 38, 36, 28],
    [84, 85, 88, 91],
    5.2,
    4.1,
    '回归窗口重叠',
  ),
  member(
    '刘洋',
    '软件一科',
    '研发主管',
    { 液冷控制算法: 51, 设备云平台: 45 },
    [38, 36, 30, 28],
    [88, 89, 93, 94],
    4.2,
    3.2,
  ),
  member(
    '孙宁',
    '软件一科',
    '开发工程师',
    { 液冷控制算法: 62, 边缘网关适配: 24 },
    [34, 28, 22, 16],
    [80, 86, 85, 91],
    4.6,
    3.4,
    '正常',
    { lead: 1, join: 2, progress: 86, remaining: 12 },
  ),
  member(
    '周航',
    '软件二科',
    '开发工程师',
    { 设备云平台: 74 },
    [30, 22, 20, 16],
    [79, 87, 86, 88],
    4.8,
    3.2,
  ),
  member(
    '何盈',
    '产品与设计',
    '产品经理',
    { 边缘网关适配: 68 },
    [27, 24, 24, 16],
    [85, 90, 89, 93],
    4.7,
    2.9,
  ),
];

export const transfers = [
  {
    name: '陈璐',
    target: '液冷控制算法',
    period: '08/15 — 09/12',
    status: '审批中',
    reason: '补充联调阶段测试人力',
  },
  {
    name: '李明',
    target: '设备云平台',
    period: '08/18 — 09/05',
    status: '已通过',
    reason: '支援版本提测前代码检视',
  },
];

// 管理员只使用独立示例，人数、部门与负责人沿用管理员项目集。
const sampleNames = [
  ['郑远', '郑晗', '叶彤', '李航', '林帆', '王莹', '谢默'],
  ['高朗', '夏言', '乔安', '程乐', '胡晓'],
  ['许桐', '白露', '齐云', '陆明'],
  ['郭青', '杜然', '肖雨'],
];
export function sampleResources(samples) {
  const posts = [
    '项目经理',
    '开发工程师',
    '测试工程师',
    '产品经理',
    '检视工程师',
    '开发工程师',
    '研发主管',
    '测试主管',
  ];
  return samples.flatMap(([project, , owner, , , , , , dept, size], i) =>
    [owner, ...sampleNames[i]].slice(0, size).map((name, j) => {
      const source = resources[(i + j) % resources.length];
      const load = j === 0 ? [84, 105, 78, 0][i] : i === 3 ? 0 : 72 + ((j * 9 + i * 5) % 36);
      return member(
        name,
        dept,
        posts[j],
        load ? { [project]: load } : {},
        load ? [Math.round(load * 0.4), ...source.hours.slice(1)] : [0, 0, 0, 0],
        source.completion,
        source.cycle,
        source.defects,
        load > 100 ? '排期重叠' : '正常',
      );
    }),
  );
}
