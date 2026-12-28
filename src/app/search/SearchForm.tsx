export default function SearchForm({ defaultValue = "" }: { defaultValue?: string }) {
  return (
    <form method="get" action="/search" role="search" className="mb-6 flex items-end gap-2">
      <div className="flex-1">
        <label htmlFor="search-q" className="mb-1 block text-sm text-text-secondary">
          Search groups and events
        </label>
        <input
          id="search-q"
          type="search"
          name="q"
          defaultValue={defaultValue}
          className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-text-primary placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </div>
      <button
        type="submit"
        className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Search
      </button>
    </form>
  );
}
