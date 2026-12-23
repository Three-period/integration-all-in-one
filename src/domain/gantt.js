// 每月固定四格。1–7、8–14、15–21 各一格，余下日期均分第四格。
function point(value, inclusiveEnd) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > days) return null;
  const week = Math.min(3, Math.floor((day - 1) / 7));
  const part = (day - 1 - week * 7 + Number(inclusiveEnd)) / (week === 3 ? days - 21 : 7);
  const index = year * 12 + month - 1;
  return { index, position: index * 4 + week + part };
}

export function timeline(rows) {
  const stages = new Map();
  let first = Infinity,
    last = -Infinity;
  for (const task of rows) {
    if (task.invalid) continue;
    const start = point(task.start, false),
      end = point(task.end, true);
    if (!stages.has(task.stage)) stages.set(task.stage, []);
    const item = { task };
    stages.get(task.stage).push(item);
    if (!start || !end || start.position >= end.position) continue;
    first = Math.min(first, start.index);
    last = Math.max(last, end.index);
    item.from = start.position;
    item.to = end.position;
  }
  const months = [];
  for (let i = first; i <= last; i++) {
    const year = Math.floor(i / 12),
      month = (i % 12) + 1;
    months.push({ year, month, days: new Date(Date.UTC(year, month, 0)).getUTCDate() });
  }
  const scale = (n) => ((n - 4 * first) * 25) / months.length;
  for (const items of stages.values()) {
    for (const item of items) {
      if (item.from === undefined) continue;
      item.left = scale(item.from);
      item.width = scale(item.to) - item.left;
    }
  }
  return { months, stages };
}
