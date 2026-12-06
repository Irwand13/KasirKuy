import {
  MemuatLabel,
  SkeletonBar,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function StokLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={0} />
      {/* Ringkasan: satu lembar bergaris, bukan kartu terpisah. */}
      <div className="sheet mb-4 grid grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`space-y-2 px-4 py-3 ${i % 2 === 1 ? "border-l border-line" : ""} ${i >= 2 ? "border-t border-line lg:border-t-0" : ""} ${i > 0 ? "lg:border-l lg:border-line" : ""}`}
          >
            <SkeletonBar className="h-3 w-24" />
            <SkeletonBar className="h-7 w-20" />
          </div>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="sheet space-y-2.5 px-4 py-4">
          <SkeletonBar className="h-5 w-32" />
          <SkeletonBar className="h-4 w-full" />
          <SkeletonBar className="h-4 w-11/12" />
          <SkeletonBar className="h-4 w-full" />
          <SkeletonBar className="h-4 w-4/5" />
        </div>
        <div className="sheet space-y-3 px-4 py-4">
          <SkeletonBar className="h-5 w-32" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <SkeletonBar className="h-3 w-16" />
              <SkeletonBar className="h-11 w-full md:h-10" />
            </div>
            <div className="space-y-1.5">
              <SkeletonBar className="h-3 w-32" />
              <SkeletonBar className="h-11 w-full md:h-10" />
            </div>
          </div>
          <SkeletonBar className="h-11 w-36 md:h-10" />
        </div>
      </div>
      <SkeletonBar className="mb-3 h-11 w-full md:h-10" />
      <SkeletonTable baris={7} />
      <MemuatLabel />
    </div>
  );
}
