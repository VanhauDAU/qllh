import Image from "next/image";
import defaultClassCover from "@/assets/default-class-cover.png";

/** Ảnh tĩnh dùng chung khi lớp chưa có ảnh riêng trong kho media. */
export function DefaultClassCover({
  className,
  sizes,
}: {
  className?: string;
  sizes: string;
}) {
  return (
    <Image
      src={defaultClassCover}
      alt=""
      aria-hidden
      fill
      sizes={sizes}
      className={className ?? "object-cover"}
    />
  );
}
