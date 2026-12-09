import Image from "next/image";

/** Logo đầy đủ đổi theo theme; biểu tượng gọn dành cho không gian hẹp. */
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
        className={className}
        unoptimized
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
        className="h-full w-full object-contain dark:hidden"
        priority
        unoptimized
      />
      <Image
        src="/brand/logo-dark.png"
        alt=""
        width={800}
        height={297}
        className="hidden h-full w-full object-contain dark:block"
        priority
        unoptimized
      />
    </span>
  );
}
