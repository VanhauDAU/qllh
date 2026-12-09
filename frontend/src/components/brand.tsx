import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

export function Brand({ label, href = "/" }: { label: string; href?: string }) {
  return (
    <Link className="brand" href={href}>
      <BrandLogo className="brand-full-logo" />
      <BrandLogo compact className="brand-compact-logo" />
      <span className="sr-only">{label}</span>
    </Link>
  );
}
