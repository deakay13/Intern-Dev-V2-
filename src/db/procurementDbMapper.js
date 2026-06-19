import { procurementFieldMappings } from "./procurementFieldMapping.js";

export const PROCUREMENT_DB_TABLES = [
  "ThongTinGoiThau",
  "ThongBaoMoiThau",
  "ThongTinChung",
  "ThongTinCoBan",
  "ThongTinChungKHLCNT",
  "ThongTinDuThau",
  "ThongTinQuyetDinhPheDuyet",
  "KetQuaLuaChonNhaThau",
  "KetQuaChaoGiaTrucTuyen",
  "ThongTinChaoGia",
  "LoThau",
  "DiaDiem",
  "HoSoMoiThau",
  "ThongTinHangHoa",
  "ChuDauTu",
  "BenMoiThau",
  "NhaThau",
  "ThongTinChuYeuHopDong",
  "ThongTinChiTietHopDong"
];

const MAIN_SOURCE_PATHS = [
  "bidoNotifyContractorM",
  "bidoNotifyContractorP",
  "bidoNotifyContractor",
  "bidDetail",
  "bidPlan",
  "bidProject",
  "bidpPlanDetail",
  "bidInvContractorOfflineDTO",
  "bidoInvReqApprovalAndDetailView",
  "bidoBidStatus",
  "bidoBidStatusDTO",
  "bidNoContractorResponse.bidNotification"
];

const FIELD_MAPPINGS = procurementFieldMappings();
const MISSING_SOURCE_VALUE = "Không có dữ liệu";
const EMPTY_SOURCE_VALUE = "";

function createBuckets() {
  return Object.fromEntries(PROCUREMENT_DB_TABLES.map((table) => [table, []]));
}

function trimNullable(value) {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  return value;
}

function normalizeExistingSourceValue(value) {
  if (value === null || value === undefined) {
    return { kind: "null", value: null };
  }
  if (Array.isArray(value)) {
    let joined = value.filter(Boolean).map(String).join(", ");
    if (joined.length > 255) {
      joined = joined.substring(0, 252) + "...";
    }
    return joined === ""
      ? { kind: "blank", value: EMPTY_SOURCE_VALUE }
      : { kind: "value", value: joined };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === ""
      ? { kind: "blank", value: EMPTY_SOURCE_VALUE }
      : { kind: "value", value: trimmed };
  }
  return { kind: "value", value };
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== "";
}

function isObject(value) {
  return value !== null && typeof value === "object";
}

function valueAtPath(source, path) {
  if (!source || !path) {
    return undefined;
  }
  return path.split(".").reduce((current, part) => {
    if (!isObject(current)) {
      return undefined;
    }
    return current[part];
  }, source);
}

function pathCandidate(source, path) {
  if (!source || !path) {
    return { exists: false, value: undefined };
  }

  let current = source;
  for (const part of path.split(".")) {
    if (!isObject(current) || !Object.prototype.hasOwnProperty.call(current, part)) {
      return { exists: false, value: undefined };
    }
    current = current[part];
  }

  return { exists: true, value: current };
}

function directCandidate(source, key) {
  if (!isObject(source) || Array.isArray(source) || !Object.prototype.hasOwnProperty.call(source, key)) {
    return { exists: false, value: undefined };
  }
  return { exists: true, value: source[key] };
}

function findDeepCandidate(source, key, seen = new WeakSet()) {
  if (!isObject(source) || seen.has(source)) {
    return { exists: false, value: undefined };
  }
  seen.add(source);

  if (!Array.isArray(source) && Object.prototype.hasOwnProperty.call(source, key)) {
    return { exists: true, value: source[key] };
  }

  const values = Array.isArray(source) ? source : Object.values(source);
  for (const value of values) {
    const found = findDeepCandidate(value, key, seen);
    if (found.exists) {
      return found;
    }
  }
  return { exists: false, value: undefined };
}

function getDetailCandidates(context, field) {
  const candidates = [];
  if (field.includes(".")) {
    candidates.push(pathCandidate(context.detail, field));
  }

  candidates.push(directCandidate(context.detail, field));

  for (const path of MAIN_SOURCE_PATHS) {
    candidates.push(directCandidate(valueAtPath(context.detail, path), field));
  }

  candidates.push(findDeepCandidate(context.detail, field));
  for (const row of context.formRows) {
    candidates.push(findDeepCandidate(row, field));
  }
  return candidates;
}

