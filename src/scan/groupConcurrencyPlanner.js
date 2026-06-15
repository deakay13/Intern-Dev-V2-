export function groupConcurrencyLimit({
  groupLabel,
  baseConcurrency,
  totalConcurrency,
  finishedGroupCount,
  redistributionEnabled,
  targetGroupLabel
}) {
  const baseLimit = Math.max(1, baseConcurrency);
  const totalLimit = Math.max(baseLimit, totalConcurrency);
  if (!redistributionEnabled || groupLabel !== targetGroupLabel) {
    return Math.min(baseLimit, totalLimit);
  }
  return Math.min(totalLimit, baseLimit + Math.max(0, finishedGroupCount) * baseLimit);
}
