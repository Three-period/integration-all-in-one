import { preReviewCard } from './requirement-pre-review.js';
/** Read-only view of the exact material submitted with an approval. */
import { esc, tag } from '../core/dom.js';
import { TEST_KIND_NAMES } from '../domain/testing.js';

const fields = (rows) =>
  '<dl>' +
  rows
    .filter(([, value]) => value)
    .map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>')
    .join('') +
  '</dl>';

const safeTags = new Set([
  'p',
  'div',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

function readOnlyBody(html, fallback) {
  if (!html) return '<p>' + esc(fallback || '暂无正文') + '</p>';
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('script, style, template').forEach((node) => node.remove());
  function render(node) {
    if (node.nodeType === Node.TEXT_NODE) return esc(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const children = Array.from(node.childNodes, render).join('');
    const name = node.localName;
    if (!safeTags.has(name)) return children;
    return name === 'br' ? '<br>' : '<' + name + '>' + children + '</' + name + '>';
  }
  return Array.from(template.content.childNodes, render).join('');
}

function planningBody(project) {
  return fields([
    ['项目名称', project.name],
    ['项目编号', project.code],
    ['创建人', project.creator],
    ['创建日期', project.createdAt],
    ['所属部门', project.department],
    ['所属产品', project.product],
    ['所属项目', project.parentProject],
    ['所属订单', project.order],
    ['版本类型', project.versionTypes],
    ['软件编码', project.softwareCode],
    ['软件类型', project.softwareType],
    ['软件描述', project.softwareDescription],
    ['归档或升级版本', project.upgradeVersion],
    ['GitLab 仓库', project.repo],
    ['版本', project.version],
    ['单板测试', project.needsSingleTest],
    ['长运测试', project.needsLongTest],
  ]);
}

function documentBody(doc) {
  return (
    fields([
      ['文档编号', doc.id],
      ['文档版本', doc.version],
      ['类型', doc.docType || doc.category],
      ['优先级', doc.priority],
      ['负责人', doc.handler],
      ['创建人', doc.creator],
      ['父需求', doc.parent],
      ['模板来源', doc.template],
      ['关联依据', doc.link],
    ]) +
    '<div class="v491-doc"><div class="v491-editor">' +
    readOnlyBody(doc.html, doc.summary) + (doc.notes||[]).map(n=>'<p>预评审 · '+esc(n.by+' '+n.at+' '+n.text+' → '+n.handler+' '+n.handled+' '+n.result)+'</p>').join('')+
    '</div></div>' + (doc.preReview?preReviewCard(doc.id,{stage:doc.docType?'design':'requirements',docType:doc.docType,editable:false,snapshot:doc.preReview}):'')
  );
}

function reportsBody(reports, commit, selected) {
  return (
    fields([['提测 Commit', commit]]) +
    '<div class="archived-project-docs doc-list">' +
    reports
      .map(
        (report, i) =>
          '<details class="archive-doc-item" data-approval-report="' +
          esc(report.id) +
          '"' +
          ((selected ? report.id === selected : i === 0) ? ' open' : '') +
          '><summary>' +
          esc(report.name || '测试报告') +
          '</summary>' +
          fields([
            ['报告编号', report.id],
            ['关联版本', report.version],
            ['负责人', report.owner],
            ['测试结果', report.result],
          ]) +
          '<div class="v491-doc"><div class="v491-editor">' +
          readOnlyBody(report.richHtml, report.conclusion) +
          '</div></div></details>',
      )
      .join('') +
    '</div>'
  );
}

export function renderApprovalDetail(req, material, projectName, selectedReport) {
  const decision = req.decisions.at(-1);
  const detail = !material
    ? '<p class="mini-note">该交付物记录已不可用。</p>'
    : material.project
      ? planningBody(material.project)
      : material.reports
        ? reportsBody(material.reports, req.deliverable.commit, selectedReport)
        : documentBody(material.document);
  return (
    '<section class="card-pad approval-decision" data-approval-detail-id="' +
    esc(req.id) +
    '">' +
    '<div class="status-line">' +
    tag(req.status, req.status === '已通过' ? 'green' : req.status === '已退回' ? 'red' : 'gray') +
    '</div>' +
    fields([
      ['项目', projectName],
      ['交付物', req.deliverable.title],
      ['送审来源', TEST_KIND_NAMES[req.deliverable.source?.kind]],
      ['提交人', req.submitter],
      ['提交时间', req.submittedAt],
      ['审核人', decision?.user],
      ['审核时间', decision?.at],
      ['审核意见', decision?.comment],
    ]) +
    detail +
    '</section>'
  );
}
