import Link from "next/link";

interface Props {
  message: string;
  actionHref: string;
  actionLabel: string;
  heading?: string;
}

const btnClass =
  "inline-block rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card";

export default function EmptyState({
  message,
  actionHref,
  actionLabel,
  heading,
}: Props) {
  return (
    <section className="space-y-3">
      {heading && (
        <h2 className="text-lg font-semibold text-text-primary">{heading}</h2>
      )}
      <p className="text-text-secondary">{message}</p>
      <Link href={actionHref} className={btnClass}>
        {actionLabel}
      </Link>
    </section>
  );
}
