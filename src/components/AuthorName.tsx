export default function AuthorName({
  name,
  isContributor,
}: {
  name: string;
  isContributor: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap items-center">
      <span>{name}</span>
      {isContributor && (
        <span className="ml-1.5 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-text-primary">
          Contributor
        </span>
      )}
    </span>
  );
}
