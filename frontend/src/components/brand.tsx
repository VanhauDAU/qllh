import { Sprout } from "lucide-react";
export function Brand({ label }: { label: string }) {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Sprout size={24} strokeWidth={1.7} aria-hidden="true" />
      </span>
      {label}
    </div>
  );
}
export function HeroArt() {
  return (
    <div className="hero-art" aria-hidden="true">
      <span className="han">学</span>
      <span className="art-label">học · xué · grow</span>
    </div>
  );
}
