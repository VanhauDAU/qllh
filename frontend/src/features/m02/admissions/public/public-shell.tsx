import { AuthShell } from "@/components/auth-shell";

/** Khung trang công khai M02: cùng giao diện với trang đăng nhập, cột rộng. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell wide bare>
      {children}
    </AuthShell>
  );
}

/** Thẻ nội dung trên trang công khai. */
export function PublicCard({
  title,
  description,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="entry-card">
      {title || description ? (
        <div className="auth-card-header">
          {title ? <h1>{title}</h1> : null}
          {description ? <p>{description}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
