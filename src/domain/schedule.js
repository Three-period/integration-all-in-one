export function workdays(from, to) {
  const date = new Date(from),
    end = new Date(to);
  date.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  let days = 0;
  while (date < end) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() % 6) days++;
  }
  return days;
}
export function timing(t, now = new Date()) {
  if (t.invalid) return '已失效';
  if (t.done) return '已完成';
  if (!t.active)
    return new Date(t.start) <= now
      ? '等待前置'
      : workdays(now, t.start) === 1
        ? '即将开始'
        : '待开始';
  if (t.reschedule) return '待重新排期';
  if (new Date(t.end) < now) return '逾期 ' + Math.max(1, workdays(t.end, now)) + ' 个工作日';
  return workdays(now, t.end) <= 1 ? '即将逾期' : '正常';
}
export function validate(rows, eligible, locate = () => {}) {
  const seen = new Set(),
    visiting = new Set(),
    map = new Map(rows.map((t) => [t.key, t]));
  function visit(key) {
    if (seen.has(key)) return true;
    if (!map.has(key) || map.get(key).invalid || visiting.has(key)) return false;
    visiting.add(key);
    if (!(map.get(key).deps || []).every(visit)) return false;
    visiting.delete(key);
    seen.add(key);
    return true;
  }
  if (map.size !== rows.length) {
    locate(rows.find((t, i) => rows.findIndex((x) => x.key === t.key) !== i).key);
    return '存在重复任务或主责';
  }
  for (const t of rows) {
    if (t.invalid || t.done) continue;
    const fail = (msg) => {
      locate(t.key);
      return t.title + ' · ' + msg;
    };
    if (!t.owner || !eligible(t)) return fail('节点已裁剪或主责不具备资格');
    if (!t.start || !t.end || !(new Date(t.start) <= new Date(t.end)))
      return fail('请检查起止日期');
    if (!visit(t.key)) return fail('前置缺失或依赖成环');
    if (t.custom && (!t.title?.trim() || !t.note?.trim() || !t.output?.trim()))
      return fail('请补齐主题、说明和交付要求');
  }
  return '';
}
export function advance(rows, facts, at = new Date()) {
  for (const t of rows) {
    if (t.invalid || t.done) continue;
    const result = facts[t.key];
    if (result) {
      t.done = at.toISOString();
      t.result = result;
      t.active = false;
      continue;
    }
    const blockers = t.deps.filter(
      (key) => !facts[key] && !rows.some((x) => x.key === key && x.done),
    );
    t.wait = blockers.map((k) => rows.find((x) => x.key === k)?.title || k).join('、');
    const ready = !!t.owner && !blockers.length && (t.custom || Object.hasOwn(facts, t.key));
    if (ready && !t.active) {
      t.reschedule = new Date(t.end) < at;
      t.activated = at.toISOString();
    }
    t.active = ready;
  }
}
