import { describe, expect, it } from 'vitest';
import { ROLE_LABELS, can } from '../../src/domain/permissions.js';

describe('permissions', () => {
  it('defines the system testing roles', () => {
    expect(Object.keys(ROLE_LABELS).filter(r=>!['admin','observer'].includes(r))).toHaveLength(11);
    expect(ROLE_LABELS.qualityManager).toBe('质量主管');
    expect(ROLE_LABELS.systemTester).toBe('整机测试工程师');
    expect(ROLE_LABELS.systemTestManager).toBe('整机测试主管');
    expect(can('systemTester', 'testing.executeSystem')).toBe(true);
    expect(can('systemTester', 'testing.execute')).toBe(false);
    expect(can('project', 'flow.trim')).toBe(true);
    expect(can('developer', 'flow.trim')).toBe(false);
  });

  it('keeps the current role rules', () => {
    for (const role of ['rdDirector', 'rdManager', 'testManager', 'qualityManager']) {
      expect(can(role, 'operations.view')).toBe(true);
      expect(can(role, 'approval.decide')).toBe(true);
    }
    for (const role of Object.keys(ROLE_LABELS)) expect(can(role, 'dev.workspace')).toBe(role!=='admin');
    expect(can('project', 'operations.view')).toBe(false);
    expect(can('reviewer', 'dev.workspace')).toBe(true);
    expect(can('reviewer', 'dev.submit')).toBe(false);
    expect(can('developer', 'dev.submit')).toBe(true);
    expect(can('reviewer', 'review.perform')).toBe(true);
    expect(can('testManager', 'approval.decide')).toBe(true);
    expect(can('developer', 'approval.decide')).toBe(false);
  });

  it('fails loudly on unknown permissions', () => {
    expect(() => can('developer', 'nope')).toThrow('未定义的权限');
  });

  it('only project managers configure approvers', () => {
    expect(can('project', 'project.configure')).toBe(true);
    expect(can('product', 'project.configure')).toBe(false);
    expect(can('rdDirector', 'project.configure')).toBe(false);
  });
});
