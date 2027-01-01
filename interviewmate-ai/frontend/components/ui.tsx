import { Skeleton } from "./ui/skeleton";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { title } from "../lib/client";
export function Modal({
  label,
  children,
  heading,
}: {
  label: string;
  children: React.ReactNode;
  heading: string;
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="btn">{label}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal box stack">
          <Dialog.Title>{heading}</Dialog.Title>
          <Dialog.Description>
            Review your selection before continuing.
          </Dialog.Description>
          {children}
          <Dialog.Close>Cancel</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Count({ value }: { value: number }) {
  const [n, set] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let id = 0;
    function run(t: number) {
      const f = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : Math.min(1, (t - start) / 500);
      set(Math.round(value * f));
      if (f < 1) id = requestAnimationFrame(run);
    }
    id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <>{n}</>;
}
export function Stats({ data }: { data: Record<string, number | string> }) {
  return (
    <div className="grid4">
      {Object.entries(data).map(([k, v]) => (
        <motion.article
          key={k}
          initial={{ opacity: 0.4 }}
          animate={{ opacity: 1 }}
        >
          <small>{title(k)}</small>
          <h2>{typeof v === "number" ? <Count value={v} /> : v}</h2>
        </motion.article>
      ))}
    </div>
  );
}
export function Picker({
  label,
  values,
  value,
  onChange,
}: {
  label: string;
  values: string[];
  value: string;
  onChange: (x: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {values.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function Loading({ error }: { error?: Error | null }) {
  return error ? (
    <article role="alert">
      {error.message} <button onClick={() => location.reload()}>Retry</button>
    </article>
  ) : (
    <div className="box stack" role="status">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-6 w-2/5" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  );
}
