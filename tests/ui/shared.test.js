import { readFileSync, readdirSync } from 'node:fs';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { card, dataTable, row } from '../../src/components/ui.js';

const root = new URL('../../src/', import.meta.url);
const source = (path) => readFileSync(new URL(path, root), 'utf8');
const styles = readdirSync(new URL('styles/', root)).filter((name) => name.endsWith('.css'));

const sheets = styles.map((file) => postcss.parse(source('styles/' + file), { from: file }));

describe('shared interface', () => {
  it('escapes table labels and attributes while preserving supplied cells and action hooks', () => {
    const table = dataTable(['A & B'], [row(['<b>名称</b>'], { 'data-key': 'a"b' })], {
      list: 'team',
      labelCells: true,
    });
    const html = card('成员', table, { actions: '<button data-action="edit">编辑</button>' });
    expect(html).toContain('class="ui-title">成员');
    expect(html).toContain('data-action="edit"');
    expect(html).toContain('ui-table" data-list="team"');
    expect(html).toContain('<th scope="col">A &amp; B</th>');
    expect(html).toContain('data-key="a&quot;b"');
    expect(html).toContain('data-label="A &amp; B"><b>名称</b>');
  });

  it('preserves table structure for empty and editable views', () => {
    expect(dataTable(['A', 'B'], [], { empty: '暂无' })).toContain('<td colspan="2">暂无</td>');
    const editor = '<tr><td><input></td></tr>';
    expect(dataTable(['A'], editor, { bodyId: 'rows' })).toContain('<tbody id="rows">' + editor);
  });

  it('defines the approved type tiers once and keeps module styles on the shared scale', () => {
    const main = source('main.js');
    const tiers = [];
    for (const file of styles) {
      expect(main.split('./styles/' + file), file).toHaveLength(2);
    }
    for (const sheet of sheets) {
      sheet.walkDecls((decl) => {
        const { prop, value } = decl;
        if (prop.startsWith('--type-')) {
          expect(decl.source.input.file).toMatch(/tokens\.css$/);
          tiers.push([prop.slice(7), value]);
        }
        if (!['font-size', 'font', '--control-text'].includes(prop)) return;
        expect(decl.important, decl.toString()).toBeFalsy();
        expect(value, decl.toString()).toMatch(
          /^(inherit|var\(--(?:type-(?:title|body|compact|note|badge|micro|annotation|display|metric)|control-text)\))$/,
        );
      });
    }
    expect(tiers.sort()).toEqual(
      Object.entries({
        annotation: '10px',
        badge: 'var(--type-compact)',
        body: '14px',
        compact: '12px',
        display: '32px',
        metric: '24px',
        micro: '9px',
        note: 'var(--type-compact)',
        title: '16px',
      }),
    );
  });

  it('assigns a selector property to one place within each media or layer context', () => {
    const owners = new Map();
    const duplicates = [];
    for (const sheet of sheets) {
      sheet.walkRules((rule) => {
        const context = [];
        for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
          context.unshift(parent.selector || '@' + parent.name + ' ' + parent.params);
        }
        for (const decl of rule.nodes) {
          if (decl.type !== 'decl') continue;
          for (const selector of rule.selectors) {
            const key = JSON.stringify([...context, selector, decl.prop]);
            const at = decl.source.input.file + ':' + decl.source.start.line;
            if (owners.has(key)) duplicates.push([key, owners.get(key), at]);
            owners.set(key, at);
          }
        }
      });
    }
    expect(duplicates).toEqual([]);
  });

  it('keeps stylesheet injection and inline font overrides out of view code', () => {
    for (const file of readdirSync(root, { recursive: true })) {
      if (!file.endsWith('.js')) continue;
      expect(source(file), file).not.toMatch(
        /createElement\(['"]style['"]\)|<style\b|font-size\s*[:=]|\.style\.fontSize\s*=/i,
      );
    }
  });
});
