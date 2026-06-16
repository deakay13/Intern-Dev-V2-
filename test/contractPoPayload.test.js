import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildContractDetailPayload,
  buildContractListPayload
} from "../src/scan/fetchHoSoGzip.js";
import {
  buildContractListSourceRecords,
  buildContractSearchPayload,
  normalizeContractPoSourceRecords,
  pickContractSearchFields,
  selectContractPoScopedContractRecords,
  writeContractPoSourceFile
} from "../src/scan/contractPoSource.js";
import fs from "node:fs/promises";
import { join } from "node:path";
import {
  buildContractPoExtractedRow,
  normalizeContractPoListRows
} from "../src/scan/contractPoExtractMapper.js";

test("keeps smart-search contract fields needed by Contract PO endpoints", () => {
  const picked = pickContractSearchFields({
    id: "contract-search-id",
    notifyNo: "IB2600187201",
    contractCode: "HD2600131027",
    contractNo: "HD2600125435",
    bidName: ["Ten goi"],
    winningCode: ["NT001"],
    winningContractorName: ["Nha thau"],
    ctName: "Hop dong search",
    ctPriceAfter: 110,
    ignored: "drop"
  });

  assert.deepEqual(picked, {
    id: "contract-search-id",
    notifyNo: "IB2600187201",
    bidName: ["Ten goi"],
    contractCode: "HD2600131027",
    contractNo: "HD2600125435",
    ctName: "Hop dong search",
    ctPriceAfter: 110,
    winningCode: ["NT001"],
    winningContractorName: ["Nha thau"]
  });
});

test("normalizes Contract PO source records from bulk filtered output", () => {
  const records = normalizeContractPoSourceRecords([
    {
      id: "bulk-id",
      notifyNo: "IB2600187201",
      bidNo: "G001",
      bidName: "Ten goi",
      bidForm: "CGTT",
      ignored: "drop"
    },
    {
      id: "missing-notify-no",
      bidNo: "G002"
    }
  ]);

  assert.deepEqual(records, [{
    id: "bulk-id",
    notifyNo: "IB2600187201",
    bidNo: "G001",
    bidForm: "CGTT",
    bidName: "Ten goi"
  }]);
});

test("builds Contract PO list and detail payloads", () => {
  assert.deepEqual(buildContractListPayload({ notifyNo: "IB2600187201" }), {
    notifyNo: "IB2600187201"
  });
  assert.deepEqual(buildContractDetailPayload({ id: "contract-id" }), {
    id: "contract-id"
  });
});

test("builds Contract PO contract-search payload", () => {
  const payload = buildContractSearchPayload(3);
  assert.equal(payload[0].pageNumber, 3);
  assert.equal(payload[0].query[0].index, "es-contractor-selection");
  assert.deepEqual(payload[0].query[0].matchFields, ["notifyNo", "bidName", "contractCode"]);
  assert.deepEqual(payload[0].query[0].filters, [{
    fieldName: "type",
    searchType: "in",
    fieldValues: ["es-ct-contract"]
  }]);
});

test("scopes Contract PO contract-search records by bulk filtered notifyNo", () => {
  const result = selectContractPoScopedContractRecords(
    [
      { id: "bulk-1", notifyNo: "IB001", bidNo: "G001", bidName: "Goi 1" },
      { id: "bulk-2", notifyNo: "IB002", bidNo: "G002", bidName: "Goi 2" }
    ],
    [
      { id: "contract-1", notifyNo: "IB001", contractCode: "HD001" },
      { id: "contract-2", notifyNo: "IB999", contractCode: "HD999" },
      { id: "missing-notify", contractCode: "HD000" }
    ]
  );

  assert.equal(result.stats.scopeUniqueNotifyNo, 2);
  assert.equal(result.stats.contractSearchRows, 3);
  assert.equal(result.stats.contractSearchUsableRecords, 2);
  assert.equal(result.stats.contractSearchMissingNotifyNo, 1);
  assert.equal(result.stats.matchedNotifyNo, 1);
  assert.equal(result.stats.matchedContractSearchRecords, 1);
  assert.equal(result.stats.outOfScopeContractRecords, 1);
  assert.deepEqual(
    result.records.map((record) => record.notifyNo),
    ["IB001", "IB001"]
  );
});

