/** Shared line icons; inherited colour and size, decorative beside visible labels. */
const paths = {
  home: '<path d="m3 10 9-7 9 7v10H6V10m3 10v-6h6v6"/>',
  portfolio: '<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6V3h8v3M3 11h18"/>',
  project: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  assets: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  chart: '<path d="M3 3v18h18M7 17v-5m5 5V7m5 10V4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m12 2 2 3 3 1 4 1-1 4 1 3-3 3-4 1-2 4-2-4-4-1-3-3 1-3-1-4 4-1 3-1 2-3Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/>',
  ai: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
};
export function icon(name) {
  return '<svg class="ui-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (paths[name] || '') + '</svg>';
}
