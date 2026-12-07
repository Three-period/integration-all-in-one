/** Delivery nodes and their dedicated approval share the effective skip state. */
export function isCut(cuts, key) {
  if (cuts?.[key]) return true;
  if (key === 'requirements') return !!cuts?.['requirements-delivery'];
  if (key === 'systemTesting') return !!cuts?.['test:system'];
  if (key.startsWith('design:')) return !!cuts?.['design-delivery:' + key.slice(7)];
  return false;
}

export function enabledDesignDocs(types, cuts) {
  return types.filter((type) => !isCut(cuts, 'design-delivery:' + type));
}
