import { DB_CONFIG } from "../config/appConfig.js";
import { quoteSqlIdentifier, quoteSqlPath } from "./sqlIdentifiers.js";

const TABLES = {
  diaDiem: "DiaDiem",
  hoSoMoiThau: "HoSoMoiThau",
  ketQuaChaoGiaTrucTuyen: "KetQuaChaoGiaTrucTuyen",
  ketQuaLuaChonNhaThau: "KetQuaLuaChonNhaThau",
  loThau: "LoThau",
  thongBaoMoiThau: "ThongBaoMoiThau",
  thongTinChaoGia: "ThongTinChaoGia",
  thongTinChung: "ThongTinChung",
  thongTinChungKhlcnt: "ThongTinChungKHLCNT",
  thongTinChiTietHopDong: "ThongTinChiTietHopDong",
  thongTinChuYeuHopDong: "ThongTinChuYeuHopDong",
  thongTinCoBan: "ThongTinCoBan",
  thongTinDuThau: "ThongTinDuThau",
  thongTinGoiThau: "ThongTinGoiThau",
  thongTinHangHoa: "ThongTinHangHoa",
  thongTinQuyetDinhPheDuyet: "ThongTinQuyetDinhPheDuyet",
  chuDauTu: "ChuDauTu",
  benMoiThau: "BenMoiThau",
  nhaThau: "NhaThau",
  pipelineRunLog: "PipelineRunLog",
  pipelineStepLog: "PipelineStepLog",
  pipelineLogCleanup: "PipelineLogCleanup"
};

