// Adjustment forms edit business information, never the workflow state.
// Ignore obsolete status inputs as well as filter controls if they appear in the form.
export function collectAdjustmentFields(record, inputs, datasetKey) {
  for (const input of inputs) {
    const key = input.dataset[datasetKey];
    if (!key || key === 'status' || key.startsWith('filter-') || !Object.hasOwn(record, key)) continue;
    record[key] = input.value;
  }
  return record;
}
