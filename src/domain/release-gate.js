/** Release and closure are anchored to the tested Commit. Published history survives a new handoff. */
export function computeReleaseGate(anchor, commit, bypass = {}) {
  const testReview = anchor.testReview;
  const systemTestReview = anchor.systemTestReview;
  const passed = (review) =>
    !!(commit && review?.status === '审核通过' && review.commit === commit);
  const record = anchor.releases?.find((item) => item.commit === commit) || null;
  const legacy =
    anchor.published?.status === '已发布' && anchor.published.commit === commit
      ? anchor.published
      : null;
  const published = record?.published || legacy || null;
  const preTestPass = passed(testReview) || !!bypass.front || !!published;
  const testPass = (preTestPass && (passed(systemTestReview) || !!bypass.system)) || !!published;
  const closing = published ? anchor.closures?.find((item) => item.commit === commit) : null;
  return {
    commit,
    version: anchor.handoffVersion,
    testReview,
    systemTestReview,
    preTestPass,
    testPass,
    record,
    published,
    closing,
    closingComplete: !!(
      record?.archive?.cuts?.closing ||
      (closing?.application?.submittedAt && closing?.retro?.submittedAt)
    ),
  };
}

export function releaseStatus(record) {
  if (record.published) return record.dispatch ? '已补齐 · 正式发布' : '正式发布';
  if (record.ecn?.submittedAt) return '待归档';
  if (record.dispatch) return '待补 ECN';
  if (record.dispatchDraft) return '临时下发草稿';
  if (record.ecn) return 'ECN 草稿';
  return '待发布';
}

/** Preserve older published records without inventing the new ECN or archive data. */
export function releaseHistory(anchor) {
  const records = anchor.releases || [];
  const legacy = anchor.published;
  if (legacy?.status !== '已发布' || records.some((item) => item.commit === legacy.commit))
    return records;
  return [...records, { ...legacy, published: { ...legacy }, legacy: true }];
}
