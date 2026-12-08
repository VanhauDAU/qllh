import Link from "next/link";
import { Sprout } from "lucide-react";

export function Brand({ label }: { label: string }) {
  return (
    <Link className="brand" href="/">
      <span className="brand-mark" aria-hidden="true">
        <Sprout size={18} strokeWidth={2} />
      </span>
      <span>{label}</span>
    </Link>
  );
}
