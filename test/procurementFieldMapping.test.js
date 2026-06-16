import assert from "node:assert/strict";
import { test } from "node:test";
import { procurementFieldMappings } from "../src/db/procurementFieldMapping.js";

test("procurement field mappings match the requested business tables", () => {
  const mappings = procurementFieldMappings();

  assert.deepEqual(mappings.ThongTinCoBan, [
    { sourceFields: ["notifyNo"], column: "MaTBMT" },
    { sourceFields: ["originalPublicDate"], column: "NgayDangTaiThau" }
  ]);

  assert.deepEqual(mappings.ThongTinChungKHLCNT, [
    { sourceFields: ["planNo"], column: "MaKLCNT" },
    { sourceFields: ["planName"], column: "TenKHLCNT" },
    { sourceFields: ["projectName", "pName"], column: "TenDuAn" },
    { sourceFields: ["planType"], column: "LoaiKeHoach" }
  ]);

  assert.deepEqual(mappings.DiaDiem, [
    { sourceFields: ["districtName"], column: "TenQuanHuyen" },
    { sourceFields: ["provName"], column: "TenTinhThanh" },
    { sourceFields: ["wardName"], column: "TenPhuongXa" }
  ]);

  assert.deepEqual(mappings.ThongTinGoiThau, [
    { sourceFields: ["processApply"], column: "QuyTrinhApDung" },
    { sourceFields: ["bidNo"], column: "MaGoiThau" },
    { sourceFields: ["bidName"], column: "TenGoiThau" },
    { sourceFields: ["capitalDetail"], column: "ChiTietNguonVon" },
    { sourceFields: ["investField"], column: "LinhVucDauThau" },
    { sourceFields: ["statusForNotify"], column: "TrangThaiThongBao" },
    { sourceFields: ["bidForm"], column: "HinhThucLCNT" },
    { sourceFields: ["contractType", "ctype"], column: "LoaiHopDong" },
    { sourceFields: ["bidEstimatePrice"], column: "GiaDuToanGT" },
    { sourceFields: ["bidEstimatePriceUnit"], column: "DonViGiaDuToanGT" },
    { sourceFields: ["bidPrice"], column: "GiaGT" },
    { sourceFields: ["bidPriceUnit"], column: "DonViGiaThau" },
    { sourceFields: ["investTotal"], column: "GiaGTDD" },
    { sourceFields: ["investTotalUnit"], column: "DonViGiaGTDD" },
    { sourceFields: ["isDomestic"], column: "TrongNuocHoacNgoaiNuoc" },
    { sourceFields: ["bidMode"], column: "PhuongThucLCNT" },
    { sourceFields: ["contractPeriod", "cperiod"], column: "ThoiGianThucHienGT" },
    { sourceFields: ["contractPeriodUnit", "cperiodUnit"], column: "DonViThoiGianThucHienGT" },
    { sourceFields: ["isMultiLot", "bidoBidStatusDTO.isMultiLot"], column: "GTCoNhieuPhanLo" }
  ]);

  assert.deepEqual(mappings.ThongTinDuThau, [
    { sourceFields: ["bidCloseDate"], column: "ThoiDiemDongThau" },
    { sourceFields: ["bidOpenDate"], column: "ThoiDiemMoThau" },
    { sourceFields: ["bidValidityPeriod"], column: "HieuLucHSMT" },
    { sourceFields: ["bidValidityPeriodUnit"], column: "DonViHieuLucHSMT" },
    { sourceFields: ["guaranteeValue", "bidGuaranteeValue"], column: "SoTienBaoDam" },
    { sourceFields: ["guaranteeForm", "bidGuaranteeForm"], column: "HinhThucBaoDam" },
    { sourceFields: ["isInternet"], column: "HinhThucDT" }
  ]);

  assert.deepEqual(mappings.ThongTinChaoGia, [
    { sourceFields: ["reofferOpenDate"], column: "ThoiDiemBDCG" },
    { sourceFields: ["reofferCloseDate"], column: "ThoiDiemKTCG" },
    { sourceFields: ["lotEstimatePrice"], column: "GiaDuToanPhanLo" },
    { sourceFields: ["priceInit"], column: "GiaTranVND" },
    { sourceFields: ["priceStep"], column: "BuocGiaVND" }
  ]);

  assert.deepEqual(mappings.KetQuaChaoGiaTrucTuyen, [
    { sourceFields: ["reofferPrice", "bidPrice"], column: "GiaDuThau" },
    { sourceFields: ["reofferPriceFinal", "bidFinalPrice", "winningPrice"], column: "GiaDuThauCuoiCung" },
    { sourceFields: ["reofferDate"], column: "ThoiGianChaoGiaCuoiCung" },
    { sourceFields: ["times", "reofferTimes"], column: "SoLanChaoGia" }
  ]);

  assert.deepEqual(mappings.KetQuaLuaChonNhaThau, [
    { sourceFields: ["decisionDate"], column: "NgayPD" },
    { sourceFields: ["approvalStatus"], column: "TrangThaiPD" },
    { sourceFields: ["unitPrice"], column: "DonGiaTrungThau" },
    { sourceFields: ["totalPrice"], column: "ThanhTien" }
  ]);

  assert.deepEqual(mappings.LoThau, [
    { sourceFields: ["lotNo"], column: "MaPhan" },
    { sourceFields: ["lotName"], column: "TenPhan" }
  ]);

  assert.deepEqual(mappings.ThongTinHangHoa, [
    { sourceFields: ["name"], column: "TenHangHoa" },
    { sourceFields: ["code"], column: "KyMaHieu" },
    { sourceFields: ["brand"], column: "NhanHieu" },
    { sourceFields: ["manufactureYear"], column: "NamSanXuat" },
    { sourceFields: ["goodsOrigin"], column: "XuatXu" },
    { sourceFields: ["manufacture"], column: "HangSanXuat" },
    { sourceFields: ["specification"], column: "ThongSoKyThuat" },
    { sourceFields: ["uom"], column: "DonViTinh" },
    { sourceFields: ["qty"], column: "KhoiLuong" },
    { sourceFields: ["earliestDeliveryDate"], column: "ThoiGianGiaoHangSomNhat" },
    { sourceFields: ["laterDeliveryDate"], column: "ThoiGianGiaoHangMuonNhat" },
    { sourceFields: ["projectPlace"], column: "DiaDiemGiaoHang" },
    { sourceFields: ["otherRequirement"], column: "YeuCauKhac" }
  ]);

  assert.deepEqual(mappings.ChuDauTu, [
    { sourceFields: ["investorCode"], column: "MaChuDauTu" },
    { sourceFields: ["investorName"], column: "TenChuDauTu" }
  ]);

  assert.deepEqual(mappings.BenMoiThau, [
    { sourceFields: ["procuringEntityCode"], column: "MaBenMoiThau" },
    { sourceFields: ["procuringEntityName"], column: "TenBenMoiThau" }
  ]);

  assert.deepEqual(mappings.NhaThau, [
    { sourceFields: ["contractorCode"], column: "MaDinhDanh" },
    { sourceFields: ["contractorName"], column: "TenNhaThau" }
  ]);

  assert.deepEqual(mappings.ThongTinChuYeuHopDong, [
    { sourceFields: ["contractCode"], column: "SoHieuHopDong" },
    { sourceFields: ["contractSignDate"], column: "NgayKiHopDong" },
    { sourceFields: ["status"], column: "TrangThaihopDong" }
  ]);

  assert.deepEqual(mappings.ThongTinChiTietHopDong, [
    { sourceFields: ["contractName"], column: "TenHopDong" },
    { sourceFields: ["contractType"], column: "LoaiHopDong" },
    { sourceFields: ["timeBidding"], column: "ThoiGianThucHienGoiThau" },
    { sourceFields: ["contractPeriodText"], column: "ThoiGianThucHienHopDong" },
    { sourceFields: ["contractEffectiveDate"], column: "NgayHopDongHieuLuc" },
    { sourceFields: ["priceBefore"], column: "GiaTruocThue_VNĐ" },
    { sourceFields: ["vatPrice"], column: "Thue_VNĐ" },
    { sourceFields: ["priceAfter"], column: "GiaSauThue_VNĐ" }
  ]);

  assert.deepEqual(mappings.HoSoMoiThau, [
    { sourceFields: ["chapterCode"], column: "Phan2YeuCauKyThuat" },
    { sourceFields: ["formCode"], column: "MauDuLieu" },
    { sourceFields: ["formValue"], column: "FileTaiLieu" }
  ]);

  assert.deepEqual(mappings.ThongTinQuyetDinhPheDuyet, [
    { sourceFields: ["decisionNo"], column: "SoQuyetDinhPD" },
    { sourceFields: ["decisionAgency"], column: "CoQuanBanHanhQD" },
    { sourceFields: ["decisionFileId"], column: "MaFile" },
    { sourceFields: ["decisionFileName"], column: "TenFile" }
  ]);
});

test("procurement field mappings return defensive copies", () => {
  const mappings = procurementFieldMappings();
  mappings.ThongTinCoBan[0].sourceFields.push("mutated");

  assert.deepEqual(procurementFieldMappings().ThongTinCoBan[0].sourceFields, ["notifyNo"]);
});
