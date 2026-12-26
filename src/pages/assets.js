/** 业务资产管理页（V42）。 */
import { openDocumentDrawer } from '../components/overlays.js';
import { commonHead } from '../components/shell.js';
import { esc } from '../core/dom.js';
import { assetGalleryData } from '../data/asset-gallery.js';

export function renderAssetGallery() {
  return (
    '<section class="page asset-gallery-page">' +
    commonHead(
      '业务资产管理',
      '业务资产管理',
      '点检项、代码规范与 AI 检视经验的统一资产展示空间。当前内容为 Mock 示例，仅供原型演示。',
    ) +
    '<div class="asset-v43-categories">' +
    assetGalleryData
      .map(function (group) {
        return (
          '<section class="asset-v43-category"><div class="asset-gallery-heading"><span class="asset-gallery-symbol ' +
          group.tone +
          '">' +
          esc(group.symbol) +
          '</span><div><h3>' +
          esc(group.title) +
          '</h3><p>' +
          esc(group.subtitle) +
          '</p></div><span class="tag gray">' +
          group.items.length +
          ' 条</span></div><div class="asset-v43-items">' +
          group.items
            .map(function (item) {
              return (
                '<button type="button" class="asset-v43-item" data-asset-group="' +
                group.id +
                '" data-asset-id="' +
                item.id +
                '"><span class="asset-v43-item-main"><strong>' +
                esc(item.name) +
                '</strong><small>' +
                esc(item.id) +
                ' · ' +
                esc(item.type) +
                '</small></span><span class="asset-v43-item-arrow">›</span></button>'
              );
            })
            .join('') +
          '</div></section>'
        );
      })
      .join('') +
    '</div></section>'
  );
}

function openAssetDetail(groupId, itemId) {
  var group = assetGalleryData.find(function (x) {
    return x.id === groupId;
  });
  var item =
    group &&
    group.items.find(function (x) {
      return x.id === itemId;
    });
  if (!item) return;
  openDocumentDrawer(
    item.name,
    '<div class="notice"><i>◈</i><span>当前为业务资产示例数据。未接入真实规则管理、知识库或 AI 检视服务。</span></div><div class="kv-grid"><div class="kv"><label>资产编号</label><div>' +
      esc(item.id) +
      '</div></div><div class="kv"><label>所属资产库</label><div>' +
      esc(group.title) +
      '</div></div><div class="kv"><label>资产类型</label><div>' +
      esc(item.type) +
      '</div></div><div class="kv"><label>数据状态</label><div>Mock 示例</div></div><div class="kv"><label>来源</label><div>' +
      esc(item.source) +
      '</div></div></div><div class="detail-section"><h4>资产说明</h4><p>' +
      esc(item.summary) +
      '</p></div>',
  );
}

/** V42 业务资产管理 */
export function initAssetGallery() {
  document.addEventListener('click', function (event) {
    var tile = event.target.closest('[data-asset-group][data-asset-id]');
    if (!tile) return;
    event.preventDefault();
    event.stopPropagation();
    openAssetDetail(tile.dataset.assetGroup, tile.dataset.assetId);
  });
}
