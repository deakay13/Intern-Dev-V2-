import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveProcurementGroups } from "../src/db/procurementCrawlSource.js";
import { mapProcurementCrawlGroupToTables } from "../src/db/procurementDbMapper.js";

test("maps detail JSON into procurement DB table buckets", () => {
  const metadataRecords = [{
    id: "notify-1",
    notifyId: "notify-1",
    notifyNo: "IB001",
    bidForm: "CGTTRG",
    statusForNotify: "CNTTT"
  }];
  const detailRecords = [{
    notifyId: "notify-1",
    notifyNo: "IB001",
    bidId: "bid-1",
    bidNo: "BP001",
    bidName: "Goi thau mau",
    originalPublicDate: "2026-06-03T08:00:00",
    planNo: "PL001",
    planName: "Ke hoach mau",
    projectName: "Du an mau",
    planType: "TX",
    processApply: "LDT",
    capitalDetail: "Ngan sach",
    investField: "HH",
    bidForm: "CGTTRG",
    contractType: "DGCD",
    isInternet: 1,
    bidPrice: 1000,
    bidPriceUnit: "VND",
    isDomestic: 1,
    bidMode: "1_MTHS",
    cperiod: 30,
    cperiodUnit: "D",
    isMultiLot: 1,
    bidCloseDate: "2026-06-04T08:00:00",
    bidOpenDate: "2026-06-04T09:00:00",
    bidValidityPeriod: 90,
    bidValidityPeriodUnit: "D",
    guaranteeValue: 10,
    guaranteeForm: "Bao lanh",
    decisionNo: "QD001",
    approvalStatus: "01",
    decisionDate: "2026-06-05T08:00:00",
    decisionAgency: "Co quan",
    decisionFileId: "file-1",
    decisionFileName: "qd.pdf",
    investorCode: "INV001",
    investorName: "Chu dau tu",
    procuringEntityCode: "BMT001",
    procuringEntityName: "Ben moi thau",
    contractCode: "HD001",
    contractSignDate: "2026-06-06T08:00:00",
    status: "ACTIVE",
    contractName: "Hop dong mau",
    timeBidding: "30 ngay",
    contractPeriodText: "Tu 2026 den 2027",
    contractEffectiveDate: "2026-06-07T08:00:00",
    priceBefore: 100,
    vatPrice: 10,
    priceAfter: 110,
    bidDetail: {
      bidLocation: [{ districtName: "Quan A", provName: "Tinh B", wardName: "Phuong C" }]
    },
    lotDTOList: [{ lotNo: "LOT001", lotName: "Lo 1", lotEstimatePrice: 500 }],
    contractorsResult: [{
      contractorCode: "NT001",
      contractorName: "Nha thau",
      bidPrice: 900,
      bidFinalPrice: 850,
      winningPrice: 850,
      reofferDate: "2026-06-06T08:00:00",
      reofferTimes: 2,
      formCode: "FORM001",
      formValue: JSON.stringify({
        Table: [{
          id: 1,
          name: "Hang hoa",
          code: "HH001",
          brand: "Brand",
          manufactureYear: "2026",
          goodsOrigin: "VN",
          manufacture: "NSX",
          specification: "Thong so",
          uom: "Cai",
          qty: 2,
          unitPrice: 100,
          totalPrice: 200,
          earliestDeliveryDate: "2026-06-07T08:00:00",
          laterDeliveryDate: "2026-06-08T08:00:00",
          projectPlace: "Kho",
          otherRequirement: "Khong"
        }]
      })
    }]
  }];

  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: "detail",
    metadataRecords,
    detailRecords
  });

  assert.equal(mapped.sourceCounts.recordsMapped, 1);
  assert.equal(mapped.tables.ThongTinGoiThau[0].goiThauId, "bid-1");
  assert.equal(mapped.tables.ThongTinGoiThau[0].TrangThaiThongBao, "CNTTT");
  assert.equal(mapped.tables.ThongBaoMoiThau[0].tbmtId, "notify-1");
  assert.equal(mapped.tables.ThongTinChung[0].ttChungId, 1);
  assert.equal(mapped.tables.ThongTinCoBan[0].MaTBMT, "IB001");
  assert.equal(mapped.tables.ThongTinChungKHLCNT[0].MaKLCNT, "PL001");
  assert.equal(mapped.tables.ThongTinDuThau[0].SoTienBaoDam, 10);
  assert.equal(mapped.tables.ThongTinQuyetDinhPheDuyet[0].SoQuyetDinhPD, "QD001");
  assert.equal(mapped.tables.KetQuaLuaChonNhaThau[0].TrangThaiPD, "01");
  assert.equal(mapped.tables.KetQuaLuaChonNhaThau[0].DonGiaTrungThau, 100);
  assert.equal(mapped.tables.KetQuaLuaChonNhaThau[0].ThanhTien, 200);
  assert.equal(mapped.tables.DiaDiem[0].TenQuanHuyen, "Quan A");
  assert.equal(mapped.tables.LoThau[0].MaPhan, "LOT001");
  assert.equal(mapped.tables.ThongTinChaoGia[0].GiaDuToanPhanLo, 500);
  assert.equal(mapped.tables.KetQuaChaoGiaTrucTuyen[0].GiaDuThauCuoiCung, 850);
  assert.equal(mapped.tables.ThongTinHangHoa[0].TenHangHoa, "Hang hoa");
  assert.equal(mapped.tables.ChuDauTu[0].MaChuDauTu, "INV001");
  assert.equal(mapped.tables.BenMoiThau[0].MaBenMoiThau, "BMT001");
  assert.equal(mapped.tables.NhaThau[0].MaDinhDanh, "NT001");
  assert.equal(mapped.tables.ThongTinChuYeuHopDong[0].SoHieuHopDong, "HD001");
  assert.equal(mapped.tables.ThongTinChuYeuHopDong[0].TrangThaihopDong, "ACTIVE");
  assert.equal(mapped.tables.ThongTinChiTietHopDong[0].hopDongId, 1);
  assert.equal(mapped.tables.ThongTinChiTietHopDong[0].TenHopDong, "Hop dong mau");
  assert.equal(mapped.tables.ThongTinChiTietHopDong[0]["GiaSauThue_VNĐ"], 110);
  assert.deepEqual(mapped.unmappedTables, []);
});

