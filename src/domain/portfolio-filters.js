// 项目集筛选：仅表达查询条件，不修改任何项目状态或计划日期。
import { workdays } from './schedule.js';

export const PROJECT_STATUS_FILTERS = ['全部', '待开始', '未完成', '进行中', '即将逾期', '已逾期'];
const finished = (p) => ['已完成', '已结项', '已取消', '已终止', '已关闭', '已拒绝'].includes(p.status);
const day = (date) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

export function matchesProjectStatus(p, selected, now = new Date()) {
  const today = day(now);
  const incomplete = !finished(p);
  const startsLater = Boolean(p.start && p.start > today);
  const pending = ['待开始', '未开始', '待立项'].includes(p.status) || startsLater;
  const overdue = incomplete && (p.status === '已延期' || p.status === '已逾期' || Boolean(p.end && p.end < today));
  const dueSoon = incomplete && !overdue && p.end && p.end >= today &&
    workdays(new Date(today + 'T00:00:00'), new Date(p.end + 'T00:00:00')) <= 1;
  switch (selected) {
    case '待开始': return incomplete && pending;
    case '未完成': return incomplete;
    case '进行中': return incomplete && !pending;
    case '即将逾期': return Boolean(dueSoon);
    case '已逾期': return overdue;
    default: return true;
  }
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
  return !range || Boolean(p.end && p.end >= range[0] && p.end <= range[1]);
}
