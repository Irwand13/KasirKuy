export default function AppLoading() {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="h-7 w-48 animate-pulse rounded-md bg-line/60" />
      <div className="sheet space-y-3 p-4">
        <div className="h-4 w-2/3 animate-pulse rounded bg-line/60" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-line/60" />
        <div className="h-4 w-3/5 animate-pulse rounded bg-line/60" />
      </div>
      <p className="text-sm text-ink-soft">Memuat data...</p>
    </div>
  );
}