test("resolves procurement crawl group selection", () => {
  assert.deepEqual(resolveProcurementGroups(), ["ttc-vk-adb"]);
  assert.deepEqual(resolveProcurementGroups("ttc-vk-adb"), ["ttc-vk-adb"]);
  assert.deepEqual(resolveProcurementGroups("detail"), ["detail"]);
  assert.deepEqual(resolveProcurementGroups("all"), ["ttc-ldt", "ttc-vk-adb", "detail"]);
  assert.throws(() => resolveProcurementGroups("unknown"), /Unsupported procurement group/);
});

test("maps missing, null, and blank source values with distinct markers", () => {
  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: "ttc-vk-adb",
    metadataRecords: [{
      id: "notify-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "KHAC"
    }],
    detailRecords: [{
      bidoNotifyContractorP: {
        id: "notify-1",
        notifyNo: "IB001",
        bidId: "bid-1",
        bidNo: "BP001",
        bidName: "Goi thau KHAC",
        originalPublicDate: "2026-06-03T08:00:00",
        planNo: "PL001",
        planName: "Ke hoach KHAC",
        pName: "Du an KHAC",
        planType: "KHAC",
        processApply: "KHAC",
        capitalDetail: " ",
        investField: "HON_HOP",
        bidForm: "KHAC",
        isInternet: 0,
        bidEstimatePrice: null,
        bidPrice: 1000,
        bidPriceUnit: "VND",
        isDomestic: 1,
        bidMode: "1_MTHS",
        isMultiLot: 0,
        bidCloseDate: "2026-06-04T08:00:00",
        bidOpenDate: "2026-06-04T09:00:00",
        bidValidityPeriod: 90,
        bidValidityPeriodUnit: "D",
        bidGuaranteeValue: null,
        bidGuaranteeForm: null,
        investorCode: "INV001",
        investorName: "Chu dau tu",
        procuringEntityCode: "BMT001",
        procuringEntityName: "Ben moi thau",
        lotDTOList: [{ lotNo: "LOT001", lotName: "Lo 1", lotEstimatePrice: 500 }]
      },
      bidpPlanDetail: {
        ctype: "TG",
        cperiod: 12,
        cperiodUnit: "M"
      },
      lsBidpBidLocationDTO: [{
        districtName: "Quan A",
        provName: "Tinh B",
        wardName: null
      }]
    }]
  });

  const goiThau = mapped.tables.ThongTinGoiThau[0];
  const duThau = mapped.tables.ThongTinDuThau[0];
  const diaDiem = mapped.tables.DiaDiem[0];
  const hoSo = mapped.tables.HoSoMoiThau[0];
  const nhaThau = mapped.tables.NhaThau[0];
  const chaoGiaTrucTuyen = mapped.tables.KetQuaChaoGiaTrucTuyen[0];
  const hangHoa = mapped.tables.ThongTinHangHoa[0];
  const hopDong = mapped.tables.ThongTinChuYeuHopDong[0];
  const chiTietHopDong = mapped.tables.ThongTinChiTietHopDong[0];

  assert.equal(goiThau.ChiTietNguonVon, "");
  assert.equal(goiThau.GiaDuToanGT, null);
  assert.equal(goiThau.DonViGiaDuToanGT, "Không có dữ liệu");
  assert.equal(goiThau.GiaGTDD, "Không có dữ liệu");
  assert.equal(goiThau.LoaiHopDong, "TG");
  assert.equal(goiThau.ThoiGianThucHienGT, 12);
  assert.equal(goiThau.DonViThoiGianThucHienGT, "M");
  assert.equal(goiThau.nhaThauId, 1);
  assert.equal(duThau.SoTienBaoDam, null);
  assert.equal(duThau.HinhThucBaoDam, null);
  assert.equal(diaDiem.TenPhuongXa, null);
  assert.equal(hoSo.Phan2YeuCauKyThuat, "Không có dữ liệu");
  assert.equal(hoSo.MauDuLieu, "Không có dữ liệu");
  assert.equal(hoSo.FileTaiLieu, "Không có dữ liệu");
  assert.equal(nhaThau.nhaThauId, 1);
  assert.equal(nhaThau.MaDinhDanh, "Không có dữ liệu");
  assert.equal(nhaThau.TenNhaThau, "Không có dữ liệu");
  assert.equal(chaoGiaTrucTuyen.goiThauId, "bid-1");
  assert.equal(chaoGiaTrucTuyen.GiaDuThau, "Không có dữ liệu");
  assert.equal(hangHoa.ttChungId, 1);
  assert.equal(hangHoa.TenHangHoa, "Không có dữ liệu");
  assert.equal(hopDong.goiThauId, "bid-1");
  assert.equal(hopDong.SoHieuHopDong, "Không có dữ liệu");
  assert.equal(hopDong.NgayKiHopDong, "Không có dữ liệu");
  assert.equal(hopDong.TrangThaihopDong, "Không có dữ liệu");
  assert.equal(chiTietHopDong.hopDongId, 1);
  assert.equal(chiTietHopDong.TenHopDong, "Không có dữ liệu");
});

