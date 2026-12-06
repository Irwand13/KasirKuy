import {
  MemuatLabel,
  SkeletonCards,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function LaporanLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={2} />
      <SkeletonCards />
      <SkeletonTable baris={7} />
      <MemuatLabel />
    </div>
  );
}
