// Adapted from the shadcn/ui New York registry. See SHADCN-LICENSE.
export function Skeleton({
  className = "",
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={`animate-pulse rounded-md bg-[var(--line)] ${className}`}
      {...props}
    />
  );
}