function getMetadataCandidates(context, field) {
  const candidates = [];
  if (field.includes(".")) {
    candidates.push(pathCandidate(context.metadata, field));
  }

  candidates.push(directCandidate(context.metadata, field));
  candidates.push(findDeepCandidate(context.metadata, field));
  return candidates;
}

function getSourceCandidates(context, field) {
  return [
    ...getDetailCandidates(context, field),
    ...getMetadataCandidates(context, field)
  ];
}

function getFirstSourceValue(context, sourceFields) {
  let foundNull = false;
  let foundBlank = false;
  for (const field of sourceFields) {
    for (const candidate of getSourceCandidates(context, field)) {
      if (!candidate.exists) {
        continue;
      }
      const normalized = normalizeExistingSourceValue(candidate.value);
      if (normalized.kind === "value") {
        return normalized.value;
      }
      if (normalized.kind === "null") {
        foundNull = true;
      }
      if (normalized.kind === "blank") {
        foundBlank = true;
      }
    }
  }
  if (foundNull) {
    return null;
  }
  return foundBlank ? EMPTY_SOURCE_VALUE : MISSING_SOURCE_VALUE;
}

function mapDeclaredColumns(tableName, context) {
  const mappings = FIELD_MAPPINGS[tableName] ?? [];
  return Object.fromEntries(
    mappings.map(({ sourceFields, column }) => [
      column,
      getFirstSourceValue(context, sourceFields)
    ])
  );
}

function missingDeclaredColumns(tableName) {
  const mappings = FIELD_MAPPINGS[tableName] ?? [];
  return Object.fromEntries(mappings.map(({ column }) => [column, MISSING_SOURCE_VALUE]));
}

function collectObjects(source, predicate, out = [], seen = new WeakSet()) {
  if (!isObject(source) || seen.has(source)) {
    return out;
  }
  seen.add(source);

  if (!Array.isArray(source) && predicate(source)) {
    out.push(source);
  }

  const values = Array.isArray(source) ? source : Object.values(source);
  for (const value of values) {
    collectObjects(value, predicate, out, seen);
  }
  return out;
}

function collectFormSources(...sources) {
  const owners = sources.flatMap((source) => collectObjects(source, (value) => hasValue(value.formValue)));
  const formRows = [];

  for (const owner of owners) {
    if (typeof owner.formValue !== "string") {
      continue;
    }
    try {
      const parsed = JSON.parse(owner.formValue);
      const rows = Array.isArray(parsed?.Table) ? parsed.Table : [];
      for (const row of rows) {
        formRows.push(row);
      }
    } catch {
      // Keep the raw formValue on HoSoMoiThau; skip only parsed goods rows.
    }
  }

  return { formOwners: owners, formRows };
}

function firstNonEmpty(...values) {
  for (const value of values) {
    if (hasValue(value) && value !== MISSING_SOURCE_VALUE) {
      return trimNullable(value);
    }
  }
  return null;
}

function buildKeys(context, index, sourceGroup) {
  const notifyNo = getFirstSourceValue(context, ["notifyNo"]);
  const notifyId = firstNonEmpty(
    getFirstSourceValue(context, ["notifyId"]),
    context.metadata?.notifyId,
    context.metadata?.id
  );
  const bidId = getFirstSourceValue(context, ["bidId"]);

  return {
    sourceKey: firstNonEmpty(context.metadata?.id, notifyId, notifyNo, `${sourceGroup}:${index + 1}`),
    goiThauId: firstNonEmpty(bidId, notifyId, notifyNo, `${sourceGroup}:goi-thau:${index + 1}`),
    tbmtId: firstNonEmpty(notifyId, notifyNo, `${sourceGroup}:tbmt:${index + 1}`),
    notifyNo
  };
}

function hasMeaningfulDimension(row, fields) {
  return fields.some((field) => hasValue(row[field]));
}

function createState() {
  return {
    counters: new Map(),
    dimensionKeys: {
      ChuDauTu: new Map(),
      BenMoiThau: new Map(),
      NhaThau: new Map()
    }
  };
}

function nextId(state, key) {
  const next = (state.counters.get(key) ?? 0) + 1;
  state.counters.set(key, next);
  return next;
}

