export const DETAIL_API_GROUPS = {
  ldt: {
    endpointKey: "ldt",
    fileName: "ttc-ldt.ndjson",
    label: "ttc-ldt",
    bidForms: ["CGTT", "CHCT", "DTHC", "DTRR", "TVCN"]
  },
  vkAdb: {
    endpointKey: "vkAdb",
    fileName: "ttc-vk-adb.ndjson",
    label: "ttc-vk-adb",
    bidForms: ["KHAC"]
  },
  onlineReoffer: {
    endpointKey: "onlineReoffer",
    fileName: "detail.ndjson",
    label: "detail",
    bidForms: ["CGTTRG"]
  }
};

const BID_FORM_TO_GROUP = new Map(
  Object.entries(DETAIL_API_GROUPS).flatMap(([groupKey, group]) =>
    group.bidForms.map((bidForm) => [bidForm, groupKey])
  )
);

export function normalizeBidForm(value) {
  return String(value ?? "").trim().toUpperCase();
}

export function getDetailApiGroupKey(bidForm) {
  return BID_FORM_TO_GROUP.get(normalizeBidForm(bidForm)) ?? null;
}

export function getDetailEndpointKey(bidForm) {
  const groupKey = getDetailApiGroupKey(bidForm);
  return groupKey ? DETAIL_API_GROUPS[groupKey].endpointKey : null;
}

export function getDetailApiGroup(groupKey) {
  return DETAIL_API_GROUPS[groupKey] ?? null;
}

export function getEnabledDetailApiGroups(enabledBidForms) {
  const enabled = new Set(enabledBidForms.map(normalizeBidForm).filter(Boolean));
  return Object.entries(DETAIL_API_GROUPS)
    .map(([groupKey, group]) => ({
      groupKey,
      ...group,
      bidForms: group.bidForms.filter((bidForm) => enabled.has(bidForm))
    }))
    .filter((group) => group.bidForms.length > 0);
}
