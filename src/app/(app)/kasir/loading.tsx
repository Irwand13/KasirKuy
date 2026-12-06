import {
  MemuatLabel,
  SkeletonBar,
  SkeletonTable,
} from "@/components/Skeleton";

export default function KasirLoading() {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SkeletonBar className="h-7 w-24" />
        <div className="ml-auto flex gap-2">
          <SkeletonBar className="mobile-hidden h-10 w-20" />
          <SkeletonBar className="mobile-hidden h-10 w-24" />
          <SkeletonBar className="h-10 w-24" />
          <SkeletonBar className="h-10 w-28" />
          <SkeletonBar className="mobile-hidden h-10 w-24" />
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
        <section className="sheet space-y-3 p-3">
          <SkeletonBar className="h-4 w-28" />
          <SkeletonBar className="h-12 w-full" />
          <SkeletonTable baris={5} />
        </section>
        <aside className="sheet space-y-3 p-4">
          <SkeletonBar className="h-3 w-20" />
          <SkeletonBar className="h-6 w-32" />
          <SkeletonBar className="h-4 w-full" />
          <SkeletonBar className="h-4 w-full" />
          <SkeletonBar className="h-10 w-40" />
          <SkeletonBar className="h-12 w-full" />
        </aside>
      </div>
      <MemuatLabel />
    </div>
  );
}