function upsertDimension({ state, tables, tableName, key, row, idColumn, requiredFields }) {
  if (!hasMeaningfulDimension(row, requiredFields)) {
    return null;
  }

  const normalizedKey = firstNonEmpty(key, JSON.stringify(row));
  const map = state.dimensionKeys[tableName];
  if (map.has(normalizedKey)) {
    return map.get(normalizedKey);
  }

  const id = nextId(state, idColumn);
  map.set(normalizedKey, id);
  tables[tableName].push({ [idColumn]: id, ...row });
  return id;
}

function contextForObject(context, detail) {
  return {
    metadata: context.metadata,
    detail,
    formRows: []
  };
}

function unwrapContractorResult(source) {
  if (isObject(source) && Object.prototype.hasOwnProperty.call(source, "contractorResult")) {
    return source.contractorResult ?? {};
  }
  return source ?? {};
}

function preferredResultDetail(context) {
  const contractorResult = unwrapContractorResult(context.contractorResult);
  if (isObject(context.detail) && !Array.isArray(context.detail) && isObject(contractorResult) && !Array.isArray(contractorResult)) {
    return { ...context.detail, ...contractorResult };
  }
  if (isObject(contractorResult)) {
    return {
      contractorResult,
      detail: context.detail
    };
  }
  return context.detail;
}

function contextForResultTables(context) {
  return {
    metadata: context.metadata,
    detail: preferredResultDetail(context),
    formRows: context.formRows
  };
}

function uniqueRows(rows, keyFn) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = keyFn(row);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function lotKey(row) {
  return firstNonEmpty(row.lotNo, row.MaPhan, row.lotName, row.TenPhan, JSON.stringify(row));
}

function collectLocations(detail) {
  return collectObjects(detail, (value) =>
    ["districtName", "provName", "wardName"].some((field) => Object.prototype.hasOwnProperty.call(value, field))
  );
}

function collectLots(detail, formRows) {
  const fromDetail = collectObjects(detail, (value) =>
    ["lotNo", "lotName", "lotEstimatePrice"].some((field) => Object.prototype.hasOwnProperty.call(value, field))
  );
  const fromForms = formRows.filter((value) =>
    ["lotNo", "lotName", "lotEstimatePrice"].some((field) => Object.prototype.hasOwnProperty.call(value, field))
  );
  return uniqueRows([...fromDetail, ...fromForms], lotKey);
}

function collectContractors(context) {
  const rows = [
    ...collectObjects(context.contractorResult, (value) =>
      ["contractorCode", "contractorName"].some((field) => Object.prototype.hasOwnProperty.call(value, field))
    ),
    ...collectObjects(context.detail, (value) =>
      ["contractorCode", "contractorName"].some((field) => Object.prototype.hasOwnProperty.call(value, field))
    )
  ];
  return uniqueRows(
    rows,
    (row) => firstNonEmpty(row.contractorCode, row.contractorName, JSON.stringify(row))
  );
}

function collectReofferResults(context) {
  const predicate = (value) => {
    const hasPrice = ["reofferPrice", "bidPrice", "reofferPriceFinal", "bidFinalPrice", "winningPrice"].some(
      (field) => Object.prototype.hasOwnProperty.call(value, field)
    );
    const hasReofferMarker = ["reofferDate", "times", "reofferTimes", "contractorCode", "contractorName", "lotNo"].some(
      (field) => Object.prototype.hasOwnProperty.call(value, field)
    );
    return hasPrice && hasReofferMarker;
  };
  const rows = [
    ...collectObjects(context.contractorResult, predicate),
    ...collectObjects(context.detail, predicate)
  ];
  return uniqueRows(
    rows,
    (row) => JSON.stringify([
      row.contractorCode,
      row.lotNo,
      row.reofferDate,
      row.times,
      row.reofferTimes,
      row.reofferPrice,
      row.bidPrice,
      row.reofferPriceFinal,
      row.bidFinalPrice,
      row.winningPrice
    ])
  );
}

function createCoverage(tables) {
  const coverage = {};
  for (const [tableName, rows] of Object.entries(tables)) {
    const columns = {};
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        columns[column] ??= { nonNull: 0, null: 0 };
        if (hasValue(value)) {
          columns[column].nonNull += 1;
        } else {
          columns[column].null += 1;
        }
      }
    }
    coverage[tableName] = columns;
  }
  return coverage;
}

function tableRowCounts(tables) {
  return Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.length]));
}

