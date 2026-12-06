import {
  MemuatLabel,
  SkeletonCards,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function StokLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={0} />
      <SkeletonCards />
      <SkeletonTable baris={7} />
      <MemuatLabel />
    </div>
  );
}
