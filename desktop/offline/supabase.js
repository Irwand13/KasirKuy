// Klien Supabase REST seperlunya untuk mode offline: login akun
// KasirKuy yang sama, segarkan katalog/pelanggan/pengaturan, dan
// kirim transaksi antrean lewat RPC checkout (migrasi 0011).
// fetch bisa disuntikkan supaya logika sinkron bisa dites mock.

class GalatSupabase extends Error {
  constructor(pesan, status, jaringan) {
    super(pesan);
    this.status = status || 0;
    // jaringan = tidak sampai server (wifi mati dsb), aman dicoba
    // lagi nanti. Bukan jaringan = server menolak, jangan retry buta.
    this.jaringan = Boolean(jaringan);
    // jenis membedakan nasib antrean offline:
    // sesi (401/403) = berhenti, login ulang, antrean tetap menunggu;
    // sementara (429/5xx/jaringan) = coba lagi nanti, tetap menunggu;
    // bisnis = penolakan server atas transaksi itu, status gagal.
    this.jenis =
      this.status === 401 || this.status === 403
        ? "sesi"
        : this.jaringan || this.status === 429 || this.status >= 500
          ? "sementara"
          : "bisnis";
  }
}

function buatKlien({ url, anonKey, fetchFn }) {
  const ambil = fetchFn || ((...args) => fetch(...args));

  async function panggil(jalur, opsi) {
    const o = opsi || {};
    let res;
    try {
      res = await ambil(url + jalur, {
        signal: AbortSignal.timeout(20000),
        method: o.method || "GET",
        headers: {
          apikey: anonKey,
          Authorization: "Bearer " + (o.token || anonKey),
          "Content-Type": "application/json",
          ...(o.headers || {}),
        },
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
      });
    } catch (e) {
      const sebab = e?.cause?.code || e?.code || e?.name || "";
      throw new GalatSupabase(
        "Tidak tersambung ke server. Periksa internet toko." +
          (sebab ? " (" + sebab + ")" : ""),
        0,
        true,
      );
    }
    const teks = await res.text();
    let data = null;
    try {
      data = teks ? JSON.parse(teks) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const pesan =
        data?.error_code === "invalid_credentials"
          ? "Email atau kata sandi salah."
          : data?.message || data?.msg || data?.error_description || data?.error ||
            "Server menolak permintaan (" + res.status + ").";
      throw new GalatSupabase(String(pesan), res.status, false);
    }
    return data;
  }

  function sesiDariJawaban(data) {
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      userId: data.user?.id || null,
      email: data.user?.email || null,
    };
  }

  return {
    async login(email, password) {
      const data = await panggil("/auth/v1/token?grant_type=password", {
        method: "POST",
        body: { email, password },
      });
      return sesiDariJawaban(data);
    },

    async segarkanToken(refreshToken) {
      const data = await panggil("/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        body: { refresh_token: refreshToken },
      });
      return sesiDariJawaban(data);
    },

    async profil(token, userId) {
      const data = await panggil(
        "/rest/v1/profiles?select=id,name,role&id=eq." +
          encodeURIComponent(userId),
        { token },
      );
      return Array.isArray(data) && data[0] ? data[0] : null;
    },

    async katalog(token) {
      const [produk, pelanggan, pengaturan, tahanan] = await Promise.all([
        panggil(
          "/rest/v1/products?select=id,name,merk,price,stock_good,categories(name)" +
            "&is_active=eq.true&order=name&limit=2000",
          { token },
        ),
        panggil(
          "/rest/v1/customers?select=id,name,type,phone,address&order=name&limit=1000",
          { token },
        ),
        panggil("/rest/v1/settings?select=key,value", { token }),
        panggil("/rest/v1/rpc/stok_tertahan_pending", {
          method: "POST",
          token,
          body: {},
        }).catch(() => []),
      ]);
      const tertahan = {};
      for (const baris of tahanan || []) {
        tertahan[baris.product_id] = Number(baris.qty_tertahan) || 0;
      }
      const petaPengaturan = {};
      for (const baris of pengaturan || []) petaPengaturan[baris.key] = baris.value;
      return {
        products: (produk || []).map((p) => ({
          id: p.id,
          name: p.name,
          merk: p.merk || null,
          category: p.categories?.name || null,
          price: Number(p.price) || 0,
          stock_good: Number(p.stock_good) || 0,
          stock_held: tertahan[p.id] || 0,
        })),
        customers: (pelanggan || []).map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type === "reseller" ? "reseller" : "umum",
          phone: c.phone || null,
          address: c.address || null,
        })),
        pengaturanMentah: petaPengaturan,
      };
    },

    // Titipan cetak dari HP, diambil proses utama saat layar offline
    // tampil (pendengar web tidak jalan di layar lokal).
    async claimPrintJob(token) {
      return panggil("/rest/v1/rpc/claim_print_job", {
        method: "POST",
        token,
        body: {},
      });
    },

    async finishPrintJob(token, jobId, ok, error) {
      return panggil("/rest/v1/rpc/finish_print_job", {
        method: "POST",
        token,
        body: { p_job_id: jobId, p_ok: ok, p_error: error || null },
      });
    },

    async checkout(token, tx) {
      // Tanpa clientUuid server tidak bisa mengenali kirim ulang
      // dan nota yang sama bisa tercatat dua kali. Tolak di sini;
      // penanda dibuat sekali saat nota dibuat (sinkron.js).
      if (!tx.clientUuid)
        throw new GalatSupabase(
          "Nota offline tidak punya penanda unik, pengiriman ditahan supaya tidak tercatat dobel.",
          400,
          false,
        );
      return panggil("/rest/v1/rpc/checkout", {
        method: "POST",
        token,
        body: {
          p_customer_id: tx.customerId,
          p_items: tx.items.map((i) => ({
            product_id: i.productId,
            price_sold: i.priceMaster,
            qty: i.qty,
            discount: i.discountPerUnit * i.qty,
          })),
          p_discount_total: tx.discountTotal,
          p_paid: tx.paid,
          p_payment_method: tx.paymentMethod,
          p_pending_id: null,
          p_client_uuid: tx.clientUuid,
          p_client_created_at: tx.dibuatPada,
        },
      });
    },
  };
}

module.exports = { buatKlien, GalatSupabase };
