import { describe, expect, it } from 'vitest';
import { resources, sampleResources } from '../../src/data/resources.js';
import { showcases } from '../../src/data/admin.js';
import { resourceSummary, freeHours, loadOf } from '../../src/domain/resources.js';

describe('resource allocation', () => {
  it('counts each person once and reconciles project allocations with the load chart', () => {
    const summary = resourceSummary(resources);
    expect(summary.departments.reduce((n, d) => n + d.count, 0)).toBe(resources.length);
    expect(summary.projects.reduce((n, p) => n + p.total, 0)).toBe(
      resources.reduce((n, p) => n + loadOf(p), 0),
    );
    expect(summary.overloaded).toBe(new Set(summary.projects.flatMap((p) => p.busy)).size);
    expect(loadOf(resources.find((p) => p.name === '孙宁'))).toBe(86);
  });
  it('keeps forecast and free hours scoped to the selected members', () => {
    const person = resources[0];
    const s = resourceSummary([person]);
    expect(s.weeks.map((w) => w.demand)).toEqual(person.hours);
    expect(s.weeks[0].capacity).toBe(40);
    expect(freeHours(45)).toBe(0);
    expect(freeHours(34)).toBe(6);
    expect(resourceSummary([]).projects).toHaveLength(0);
  });
  it('keeps the administrator sample roster isolated', () => {
    const admin = sampleResources(showcases);
    expect(admin).toHaveLength(showcases.reduce((n, p) => n + p[9], 0));
    expect(new Set(admin.map((m) => m.name)).size).toBe(admin.length);
    expect(admin.every((p) => resources.every((r) => r.name !== p.name))).toBe(true);
    expect(admin.filter((p) => p.post === '项目经理').map((m) => m.name)).toEqual(
      showcases.map((p) => p[2]),
    );
  });
});
