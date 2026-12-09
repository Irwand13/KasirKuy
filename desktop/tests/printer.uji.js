const test = require("node:test");
const assert = require("node:assert/strict");

const { pilihPrinterToko } = require("../cetak-windows");

test("printer toko dipilih dari TM-U220/EPSON", () => {
  assert.equal(
    pilihPrinterToko(["Microsoft Print to PDF", "EPSON TM-U220B Receipt"]),
    "EPSON TM-U220B Receipt",
  );
  assert.equal(pilihPrinterToko(["TM-U220"]), "TM-U220");
  assert.equal(pilihPrinterToko(["epson lx-310"]), "epson lx-310");
});

test("tanpa Epson tidak jatuh ke printer default/virtual", () => {
  assert.equal(
    pilihPrinterToko(["Microsoft Print to PDF", "OneNote", "HP LaserJet"]),
    null,
  );
  assert.equal(pilihPrinterToko([]), null);
  assert.equal(pilihPrinterToko(null), null);
});
