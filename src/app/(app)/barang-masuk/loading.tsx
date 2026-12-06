import {
  MemuatLabel,
  SkeletonForm,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function BarangMasukLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={0} />
      <SkeletonForm />
      <SkeletonTable baris={6} />
      <MemuatLabel />
    </div>
  );
}
