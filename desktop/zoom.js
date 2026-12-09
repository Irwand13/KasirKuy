// Zoom keyboard Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+0 untuk kedua
// mode. Menu bawaan Electron hanya menangkap Ctrl+- di sebagian
// layout (tombol + butuh Shift sehingga terbaca "="), jadi
// pintasannya ditangani sendiri lewat before-input-event.

"use strict";

const ZOOM_MIN = -3;
const ZOOM_MAKS = 3;
const ZOOM_LANGKAH = 0.5;

function batasiZoom(level) {
  const angka = Number(level) || 0;
  return Math.min(ZOOM_MAKS, Math.max(ZOOM_MIN, angka));
}

// input: {type, key, code, control, meta, alt}
// Balikan: level zoom baru, atau null bila bukan pintasan zoom.
function levelZoomBerikutnya(levelSekarang, input) {
  if (!input || input.type !== "keyDown") return null;
  if (!input.control && !input.meta) return null;
  if (input.alt) return null;
  const key = String(input.key || "");
  const code = String(input.code || "");
  if (key === "=" || key === "+" || code === "NumpadAdd")
    return batasiZoom(levelSekarang + ZOOM_LANGKAH);
  if (key === "-" || key === "_" || code === "NumpadSubtract")
    return batasiZoom(levelSekarang - ZOOM_LANGKAH);
  if (key === "0" || code === "Numpad0") return 0;
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ZOOM_MIN, ZOOM_MAKS, ZOOM_LANGKAH, batasiZoom, levelZoomBerikutnya };
}
