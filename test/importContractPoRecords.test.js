import assert from "node:assert/strict";
import { test } from "node:test";
import { mapContractPoRawRowsToCleanRows } from "../src/db/contractPoCrawlMapper.js";
import { mapContractPoRecord } from "../src/db/importContractPoRecords.js";
import { quoteSqlIdentifier } from "../src/db/sqlIdentifiers.js";

test("maps contract PO records with missing, null, and blank value rules", () => {
  const mapped = mapContractPoRecord({
    contractId: "contract-1",
    listContract: {
      bidId: "bid-1",
      bidName: "Goi thau tu list",
      investorCode: "INV001"
    },
    detail: {
      contract: {
        id: "contract-1",
        contractCode: "HD001",
        contractName: null,
        contractType: "TG",
        timeBidding: "",
        contractEffectiveDate: "2026-06-01T00:00:00",
        priceBefore: 100,
        vatPrice: 10,
        priceAfter: 110,
        status: "IS_PUBLISH"
      }
    }
  });

  assert.equal(mapped.goiThauId, "bid-1");
  assert.equal(mapped.chuDauTu.MaChuDauTu, "INV001");
  assert.equal(mapped.goiThau.MaGoiThau, "Không có dữ liệu");
  assert.equal(mapped.goiThau.TenGoiThau, "Goi thau tu list");
  assert.equal(mapped.hopDong.SoHieuHopDong, "HD001");
  assert.equal(mapped.hopDong.NgayKiHopDong, "Không có dữ liệu");
  assert.equal(mapped.chiTietHopDong.TenHopDong, null);
  assert.equal(mapped.chiTietHopDong.ThoiGianThucHienGoiThau, "");
  assert.equal(mapped.chiTietHopDong.GiaSauThue_VNĐ, 110);
});

test("quotes SQL identifiers that contain Vietnamese letters", () => {
  assert.equal(quoteSqlIdentifier("GiaSauThue_VNĐ"), "[GiaSauThue_VNĐ]");
  assert.throws(() => quoteSqlIdentifier("GiaSauThue_VNĐ;DROP"), /must contain only/);
});

test("maps Contract PO aliases kept from smart-search into database fields", () => {
  const mapped = mapContractPoRecord({
    contractId: "contract-1",
    sourceRecords: [{
      bidId: "bid-1",
      winningCode: ["NT001"],
      winningContractorName: ["Nha thau smart"],
      statusForNotify: "CNTTT",
      ctName: "Hop dong smart",
      ctPriceAfter: 220
    }],
    detail: {
      contract: {
        id: "contract-1",
        contractCode: "HD001",
        contractType: "TG"
      }
    }
  });

  assert.deepEqual(mapped.nhaThau.MaDinhDanh, ["NT001"]);
  assert.deepEqual(mapped.nhaThau.TenNhaThau, ["Nha thau smart"]);
  assert.equal(mapped.goiThau.TrangThaiThongBao, "CNTTT");
  assert.equal(mapped.chiTietHopDong.TenHopDong, "Hop dong smart");
  assert.equal(mapped.chiTietHopDong.GiaSauThue_VNĐ, 220);
});

test("maps Contract PO raw rows into clean rows before database import", () => {
  const [clean] = mapContractPoRawRowsToCleanRows([{
    notifyNo: "IB001",
    sourceRecords: [{ notifyNo: "IB001", winningCode: ["NT001"], ignored: "drop" }],
    listContract: { id: "contract-1", contractCode: "HD001", ctName: "Hop dong list" },
    filePath: "contract-1.gz",
    skipped: true,
    detail: {
      contract: {
        id: "contract-1",
        notifyNo: "IB001",
        contractCode: "HD001",
        contractName: "Hop dong detail",
        priceAfter: 110,
        lotResultDTO: "raw-large"
      }
    }
  }]);

  assert.equal(clean.contractId, "contract-1");
  assert.equal(clean.detail.contract.contractName, "Hop dong detail");
  assert.equal(clean.detail.contract.priceAfter, 110);
  assert.equal(clean.detail.contract.lotResultDTO, undefined);
  assert.deepEqual(clean.sourceRecords[0], {
    notifyNo: "IB001",
    winningCode: ["NT001"]
  });
});

test("maps failed Contract PO raw rows without trying to extract detail", () => {
  const [clean] = mapContractPoRawRowsToCleanRows([{
    notifyNo: "IB002",
    listContract: { id: "contract-2" },
    filePath: "contract-2.gz",
    skipped: true,
    failed: true,
    error: { message: "download failed" }
  }]);

  assert.deepEqual(clean, {
    contractId: "contract-2",
    notifyNo: "IB002",
    sourceNotifyNo: "IB002",
    sourceRecords: [],
    listContract: { id: "contract-2" },
    filePath: "contract-2.gz",
    skipped: true,
    bytes: 0,
    failed: true,
    error: { message: "download failed" },
    detail: null
  });
});

test("rejects non-array Contract PO raw rows", () => {
  assert.throws(() => mapContractPoRawRowsToCleanRows({}), /must be an array/);
});
