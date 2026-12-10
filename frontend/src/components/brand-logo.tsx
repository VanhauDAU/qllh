import Image from "next/image";

/**
 * Logo đầy đủ đổi theo theme; biểu tượng gọn dành cho không gian hẹp.
 * Ảnh gốc 800px (~310–380KB) chỉ hiện rộng tối đa 136px: để Next tối ưu
 * (WebP/AVIF đúng cỡ theo `sizes`) thay vì tải nguyên PNG mỗi trang.
 * Đổi logo thì đặt vào thư mục phiên bản mới (`/brand/v3/…`): bộ đệm ảnh của
 * Next, trình duyệt và Cloudflare khóa theo URL nên giữ tên cũ sẽ hiện ảnh cũ.
 */
export function BrandLogo({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <Image
        src="/brand/logo-compact.png"
        alt=""
        width={192}
        height={192}
        sizes="40px"
        className={className}
      />
    );
  }

  return (
    <span className={className} aria-hidden="true">
      <Image
        src="/brand/v2/logo-light.png"
        alt=""
        width={800}
        height={321}
        sizes="136px"
        className="h-full w-full object-contain dark:hidden"
        priority
      />
      <Image
        src="/brand/v2/logo-dark.png"
        alt=""
        width={800}
        height={277}
        sizes="136px"
        className="hidden h-full w-full object-contain dark:block"
        priority
      />
    </span>
  );
}