function mapGoodsRows({ context, tables, ttChungId, state }) {
  const goodsRows = uniqueRows(
    context.formRows.filter((row) =>
      ["name", "code", "brand", "manufacture", "goodsOrigin", "specification", "uom", "qty"].some((field) => hasValue(row[field]))
    ),
    (row) => JSON.stringify([row.id, row.pos, row.name, row.code, row.qty, row.unitPrice, row.subTotal])
  );

  for (const goods of goodsRows) {
    tables.ThongTinHangHoa.push({
      hangHoaId: nextId(state, "hangHoaId"),
      ttChungId: ttChungId,
      ...mapDeclaredColumns("ThongTinHangHoa", contextForObject(context, goods))
    });
  }
}

function mapRecord({ context, index, sourceGroup, state, tables }) {
  const keys = buildKeys(context, index, sourceGroup);
  const ttChungId = nextId(state, "ttChungId");

  const chuDauTu = mapDeclaredColumns("ChuDauTu", context);
  const chuDauTuId = upsertDimension({
    state,
    tables,
    tableName: "ChuDauTu",
    key: chuDauTu.MaChuDauTu,
    row: chuDauTu,
    idColumn: "chuDauTuId",
    requiredFields: ["MaChuDauTu", "TenChuDauTu"]
  });

  const benMoiThau = mapDeclaredColumns("BenMoiThau", context);
  const benMoiThauId = upsertDimension({
    state,
    tables,
    tableName: "BenMoiThau",
    key: benMoiThau.MaBenMoiThau,
    row: benMoiThau,
    idColumn: "benMoiThauId",
    requiredFields: ["MaBenMoiThau", "TenBenMoiThau"]
  });

  const contractorRows = collectContractors(context);
  let nhaThauId = null;
  for (const contractor of contractorRows) {
    const row = mapDeclaredColumns("NhaThau", contextForObject(context, contractor));
    const id = upsertDimension({
      state,
      tables,
      tableName: "NhaThau",
      key: row.MaDinhDanh,
      row,
      idColumn: "nhaThauId",
      requiredFields: ["MaDinhDanh", "TenNhaThau"]
    });
    nhaThauId ??= id;
  }
  if (nhaThauId === null) {
    nhaThauId = nextId(state, "nhaThauId");
    tables.NhaThau.push({
      nhaThauId: nhaThauId,
      ...mapDeclaredColumns("NhaThau", context)
    });
  }

  tables.ThongTinGoiThau.push({
    goiThauId: keys.goiThauId,
    chuDauTuId: chuDauTuId,
    benMoiThauId: benMoiThauId,
    nhaThauId: nhaThauId,
    ...mapDeclaredColumns("ThongTinGoiThau", context)
  });

  tables.ThongBaoMoiThau.push({
    tbmtId: keys.tbmtId,
    goiThauId: keys.goiThauId
  });

  tables.ThongTinChung.push({
    ttChungId: ttChungId,
    tbmtId: keys.tbmtId
  });

  tables.ThongTinCoBan.push({
    ttcbId: nextId(state, "ttcbId"),
    ttChungId: ttChungId,
    ...mapDeclaredColumns("ThongTinCoBan", context)
  });

  tables.ThongTinChungKHLCNT.push({
    ttKhlcntId: nextId(state, "ttKhlcntId"),
    ttChungId: ttChungId,
    ...mapDeclaredColumns("ThongTinChungKHLCNT", context)
  });

  tables.ThongTinDuThau.push({
    ttdtId: nextId(state, "ttdtId"),
    ttChungId: ttChungId,
    ...mapDeclaredColumns("ThongTinDuThau", context)
  });

  tables.ThongTinQuyetDinhPheDuyet.push({
    qdpdId: nextId(state, "qdpdId"),
    ttChungId: ttChungId,
    ...mapDeclaredColumns("ThongTinQuyetDinhPheDuyet", context)
  });

  tables.HoSoMoiThau.push({
    hsmtId: nextId(state, "hsmtId"),
    tbmtId: keys.tbmtId,
    ...mapDeclaredColumns("HoSoMoiThau", context)
  });

  tables.KetQuaLuaChonNhaThau.push({
    kqId: nextId(state, "kqId"),
    goiThauId: keys.goiThauId,
    ...mapDeclaredColumns("KetQuaLuaChonNhaThau", contextForResultTables(context))
  });

  const hopDongId = nextId(state, "hopDongId");
  tables.ThongTinChuYeuHopDong.push({
    hopDongId: hopDongId,
    goiThauId: keys.goiThauId,
    ...mapDeclaredColumns("ThongTinChuYeuHopDong", context)
  });

  tables.ThongTinChiTietHopDong.push({
    ctHopDongId: nextId(state, "ctHopDongId"),
    hopDongId: hopDongId,
    ...mapDeclaredColumns("ThongTinChiTietHopDong", context)
  });

  const locationRows = uniqueRows(
    [...collectLocations(context.detail), ...collectLocations(context.metadata)],
    (row) => JSON.stringify([row.districtName, row.provName, row.wardName])
  );

  for (const location of locationRows) {
    tables.DiaDiem.push({
      diaDiemId: nextId(state, "diaDiemId"),
      goiThauId: keys.goiThauId,
      ...mapDeclaredColumns("DiaDiem", contextForObject(context, location))
    });
  }

  const lots = collectLots(context.detail, context.formRows);
  if (lots.length === 0) {
    tables.ThongTinChaoGia.push({
      ttChaoGiaId: nextId(state, "ttChaoGiaId"),
      ttChungId: ttChungId,
      loThauId: MISSING_SOURCE_VALUE,
      ...mapDeclaredColumns("ThongTinChaoGia", context)
    });
  }

  for (const lot of lots) {
    const loThauId = nextId(state, "loThauId");
    tables.LoThau.push({
      loThauId: loThauId,
      ...mapDeclaredColumns("LoThau", contextForObject(context, lot))
    });
    tables.ThongTinChaoGia.push({
      ttChaoGiaId: nextId(state, "ttChaoGiaId"),
      ttChungId: ttChungId,
      loThauId: loThauId,
      ...mapDeclaredColumns("ThongTinChaoGia", {
        metadata: context.metadata,
        detail: { ...context.detail, ...lot },
        formRows: context.formRows
      })
    });
  }

  for (const result of collectReofferResults(context)) {
    tables.KetQuaChaoGiaTrucTuyen.push({
      kqChaoGiaId: nextId(state, "kqChaoGiaId"),
      goiThauId: keys.goiThauId,
      ...mapDeclaredColumns("KetQuaChaoGiaTrucTuyen", contextForObject(context, result))
    });
  }
  if (tables.KetQuaChaoGiaTrucTuyen.every((row) => row.goiThauId !== keys.goiThauId)) {
    tables.KetQuaChaoGiaTrucTuyen.push({
      kqChaoGiaId: nextId(state, "kqChaoGiaId"),
      goiThauId: keys.goiThauId,
      ...mapDeclaredColumns("KetQuaChaoGiaTrucTuyen", {
        metadata: context.metadata,
        detail: {},
        formRows: []
      })
    });
  }

  mapGoodsRows({ context, tables, ttChungId, state });
  if (tables.ThongTinHangHoa.every((row) => row.ttChungId !== ttChungId)) {
    tables.ThongTinHangHoa.push({
      hangHoaId: nextId(state, "hangHoaId"),
      ttChungId: ttChungId,
      ...missingDeclaredColumns("ThongTinHangHoa")
    });
  }
}

