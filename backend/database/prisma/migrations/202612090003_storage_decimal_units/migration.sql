-- F-02 (STORAGE-012): dung lượng dùng đơn vị thập phân, 1 GB = 1.000.000.000 byte.
-- Trước đây M01 tính 1 GB = 1024³ byte. Hạn mức đã lưu là bội số nguyên của 1024³
-- (Admin chỉ nhập số nguyên GiB) được giữ nguyên số GB: 5 GiB -> 5 GB.
-- Giá trị không phải bội số nguyên được giữ nguyên byte để không làm tròn sai.

ALTER TABLE "WorkspaceLimit" ALTER COLUMN "storageBytes" SET DEFAULT 5000000000;

UPDATE "WorkspaceLimit"
SET "storageBytes" = ("storageBytes" / 1073741824) * 1000000000,
    "version" = "version" + 1,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "storageBytes" > 0
  AND "storageBytes" % 1073741824 = 0;

UPDATE "SystemSettingOverride"
SET "value" = to_jsonb(((("value" #>> '{}')::numeric / 1073741824) * 1000000000)::bigint::text),
    "version" = "version" + 1,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'workspace.default_storage_bytes'
  AND jsonb_typeof("value") IN ('string', 'number')
  AND ("value" #>> '{}') ~ '^[0-9]+$'
  AND ("value" #>> '{}')::numeric > 0
  AND ("value" #>> '{}')::numeric % 1073741824 = 0;
