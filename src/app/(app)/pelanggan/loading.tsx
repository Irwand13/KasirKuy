import {
  MemuatLabel,
  SkeletonBar,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function PelangganLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={1} />
      <div className="mb-3 flex gap-2">
        <SkeletonBar className="h-10 w-64 max-w-full" />
        <SkeletonBar className="h-10 w-36" />
      </div>
      <SkeletonTable baris={7} />
      <MemuatLabel />
    </div>
  );
}
