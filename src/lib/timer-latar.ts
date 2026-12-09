// Timer yang tetap berdetak sekitar intervalnya walau tab tersembunyi
// atau jendela diminimize. setInterval biasa di tab tersembunyi
// diperlambat browser (Chrome bisa sampai semenit sekali), sedangkan
// timer di Web Worker tidak kena perlambatan itu. Worker dibuat inline
// dari Blob supaya tidak perlu file worker terpisah; bila Worker tidak
// tersedia/gagal dibuat, jatuh ke setInterval biasa.
export const SUMBER_WORKER_TIMER = `
let id = null;
onmessage = (e) => {
  if (e.data && e.data.jenis === "mulai") {
    if (id !== null) clearInterval(id);
    id = setInterval(() => postMessage("detak"), e.data.intervalMs);
  } else if (e.data && e.data.jenis === "berhenti") {
    if (id !== null) clearInterval(id);
    id = null;
  }
};
`;

export function mulaiTimerLatar(
  intervalMs: number,
  detak: () => void,
): () => void {
  try {
    const url = URL.createObjectURL(
      new Blob([SUMBER_WORKER_TIMER], { type: "text/javascript" }),
    );
    const worker = new Worker(url);
    let berhenti = () => {
      try {
        worker.postMessage({ jenis: "berhenti" });
      } catch {
        // abaikan, terminate di bawah yang menentukan
      }
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    worker.onmessage = () => detak();
    worker.onerror = () => {
      // Worker bermasalah di tengah jalan: pindah ke timer biasa
      // supaya pemeriksaan tidak berhenti total.
      worker.terminate();
      URL.revokeObjectURL(url);
      const cadangan = setInterval(detak, intervalMs);
      berhenti = () => clearInterval(cadangan);
    };
    worker.postMessage({ jenis: "mulai", intervalMs });
    return () => berhenti();
  } catch {
    const id = setInterval(detak, intervalMs);
    return () => clearInterval(id);
  }
}
