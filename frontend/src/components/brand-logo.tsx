import Image from "next/image";

/**
 * Logo đầy đủ đổi theo theme; biểu tượng gọn dành cho không gian hẹp.
 * Ảnh gốc 800px (~260KB) chỉ hiện rộng tối đa 136px: để Next tối ưu
 * (WebP/AVIF đúng cỡ theo `sizes`) thay vì tải nguyên PNG mỗi trang.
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
        src="/brand/logo-light.png"
        alt=""
        width={800}
        height={297}
        sizes="136px"
        className="h-full w-full object-contain dark:hidden"
        priority
      />
      <Image
        src="/brand/logo-dark.png"
        alt=""
        width={800}
        height={297}
        sizes="136px"
        className="hidden h-full w-full object-contain dark:block"
        priority
      />
    </span>
  );
}