const TABLE_DEFINITIONS = [
  {
    table: TABLES.diaDiem,
    lines: [
      "[diaDiemId] INT IDENTITY(1,1) NOT NULL",
      "[goiThauId] VARCHAR(50) NOT NULL",
      "[TenQuanHuyen] NVARCHAR(150) NULL",
      "[TenTinhThanh] NVARCHAR(100) NULL",
      "[TenPhuongXa] NVARCHAR(150) NULL",
      "CONSTRAINT PK_DiaDiem PRIMARY KEY CLUSTERED ([diaDiemId] ASC)"
    ]
  },
  {
    table: TABLES.hoSoMoiThau,
    lines: [
      "[hsmtId] INT IDENTITY(1,1) NOT NULL",
      "[tbmtId] VARCHAR(50) NULL",
      "[Phan2YeuCauKyThuat] NVARCHAR(MAX) NULL",
      "[MauDuLieu] NVARCHAR(MAX) NULL",
      "[FileTaiLieu] NVARCHAR(MAX) NULL",
      "CONSTRAINT PK_HoSoMoiThau PRIMARY KEY CLUSTERED ([hsmtId] ASC)",
      "CONSTRAINT UQ_HoSoMoiThau_tbmtId UNIQUE NONCLUSTERED ([tbmtId] ASC)"
    ]
  },
  {
    table: TABLES.ketQuaChaoGiaTrucTuyen,
    lines: [
      "[kqChaoGiaId] INT IDENTITY(1,1) NOT NULL",
      "[goiThauId] VARCHAR(50) NULL",
      "[GiaDuThau] DECIMAL(18,2) NULL",
      "[GiaDuThauCuoiCung] DECIMAL(18,2) NULL",
      "[ThoiGianChaoGiaCuoiCung] DATETIME NULL",
      "[SoLanChaoGia] INT NULL",
      "CONSTRAINT PK_KetQuaChaoGiaTrucTuyen PRIMARY KEY CLUSTERED ([kqChaoGiaId] ASC)"
    ]
  },
  {
    table: TABLES.ketQuaLuaChonNhaThau,
    lines: [
      "[kqId] INT IDENTITY(1,1) NOT NULL",
      "[goiThauId] VARCHAR(50) NULL",
      "[NgayPD] DATETIME NULL",
      "[TrangThaiPD] NVARCHAR(50) NULL",
      "[DonGiaTrungThau] DECIMAL(18,2) NULL",
      "[ThanhTien] DECIMAL(18,2) NULL",
      "CONSTRAINT PK_KetQuaLuaChonNhaThau PRIMARY KEY CLUSTERED ([kqId] ASC)",
      "CONSTRAINT UQ_KetQuaLuaChonNhaThau_goiThauId UNIQUE NONCLUSTERED ([goiThauId] ASC)"
    ]
  },
  {
    table: TABLES.loThau,
    lines: [
      "[loThauId] INT IDENTITY(1,1) NOT NULL",
      "[MaPhan] NVARCHAR(50) NULL",
      "[TenPhan] NVARCHAR(MAX) NULL",
      "CONSTRAINT PK_LoThau PRIMARY KEY CLUSTERED ([loThauId] ASC)"
    ]
  },
  {
    table: TABLES.thongBaoMoiThau,
    lines: [
      "[tbmtId] VARCHAR(50) NOT NULL",
      "[goiThauId] VARCHAR(50) NULL",
      "CONSTRAINT PK_ThongBaoMoiThau PRIMARY KEY CLUSTERED ([tbmtId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinChaoGia,
    lines: [
      "[ttChaoGiaId] INT IDENTITY(1,1) NOT NULL",
      "[ttChungId] INT NULL",
      "[loThauId] INT NULL",
      "[ThoiDiemBDCG] DATETIME NULL",
      "[ThoiDiemKTCG] DATETIME NULL",
      "[GiaDuToanPhanLo] DECIMAL(18,2) NULL",
      "[GiaTranVND] DECIMAL(18,2) NULL",
      "[BuocGiaVND] DECIMAL(18,2) NULL",
      "CONSTRAINT PK_ThongTinChaoGia PRIMARY KEY CLUSTERED ([ttChaoGiaId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinChung,
    lines: [
      "[ttChungId] INT IDENTITY(1,1) NOT NULL",
      "[tbmtId] VARCHAR(50) NULL",
      "CONSTRAINT PK_ThongTinChung PRIMARY KEY CLUSTERED ([ttChungId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinChungKhlcnt,
    lines: [
      "[ttKhlcntId] INT IDENTITY(1,1) NOT NULL",
      "[ttChungId] INT NULL",
      "[MaKLCNT] NVARCHAR(50) NULL",
      "[TenKHLCNT] NVARCHAR(MAX) NULL",
      "[TenDuAn] NVARCHAR(MAX) NULL",
      "[LoaiKeHoach] NVARCHAR(100) NULL",
      "CONSTRAINT PK_ThongTinChungKHLCNT PRIMARY KEY CLUSTERED ([ttKhlcntId] ASC)",
      "CONSTRAINT UQ_ThongTinChungKHLCNT_ttChungId UNIQUE NONCLUSTERED ([ttChungId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinChuYeuHopDong,
    lines: [
      "[hopDongId] INT IDENTITY(1,1) NOT NULL",
      "[goiThauId] VARCHAR(50) NULL",
      "[SoHieuHopDong] NVARCHAR(100) NULL",
      "[NgayKiHopDong] DATETIME NULL",
      "[TrangThaihopDong] NVARCHAR(100) NULL",
      "CONSTRAINT PK_ThongTinChuYeuHopDong PRIMARY KEY CLUSTERED ([hopDongId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinChiTietHopDong,
    lines: [
      "[ctHopDongId] INT IDENTITY(1,1) NOT NULL",
      "[hopDongId] INT NULL",
      "[TenHopDong] NVARCHAR(MAX) NULL",
      "[LoaiHopDong] NVARCHAR(100) NULL",
      "[ThoiGianThucHienGoiThau] NVARCHAR(100) NULL",
      "[ThoiGianThucHienHopDong] NVARCHAR(MAX) NULL",
      "[NgayHopDongHieuLuc] DATETIME NULL",
      "[GiaTruocThue_VNĐ] DECIMAL(18,2) NULL",
      "[Thue_VNĐ] DECIMAL(18,2) NULL",
      "[GiaSauThue_VNĐ] DECIMAL(18,2) NULL",
      "CONSTRAINT PK_ThongTinChiTietHopDong PRIMARY KEY CLUSTERED ([ctHopDongId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinCoBan,
    lines: [
      "[ttcbId] INT IDENTITY(1,1) NOT NULL",
      "[ttChungId] INT NULL",
      "[MaTBMT] NVARCHAR(50) NULL",
      "[NgayDangTaiThau] DATETIME NULL",
      "CONSTRAINT PK_ThongTinCoBan PRIMARY KEY CLUSTERED ([ttcbId] ASC)",
      "CONSTRAINT UQ_ThongTinCoBan_ttChungId UNIQUE NONCLUSTERED ([ttChungId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinDuThau,
    lines: [
      "[ttdtId] INT IDENTITY(1,1) NOT NULL",
      "[ttChungId] INT NULL",
      "[ThoiDiemDongThau] DATETIME NULL",
      "[ThoiDiemMoThau] DATETIME NULL",
      "[HieuLucHSMT] NVARCHAR(100) NULL",
      "[DonViHieuLucHSMT] NVARCHAR(50) NULL",
      "[SoTienBaoDam] DECIMAL(18,2) NULL",
      "[HinhThucBaoDam] NVARCHAR(255) NULL",
      "[HinhThucDT] BIT NULL",
      "CONSTRAINT PK_ThongTinDuThau PRIMARY KEY CLUSTERED ([ttdtId] ASC)",
      "CONSTRAINT UQ_ThongTinDuThau_ttChungId UNIQUE NONCLUSTERED ([ttChungId] ASC)"
    ]
  },
  {
    table: TABLES.chuDauTu,
    lines: [
      "[chuDauTuId] INT IDENTITY(1,1) NOT NULL",
      "[MaChuDauTu] NVARCHAR(50) NULL",
      "[TenChuDauTu] NVARCHAR(500) NULL",
      "CONSTRAINT PK_ChuDauTu PRIMARY KEY CLUSTERED ([chuDauTuId] ASC)"
    ]
  },
  {
    table: TABLES.benMoiThau,
    lines: [
      "[benMoiThauId] INT IDENTITY(1,1) NOT NULL",
      "[MaBenMoiThau] NVARCHAR(50) NULL",
      "[TenBenMoiThau] NVARCHAR(500) NULL",
      "CONSTRAINT PK_BenMoiThau PRIMARY KEY CLUSTERED ([benMoiThauId] ASC)"
    ]
  },
  {
    table: TABLES.nhaThau,
    lines: [
      "[nhaThauId] INT IDENTITY(1,1) NOT NULL",
      "[MaDinhDanh] NVARCHAR(50) NULL",
      "[TenNhaThau] NVARCHAR(500) NULL",
      "CONSTRAINT PK_NhaThau PRIMARY KEY CLUSTERED ([nhaThauId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinGoiThau,
    lines: [
      "[goiThauId] VARCHAR(50) NOT NULL",
      "[chuDauTuId] INT NULL",
      "[benMoiThauId] INT NULL",
      "[nhaThauId] INT NULL",
      "[QuyTrinhApDung] NVARCHAR(255) NULL",
      "[MaGoiThau] NVARCHAR(50) NULL",
      "[TenGoiThau] NVARCHAR(MAX) NULL",
      "[ChiTietNguonVon] NVARCHAR(MAX) NULL",
      "[LinhVucDauThau] NVARCHAR(100) NULL",
      "[TrangThaiThongBao] NVARCHAR(50) NULL",
      "[HinhThucLCNT] NVARCHAR(255) NULL",
      "[LoaiHopDong] NVARCHAR(100) NULL",
      "[GiaDuToanGT] DECIMAL(18,2) NULL",
      "[DonViGiaDuToanGT] NVARCHAR(50) NULL",
      "[GiaGT] DECIMAL(18,2) NULL",
      "[DonViGiaThau] NVARCHAR(50) NULL",
      "[GiaGTDD] DECIMAL(18,2) NULL",
      "[DonViGiaGTDD] NVARCHAR(50) NULL",
      "[TrongNuocHoacNgoaiNuoc] BIT NULL",
      "[PhuongThucLCNT] NVARCHAR(100) NULL",
      "[ThoiGianThucHienGT] INT NULL",
      "[DonViThoiGianThucHienGT] NVARCHAR(50) NULL",
      "[GTCoNhieuPhanLo] BIT NULL",
      "CONSTRAINT PK_ThongTinGoiThau PRIMARY KEY CLUSTERED ([goiThauId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinHangHoa,
    textImage: true,
    lines: [
      "[hangHoaId] INT IDENTITY(1,1) NOT NULL",
      "[ttChungId] INT NULL",
      "[TenHangHoa] NVARCHAR(MAX) NULL",
      "[KyMaHieu] NVARCHAR(MAX) NULL",
      "[NhanHieu] NVARCHAR(MAX) NULL",
      "[NamSanXuat] NVARCHAR(MAX) NULL",
      "[XuatXu] NVARCHAR(MAX) NULL",
      "[HangSanXuat] NVARCHAR(MAX) NULL",
      "[ThongSoKyThuat] NVARCHAR(MAX) NULL",
      "[DonViTinh] NVARCHAR(100) NULL",
      "[KhoiLuong] DECIMAL(18,4) NULL",
      "[ThoiGianGiaoHangSomNhat] NVARCHAR(MAX) NULL",
      "[ThoiGianGiaoHangMuonNhat] NVARCHAR(MAX) NULL",
      "[DiaDiemGiaoHang] NVARCHAR(MAX) NULL",
      "[YeuCauKhac] NVARCHAR(MAX) NULL",
      "CONSTRAINT PK_ThongTinHangHoa PRIMARY KEY CLUSTERED ([hangHoaId] ASC)"
    ]
  },
  {
    table: TABLES.thongTinQuyetDinhPheDuyet,
    lines: [
      "[qdpdId] INT IDENTITY(1,1) NOT NULL",
      "[ttChungId] INT NULL",
      "[SoQuyetDinhPD] NVARCHAR(100) NULL",
      "[CoQuanBanHanhQD] NVARCHAR(255) NULL",
      "[MaFile] NVARCHAR(100) NULL",
      "[TenFile] NVARCHAR(255) NULL",
      "CONSTRAINT PK_ThongTinQuyetDinhPheDuyet PRIMARY KEY CLUSTERED ([qdpdId] ASC)",
      "CONSTRAINT UQ_ThongTinQuyetDinhPheDuyet_ttChungId UNIQUE NONCLUSTERED ([ttChungId] ASC)"
    ]
  },
  {
    table: TABLES.pipelineRunLog,
    lines: [
      "[runLogId] BIGINT IDENTITY(1,1) NOT NULL",
      "[runId] NVARCHAR(120) NULL",
      "[flowNumber] NVARCHAR(20) NULL",
      "[flowName] NVARCHAR(150) NULL",
      "[script] NVARCHAR(150) NULL",
      "[command] NVARCHAR(MAX) NULL",
      "[status] NVARCHAR(30) NOT NULL",
      "[logFile] NVARCHAR(MAX) NULL",
      "[startedAt] DATETIME2 NULL",
      "[finishedAt] DATETIME2 NULL",
      "[durationMs] BIGINT NULL",
      "[summaryJson] NVARCHAR(MAX) NULL",
      "[createdAt] DATETIME2 NOT NULL CONSTRAINT DF_PipelineRunLog_createdAt DEFAULT SYSUTCDATETIME()",
      "CONSTRAINT PK_PipelineRunLog PRIMARY KEY CLUSTERED ([runLogId] ASC)"
    ]
  },
  {
    table: TABLES.pipelineStepLog,
    lines: [
      "[stepLogId] BIGINT IDENTITY(1,1) NOT NULL",
      "[runLogId] BIGINT NULL",
      "[eventTime] DATETIME2 NOT NULL CONSTRAINT DF_PipelineStepLog_eventTime DEFAULT SYSUTCDATETIME()",
      "[level] NVARCHAR(20) NOT NULL",
      "[message] NVARCHAR(500) NOT NULL",
      "[detailJson] NVARCHAR(MAX) NULL",
      "[logFile] NVARCHAR(MAX) NULL",
      "CONSTRAINT PK_PipelineStepLog PRIMARY KEY CLUSTERED ([stepLogId] ASC)"
    ]
  },
  {
    table: TABLES.pipelineLogCleanup,
    lines: [
      "[cleanupId] BIGINT IDENTITY(1,1) NOT NULL",
      "[cleanupRunId] NVARCHAR(120) NULL",
      "[startedAt] DATETIME2 NULL",
      "[finishedAt] DATETIME2 NULL",
      "[retentionDays] INT NOT NULL",
      "[cutoffAt] DATETIME2 NOT NULL",
      "[deletedFileCount] INT NOT NULL CONSTRAINT DF_PipelineLogCleanup_deletedFileCount DEFAULT 0",
      "[deletedDbRunRows] INT NOT NULL CONSTRAINT DF_PipelineLogCleanup_deletedDbRunRows DEFAULT 0",
      "[deletedDbStepRows] INT NOT NULL CONSTRAINT DF_PipelineLogCleanup_deletedDbStepRows DEFAULT 0",
      "[deletedDbCleanupRows] INT NOT NULL CONSTRAINT DF_PipelineLogCleanup_deletedDbCleanupRows DEFAULT 0",
      "[status] NVARCHAR(30) NOT NULL",
      "[errorMessage] NVARCHAR(MAX) NULL",
      "[createdAt] DATETIME2 NOT NULL CONSTRAINT DF_PipelineLogCleanup_createdAt DEFAULT SYSUTCDATETIME()",
      "CONSTRAINT PK_PipelineLogCleanup PRIMARY KEY CLUSTERED ([cleanupId] ASC)"
    ]
  }
];

const FOREIGN_KEYS = [
  {
    name: "FK_DiaDiem_ThongTinGoiThau",
    table: TABLES.diaDiem,
    column: "goiThauId",
    references: { table: TABLES.thongTinGoiThau, column: "goiThauId" },
    onDeleteCascade: true
  },
  {
    name: "FK_HoSoMoiThau_ThongBaoMoiThau",
    table: TABLES.hoSoMoiThau,
    column: "tbmtId",
    references: { table: TABLES.thongBaoMoiThau, column: "tbmtId" },
    onDeleteCascade: true
  },
  {
    name: "FK_KetQuaChaoGiaTrucTuyen_ThongTinGoiThau",
    table: TABLES.ketQuaChaoGiaTrucTuyen,
    column: "goiThauId",
    references: { table: TABLES.thongTinGoiThau, column: "goiThauId" },
    onDeleteCascade: true
  },
  {
    name: "FK_KetQuaLuaChonNhaThau_ThongTinGoiThau",
    table: TABLES.ketQuaLuaChonNhaThau,
    column: "goiThauId",
    references: { table: TABLES.thongTinGoiThau, column: "goiThauId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongBaoMoiThau_ThongTinGoiThau",
    table: TABLES.thongBaoMoiThau,
    column: "goiThauId",
    references: { table: TABLES.thongTinGoiThau, column: "goiThauId" }
  },
  {
    name: "FK_ThongTinChaoGia_ThongTinChung",
    table: TABLES.thongTinChaoGia,
    column: "ttChungId",
    references: { table: TABLES.thongTinChung, column: "ttChungId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinChaoGia_LoThau",
    table: TABLES.thongTinChaoGia,
    column: "loThauId",
    references: { table: TABLES.loThau, column: "loThauId" }
  },
  {
    name: "FK_ThongTinChung_ThongBaoMoiThau",
    table: TABLES.thongTinChung,
    column: "tbmtId",
    references: { table: TABLES.thongBaoMoiThau, column: "tbmtId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinChungKHLCNT_ThongTinChung",
    table: TABLES.thongTinChungKhlcnt,
    column: "ttChungId",
    references: { table: TABLES.thongTinChung, column: "ttChungId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinChuYeuHopDong_ThongTinGoiThau",
    table: TABLES.thongTinChuYeuHopDong,
    column: "goiThauId",
    references: { table: TABLES.thongTinGoiThau, column: "goiThauId" }
  },
  {
    name: "FK_ThongTinChiTietHopDong_ThongTinChuYeuHopDong",
    table: TABLES.thongTinChiTietHopDong,
    column: "hopDongId",
    references: { table: TABLES.thongTinChuYeuHopDong, column: "hopDongId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinGoiThau_ChuDauTu",
    table: TABLES.thongTinGoiThau,
    column: "chuDauTuId",
    references: { table: TABLES.chuDauTu, column: "chuDauTuId" }
  },
  {
    name: "FK_ThongTinGoiThau_BenMoiThau",
    table: TABLES.thongTinGoiThau,
    column: "benMoiThauId",
    references: { table: TABLES.benMoiThau, column: "benMoiThauId" }
  },
  {
    name: "FK_ThongTinGoiThau_NhaThau",
    table: TABLES.thongTinGoiThau,
    column: "nhaThauId",
    references: { table: TABLES.nhaThau, column: "nhaThauId" }
  },
  {
    name: "FK_ThongTinCoBan_ThongTinChung",
    table: TABLES.thongTinCoBan,
    column: "ttChungId",
    references: { table: TABLES.thongTinChung, column: "ttChungId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinDuThau_ThongTinChung",
    table: TABLES.thongTinDuThau,
    column: "ttChungId",
    references: { table: TABLES.thongTinChung, column: "ttChungId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinHangHoa_ThongTinChung",
    table: TABLES.thongTinHangHoa,
    column: "ttChungId",
    references: { table: TABLES.thongTinChung, column: "ttChungId" },
    onDeleteCascade: true
  },
  {
    name: "FK_ThongTinQuyetDinhPheDuyet_ThongTinChung",
    table: TABLES.thongTinQuyetDinhPheDuyet,
    column: "ttChungId",
    references: { table: TABLES.thongTinChung, column: "ttChungId" },
    onDeleteCascade: true
  },
  {
    name: "FK_PipelineStepLog_PipelineRunLog",
    table: TABLES.pipelineStepLog,
    column: "runLogId",
    references: { table: TABLES.pipelineRunLog, column: "runLogId" },
    onDeleteCascade: true
  }
];

const TABLE_MIGRATIONS = [
  {
    table: TABLES.thongTinGoiThau,
    addColumns: [
      { name: "TrangThaiThongBao", definition: "[TrangThaiThongBao] NVARCHAR(50) NULL" }
    ]
  },
  {
    table: TABLES.thongTinChuYeuHopDong,
    dropConstraints: [
      "UQ_hopdong_goithau"
    ],
    addColumns: [
      { name: "SoHieuHopDong", definition: "[SoHieuHopDong] NVARCHAR(100) NULL" },
      { name: "NgayKiHopDong", definition: "[NgayKiHopDong] DATETIME NULL" },
      { name: "TrangThaihopDong", definition: "[TrangThaihopDong] NVARCHAR(100) NULL" }
    ],
    dropColumns: [
      "loai_hop_dong",
      "thoi_gian_thuc_hien_goi_thau",
      "chi_tiet_cam_ket_thoi_gian"
    ]
  }
];

function sqlString(value) {
  return String(value).replace(/'/g, "''");
}

function tablePath(table, config = DB_CONFIG) {
  return quoteSqlPath(config.schema, table);
}

function objectName(name, config = DB_CONFIG) {
  return `${sqlString(config.schema)}.${sqlString(name)}`;
}

function createTableSql(definition, config = DB_CONFIG) {
  const textImageClause = definition.textImage ? " TEXTIMAGE_ON [PRIMARY]" : "";
  return `
IF OBJECT_ID(N'${objectName(definition.table, config)}', N'U') IS NULL
BEGIN
  CREATE TABLE ${tablePath(definition.table, config)} (
${definition.lines.map((line) => `    ${line}`).join(",\n")}
  ) ON [PRIMARY]${textImageClause};
END;
`;
}

function createForeignKeySql(foreignKey, config = DB_CONFIG) {
  const constraint = quoteSqlIdentifier(foreignKey.name, "constraint name");
  const table = tablePath(foreignKey.table, config);
  const reference = tablePath(foreignKey.references.table, config);
  const column = quoteSqlIdentifier(foreignKey.column, "column name");
  const referenceColumn = quoteSqlIdentifier(foreignKey.references.column, "referenced column name");
  const cascade = foreignKey.onDeleteCascade ? "\n    ON DELETE CASCADE" : "";

  return `
IF OBJECT_ID(N'${objectName(foreignKey.name, config)}', N'F') IS NULL
BEGIN
  ALTER TABLE ${table} WITH CHECK ADD CONSTRAINT ${constraint}
    FOREIGN KEY (${column})
    REFERENCES ${reference} (${referenceColumn})${cascade};
  ALTER TABLE ${table} CHECK CONSTRAINT ${constraint};
END;
`;
}

function addColumnSql(table, column, config = DB_CONFIG) {
  const tableName = objectName(table, config);
  return `
IF OBJECT_ID(N'${tableName}', N'U') IS NOT NULL
  AND COL_LENGTH(N'${tableName}', N'${sqlString(column.name)}') IS NULL
BEGIN
  ALTER TABLE ${tablePath(table, config)} ADD ${column.definition};
END;
`;
}

function dropColumnSql(table, columnName, config = DB_CONFIG) {
  const tableName = objectName(table, config);
  const column = quoteSqlIdentifier(columnName, "column name");
  return `
IF OBJECT_ID(N'${tableName}', N'U') IS NOT NULL
  AND COL_LENGTH(N'${tableName}', N'${sqlString(columnName)}') IS NOT NULL
BEGIN
  ALTER TABLE ${tablePath(table, config)} DROP COLUMN ${column};
END;
`;
}

function dropConstraintSql(table, constraintName, config = DB_CONFIG) {
  const tableObject = objectName(table, config);
  const constraint = quoteSqlIdentifier(constraintName, "constraint name");
  return `
IF OBJECT_ID(N'${tableObject}', N'U') IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM sys.key_constraints
    WHERE [name] = N'${sqlString(constraintName)}'
      AND parent_object_id = OBJECT_ID(N'${tableObject}', N'U')
  )
BEGIN
  ALTER TABLE ${tablePath(table, config)} DROP CONSTRAINT ${constraint};
END;
`;
}

function migrationSql(migration, config = DB_CONFIG) {
  return `
${(migration.dropConstraints ?? []).map((constraint) => dropConstraintSql(migration.table, constraint, config)).join("\n")}
${(migration.addColumns ?? []).map((column) => addColumnSql(migration.table, column, config)).join("\n")}
${(migration.dropColumns ?? []).map((column) => dropColumnSql(migration.table, column, config)).join("\n")}
`;
}

export function procurementTableNames() {
  return { ...TABLES };
}

export function createProcurementSchemaSql(config = DB_CONFIG) {
  return `
${TABLE_DEFINITIONS.map((definition) => createTableSql(definition, config)).join("\n")}
${TABLE_MIGRATIONS.map((migration) => migrationSql(migration, config)).join("\n")}
${FOREIGN_KEYS.map((foreignKey) => createForeignKeySql(foreignKey, config)).join("\n")}
`;
}
