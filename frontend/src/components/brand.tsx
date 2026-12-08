import Link from "next/link";
import { Sprout } from "lucide-react";

export function Brand({ label, href = "/" }: { label: string; href?: string }) {
  return (
    <Link className="brand" href={href}>
      <span className="brand-mark" aria-hidden="true">
        <Sprout size={18} strokeWidth={2} />
      </span>
      <span>{label}</span>
    </Link>
  );
}
