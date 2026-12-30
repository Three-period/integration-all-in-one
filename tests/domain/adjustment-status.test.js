import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectAdjustmentFields } from '../../src/domain/adjustment-status.js';

const source = (path) => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');

describe('project adjustment status is workflow-owned', () => {
  for (const [key, path] of [
    ['changeInput', 'pages/adjustment/changes.js'],
    ['riskInput', 'pages/adjustment/risks.js'],
    ['bugInput', 'pages/adjustment/bugs.js'],
    ['testingDefectInput', 'pages/project/testing.js'],
  ]) {
    it('protects the existing status while collecting ' + key, () => {
      const record = { name: '旧名称', status: '进行中', severity: '一般' };
      const input = (field, value) => ({ dataset: { [key]: field }, value });
      expect(collectAdjustmentFields(record, [
        input('name', '新名称'), input('status', '已关闭'),
        input('filter-status', '已完成'), input('severity', '严重'),
      ], key)).toEqual({ name: '新名称', status: '进行中', severity: '严重' });
      expect(source(path)).toContain("'" + key + "');");
    });
  }
  it('removes direct mutation and obsolete workflow commands without removing status filters', () => {
    for (const [kind,path] of [['change','changes'], ['risk','risks'], ['bug','bugs']]) {
      const code = source('pages/adjustment/' + path + '.js');
      expect(code).not.toContain('data-' + kind + '-inline');
      expect(code).not.toMatch(/(?:record|current|r)\.status\s*=(?!=)/);
      expect(code).toContain("name === 'status' ? " + kind + 'StatusTag(value)');
      expect(code).toContain('data-' + kind + '-filter="status"');
    }
    const testing = source('pages/project/testing.js');
    expect(testing).not.toContain("action === 'submit-defect'");
    expect(testing).not.toContain('data-testing-drawer-action="submit-defect"');
  });
});