test("builds Contract PO list-discovery detail source records", () => {
  const seen = new Set();
  const input = {
    notifyNo: "IB001",
    sourceRecords: [{ notifyNo: "IB001", bidName: "Goi 1", ignored: "drop" }]
  };

  assert.deepEqual(buildContractListSourceRecords(input, [], seen), []);
  assert.deepEqual(buildContractListSourceRecords(input, [
    { id: "contract-1", contractCode: "HD001", contractName: "Hop dong 1" },
    { id: "contract-1", contractCode: "HD001-dup" },
    { contractCode: "missing-id" }
  ], seen), [{
    notifyNo: "IB001",
    sourceRecords: [{ notifyNo: "IB001", bidName: "Goi 1" }],
    listContract: {
      id: "contract-1",
      contractCode: "HD001",
      contractName: "Hop dong 1"
    }
  }]);
});

test("writes Contract PO source as metadata and record NDJSON rows", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-contract-po-source-"));
  const outputFile = join(root, "contract-source.ndjson");

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  await writeContractPoSourceFile(outputFile, {
    generatedAt: "2026-06-16T00:00:00.000Z",
    sourceMode: "filtered-list-discovery",
    sourceFile: "filtered.ndjson",
    stats: { records: 1 },
    records: [{ notifyNo: "IB001" }],
    listRows: [{ notifyNo: "IB001", contracts: [] }]
  });

  const rows = (await fs.readFile(outputFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));

  assert.deepEqual(rows.map((row) => row.rowType), ["metadata", "record", "listRow"]);
  assert.equal(rows[0].recordCount, 1);
  assert.equal(rows[0].listRowCount, 1);
  assert.equal(rows[1].record.notifyNo, "IB001");
});

test("builds clean Contract PO rows without raw oversized fields", () => {
  const row = buildContractPoExtractedRow({
    filePath: "detail.gz",
    skipped: false,
    bytes: 123,
    listEntry: {
      notifyNo: "IB2600187201",
      sourceRecords: [
        {
          notifyNo: "IB2600187201",
          contractCode: "HD001",
          winningCode: ["NT001"],
          winningContractorName: ["Nha thau"],
          bidName: ["Ten goi"],
          ignored: "drop"
        }
      ],
      listContract: {
        id: "contract-id",
        contractCode: "HD001",
        contractName: "Hop dong list",
        lotResultDTO: "drop"
      }
    },
    detail: {
      contract: {
        id: "contract-id",
        notifyNo: "IB2600187201",
        contractCode: "HD001",
        contractName: "Hop dong detail",
        ctName: "Hop dong alias",
        priceAfter: 110,
        ctPriceAfter: 111,
        lotResultDTO: "large raw payload"
      }
    }
  });

  assert.equal(row.contractId, "contract-id");
  assert.equal(row.detail.contract.contractName, "Hop dong detail");
  assert.equal(row.detail.contract.ctName, "Hop dong alias");
  assert.equal(row.detail.contract.priceAfter, 110);
  assert.equal(row.detail.contract.ctPriceAfter, 111);
  assert.equal(row.detail.contract.lotResultDTO, undefined);
  assert.equal(row.listContract.lotResultDTO, undefined);
  assert.deepEqual(row.sourceRecords[0], {
    notifyNo: "IB2600187201",
    bidName: ["Ten goi"],
    contractCode: "HD001",
    winningCode: ["NT001"],
    winningContractorName: ["Nha thau"]
  });
});

test("normalizes Contract PO list rows to clean summary fields", () => {
  const rows = normalizeContractPoListRows([
    {
      notifyNo: "IB2600187201",
      sourceRecords: [{ notifyNo: "IB2600187201", winningCode: ["NT001"], ignored: "drop" }],
      filePath: "list.gz",
      skipped: true,
      contracts: [{
        id: "contract-id",
        contractCode: "HD001",
        ctName: "Hop dong search",
        ctPriceAfter: 110,
        lotResultDTO: "drop"
      }]
    }
  ]);

  assert.deepEqual(rows, [{
    notifyNo: "IB2600187201",
    sourceRecords: [{ notifyNo: "IB2600187201", winningCode: ["NT001"] }],
    filePath: "list.gz",
    skipped: true,
    contracts: [{
      id: "contract-id",
      contractCode: "HD001",
      ctName: "Hop dong search",
      ctPriceAfter: 110
    }]
  }]);
});
