// 项目集筛选：仅表达查询条件，不修改任何项目状态或计划日期。

export const PROJECT_STATUS_FILTERS = ['全部', '待开始', '进行中', '即将逾期', '已完成', '已逾期'];
const day = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

export function projectStatus(p, now = new Date()) {
  const today = new Date(now); today.setHours(0,0,0,0);
  const todayString = day(today);
  const soon = new Date(today); soon.setDate(soon.getDate() + 7);
  if (['已结项','已完成','已发布','已取消','已终止','已关闭','已拒绝'].includes(p.status) || Number(p.progress) >= 100) return '已完成';
  if (p.status === '已延期' || p.status === '已逾期' || (p.end && p.end.slice(0,10) < todayString)) return '已逾期';
  if (p.end && p.end.slice(0,10) <= day(soon)) return '即将逾期';
  return Number(p.progress) > 0 ? '进行中' : '待开始';
}

export function matchesProjectStatus(p, selected, now = new Date()) {
  return !selected || selected === '全部' || projectStatus(p,now) === selected;
}

export function projectPeriodRange(period, now = new Date()) {
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') {
    first.setDate(first.getDate() - (first.getDay() + 6) % 7);
    const last = new Date(first);
    last.setDate(last.getDate() + 6);
    return [day(first), day(last)];
  }
  if (period === 'month') {
    return [day(new Date(now.getFullYear(), now.getMonth(), 1)), day(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
  }
  return null;
}

export function matchesProjectPeriod(p, period, now = new Date()) {
  const range = projectPeriodRange(period, now);
  return !range || Boolean(p.start && p.end && p.start.slice(0,10) <= range[1] && p.end.slice(0,10) >= range[0]);
}
