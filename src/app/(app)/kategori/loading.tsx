import {
  MemuatLabel,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function KategoriLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={1} />
      <SkeletonTable baris={6} />
      <MemuatLabel />
    </div>
  );
}