test("uses smart-search metadata as fallback when detail lacks mapped values", () => {
  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: "ttc-ldt",
    metadataRecords: [{
      id: "notify-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "CHCT",
      bidCloseDate: "2026-06-04T08:00:00",
      bidOpenDate: "2026-06-04T09:00:00",
      bidPrice: 1000,
      contractorName: ["Nha thau tu smart"],
      locations: [{ districtName: "Quan smart", provName: "Tinh smart" }]
    }],
    detailRecords: [{
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidId: "bid-1"
    }]
  });

  assert.equal(mapped.tables.ThongTinDuThau[0].ThoiDiemDongThau, "2026-06-04T08:00:00");
  assert.equal(mapped.tables.ThongTinDuThau[0].ThoiDiemMoThau, "2026-06-04T09:00:00");
  assert.deepEqual(mapped.tables.NhaThau[0].TenNhaThau, ["Nha thau tu smart"]);
  assert.equal(mapped.tables.DiaDiem[0].TenQuanHuyen, "Quan smart");
  assert.equal(mapped.tables.DiaDiem[0].TenTinhThanh, "Tinh smart");
  assert.equal(mapped.tables.KetQuaChaoGiaTrucTuyen[0].GiaDuThau, 1000);
});

test("prefers detail values over smart-search metadata fallback", () => {
  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: "ttc-ldt",
    metadataRecords: [{
      id: "notify-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "CHCT",
      bidCloseDate: "2026-06-04T08:00:00",
      bidPrice: 1000,
      contractorName: ["Nha thau tu smart"]
    }],
    detailRecords: [{
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidId: "bid-1",
      bidCloseDate: "2026-06-05T08:00:00",
      bidPrice: 2000,
      contractorsResult: [{
        contractorCode: "NT001",
        contractorName: "Nha thau tu detail",
        bidPrice: 1900,
        reofferDate: "2026-06-06T08:00:00"
      }]
    }]
  });

  assert.equal(mapped.tables.ThongTinDuThau[0].ThoiDiemDongThau, "2026-06-05T08:00:00");
  assert.equal(mapped.tables.ThongTinGoiThau[0].GiaGT, 2000);
  assert.equal(mapped.tables.NhaThau[0].TenNhaThau, "Nha thau tu detail");
  assert.equal(mapped.tables.KetQuaChaoGiaTrucTuyen[0].GiaDuThau, 1900);
});

