/** 项目页外壳：项目横幅、项目内导航与阶段 Tab。 */
import { esc, tag } from '../../core/dom.js';
import { project } from '../../store/state.js';

export function renderProjectBanner(p = project()) {
  const period =
    p.start && p.end && p.start.slice(0, 4) === p.end.slice(0, 4)
      ? [p.start, p.end].map((value) => value.slice(5).replace('-', '/')).join(' — ')
      : p.period;
  return `<div class="project-banner"><div><h2>${esc(p.name)}</h2><p>${esc(p.code)} · ${esc(p.type)} · ${esc(p.department)}</p></div><div class="banner-meta"><div>项目负责人<strong>${esc(p.owner)}</strong></div><div>计划周期<strong>${esc(period)}</strong></div><div>项目状态<strong class="health"><i></i>${tag(p.status, p.status === '已延期' ? 'red' : 'green')}</strong></div></div></div>`;
}

export function renderProjectShell(content) {
  return (
    '<section class="page">' +
    renderProjectBanner() +
    '<div class="project-layout project-content-only"><div>' +
    content +
    '</div></div></section>'
  );
}

export function assignmentField(role, label, value) {
  return `<div class="v47-field"><label id="label-${role}">${esc(label)}</label><div aria-labelledby="label-${role}" data-assignment="${role}" class="team-value">${esc(value || '未分配')}</div></div>`;
}
