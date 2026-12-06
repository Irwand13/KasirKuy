import {
  MemuatLabel,
  SkeletonForm,
  SkeletonHeader,
} from "@/components/Skeleton";

export default function PengaturanLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={0} />
      <SkeletonForm />
      <MemuatLabel />
    </div>
  );
}
