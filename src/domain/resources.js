// 百分比按人计，预测按周汇总工时，空闲工时不可为负数。
export const weeklyHours = 40;
export const sum = (values) => values.reduce((a, b) => a + b, 0);
export const loadOf = (person) => sum(Object.values(person.allocation));
export const freeHours = (hours) => Math.max(0, weeklyHours - hours);
export function resourceSummary(members) {
  const departments = new Map(),
    projects = new Map();
  for (const person of members) {
    const { department, allocation } = person;
    if (!departments.has(department)) departments.set(department, []);
    departments.get(department).push(person);
    for (const [project, share] of Object.entries(allocation)) {
      if (!projects.has(project))
        projects.set(project, { project, total: 0, people: [], busy: [] });
      const item = projects.get(project);
      item.total += share;
      item.people.push(person.name);
      if (loadOf(person) > 100) item.busy.push(person.name);
    }
  }
  const average = (prop) => (members.length ? sum(members.map(prop)) / members.length : 0);
  const weeks = [0, 1, 2, 3].map((i) => ({
    demand: sum(members.map((p) => p.hours[i])),
    capacity: weeklyHours * members.length,
    completion: Math.round(average((p) => p.completion[i])),
  }));
  return {
    departments: [...departments].map(([name, people]) => ({
      name,
      count: people.length,
      load: Math.round(sum(people.map(loadOf)) / people.length),
    })),
    projects: [...projects.values()],
    weeks,
    cycle: average((p) => p.cycle).toFixed(1),
    defects: average((p) => p.defects).toFixed(1),
    overloaded: members.filter((p) => loadOf(p) > 100).length,
  };
}
