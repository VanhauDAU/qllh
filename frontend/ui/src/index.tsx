"use client";
import * as React from "react";
import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./lib/utils";

/*
 * Component cũ dùng class trong legacy.css. Component mới lấy từ shadcn:
 * import từ "@qllh/ui/components/<tên>".
 */
export { cn };
const button = cva("button", {
  variants: {
    variant: {
      primary: "button-primary",
      secondary: "button-secondary",
      ghost: "button-ghost",
    },
  },
  defaultVariants: { variant: "primary" },
});
export function Button({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof BaseButton> & VariantProps<typeof button>) {
  return (
    <BaseButton className={cn(button({ variant }), className)} {...props} />
  );
}
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("card", className)} {...props} />;
}
export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn("input", className)} {...props} />;
}
