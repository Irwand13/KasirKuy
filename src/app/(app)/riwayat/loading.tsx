import {
  MemuatLabel,
  SkeletonBar,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function RiwayatLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={0} />
      <SkeletonBar className="mb-3 h-10 w-64 max-w-full" />
      <SkeletonTable baris={8} />
      <MemuatLabel />
    </div>
  );
}