export function mapProcurementCrawlGroupToTables({
  sourceGroup,
  metadataRecords,
  detailRecords,
  contractorResultRecords = []
}) {
  if (!Array.isArray(metadataRecords)) {
    throw new Error(`Metadata records for ${sourceGroup} must be an array.`);
  }
  if (!Array.isArray(detailRecords)) {
    throw new Error(`Detail records for ${sourceGroup} must be an array.`);
  }
  if (!Array.isArray(contractorResultRecords)) {
    throw new Error(`Contractor-result records for ${sourceGroup} must be an array.`);
  }

  const tables = createBuckets();
  const state = createState();
  const recordCount = Math.max(metadataRecords.length, detailRecords.length, contractorResultRecords.length);

  for (let index = 0; index < recordCount; index += 1) {
    const metadata = metadataRecords[index] ?? {};
    const detail = detailRecords[index] ?? {};
    const contractorResult = contractorResultRecords[index] ?? {};
    const { formRows } = collectFormSources(detail, contractorResult);
    mapRecord({
      context: { metadata, detail, contractorResult, formRows },
      index,
      sourceGroup,
      state,
      tables
    });
  }

  return {
    sourceGroup,
    sourceCounts: {
      metadata: metadataRecords.length,
      detail: detailRecords.length,
      contractorResult: contractorResultRecords.length,
      recordsMapped: recordCount
    },
    tableRowCounts: tableRowCounts(tables),
    coverage: createCoverage(tables),
    unmappedTables: [],
    tables
  };
}
