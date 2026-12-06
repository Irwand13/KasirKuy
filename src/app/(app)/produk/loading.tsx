import {
  MemuatLabel,
  SkeletonBar,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function ProdukLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={4} />
      <SkeletonBar className="mb-3 h-10 w-64 max-w-full" />
      <SkeletonTable baris={8} />
      <MemuatLabel />
    </div>
  );
}