test("prefers contractor-result values for contractor result tables only", () => {
  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: "ttc-ldt",
    metadataRecords: [{
      id: "notify-1",
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidForm: "CHCT",
      bidPrice: 1000,
      contractorName: ["Nha thau tu smart"]
    }],
    detailRecords: [{
      notifyId: "notify-1",
      notifyNo: "IB001",
      bidId: "bid-1",
      bidPrice: 2000,
      contractorsResult: [{
        contractorCode: "NT001",
        contractorName: "Nha thau tu detail",
        bidPrice: 1900,
        bidFinalPrice: 1850,
        unitPrice: 100,
        totalPrice: 200,
        reofferDate: "2026-06-06T08:00:00"
      }]
    }],
    contractorResultRecords: [{
      sourceRecord: {
        id: "notify-1",
        notifyId: "notify-1",
        notifyNo: "IB001",
        bidForm: "CHCT"
      },
      contractorResult: {
        unitPrice: 80,
        totalPrice: 160,
        contractorsResult: [{
          contractorCode: "NT999",
          contractorName: "Nha thau tu contractor-result",
          bidPrice: 1800,
          bidFinalPrice: 1700,
          winningPrice: 1700,
          reofferDate: "2026-06-07T08:00:00",
          reofferTimes: 3
        }]
      }
    }]
  });

  assert.equal(mapped.tables.ThongTinGoiThau[0].GiaGT, 2000);
  assert.equal(mapped.tables.NhaThau[0].MaDinhDanh, "NT999");
  assert.equal(mapped.tables.NhaThau[0].TenNhaThau, "Nha thau tu contractor-result");
  assert.equal(mapped.tables.KetQuaChaoGiaTrucTuyen[0].GiaDuThau, 1800);
  assert.equal(mapped.tables.KetQuaChaoGiaTrucTuyen[0].GiaDuThauCuoiCung, 1700);
  assert.equal(mapped.tables.KetQuaChaoGiaTrucTuyen[0].SoLanChaoGia, 3);
  assert.equal(mapped.tables.KetQuaLuaChonNhaThau[0].DonGiaTrungThau, 80);
  assert.equal(mapped.tables.KetQuaLuaChonNhaThau[0].ThanhTien, 160);
  assert.equal(mapped.sourceCounts.contractorResult, 1);
});

test("uses stable fallback keys when identifier fields are missing", () => {
  const mapped = mapProcurementCrawlGroupToTables({
    sourceGroup: "ttc-ldt",
    metadataRecords: [{}],
    detailRecords: [{}]
  });

  assert.equal(mapped.tables.ThongTinGoiThau[0].goiThauId, "ttc-ldt:goi-thau:1");
  assert.equal(mapped.tables.ThongBaoMoiThau[0].tbmtId, "ttc-ldt:tbmt:1");
  assert.equal(mapped.tables.ThongTinChung[0].tbmtId, "ttc-ldt:tbmt:1");
});
