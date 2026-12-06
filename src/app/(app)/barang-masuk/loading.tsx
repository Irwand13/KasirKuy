import {
  MemuatLabel,
  SkeletonBar,
  SkeletonHeader,
  SkeletonTable,
} from "@/components/Skeleton";

export default function BarangMasukLoading() {
  return (
    <div aria-busy="true">
      <SkeletonHeader tombol={0} />
      {/* Form pengiriman: supplier lebar + tanggal + catatan, lalu
          tabel baris barang dan baris total. */}
      <div className="sheet mb-5 px-4 py-4">
        <SkeletonBar className="mb-3 h-5 w-44" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 lg:col-span-2">
            <SkeletonBar className="h-3 w-20" />
            <SkeletonBar className="h-11 w-full md:h-10" />
          </div>
          <div className="space-y-1.5">
            <SkeletonBar className="h-3 w-32" />
            <SkeletonBar className="h-11 w-full md:h-10" />
          </div>
          <div className="space-y-1.5">
            <SkeletonBar className="h-3 w-32" />
            <SkeletonBar className="h-11 w-full md:h-10" />
          </div>
        </div>
        <div className="mt-4 space-y-2.5">
          <SkeletonBar className="h-5 w-full" />
          <SkeletonBar className="h-11 w-full md:h-10" />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <SkeletonBar className="h-11 w-32 md:h-10" />
          <SkeletonBar className="h-11 w-44 md:h-10" />
        </div>
      </div>
      <SkeletonTable baris={4} />
      <MemuatLabel />
    </div>
  );
}
