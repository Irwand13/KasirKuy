import {
  MemuatLabel,
  SkeletonBar,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function ProdukLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={3} />
      {/* Toolbar: cari lebar + dropdown kategori + tombol tambah */}
      <div className="mb-3 flex flex-wrap gap-2">
        <SkeletonBar className="h-11 min-w-44 flex-1 md:h-10" />
        <SkeletonBar className="h-11 w-48 md:h-10" />
        <SkeletonBar className="h-11 w-28 md:h-10" />
      </div>
      <SkeletonTable baris={8} />
      <MemuatLabel />
    </div>
  );
}
