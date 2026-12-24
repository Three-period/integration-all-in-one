export const REQUIRED_NODES = ['requirements', 'coding', 'versionHandoff', 'testing'];
export function isCut(cuts, key) {
  if (REQUIRED_NODES.includes(key)) return false;
  if (key === 'requirements-delivery')
    return !!cuts?.[key]?.replacement;
  return !!cuts?.[key];
}

export function enabledDesignDocs(types, cuts) {
  return types.filter((type) => !isCut(cuts, 'design-delivery:' + type));
}
