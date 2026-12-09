import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EMAIL_LOGIN_BAWAAN, pilihEmailLogin } from "../src/lib/login-default";

const baca = (...bagian: string[]) =>
  readFileSync(path.join(process.cwd(), ...bagian), "utf8");

describe("bawaan login + mode terang", () => {
  it("email bawaan akun toko, email terakhir didahulukan", () => {
    expect(EMAIL_LOGIN_BAWAAN).toBe("admin@elsea.com");
    expect(pilihEmailLogin(null)).toBe("admin@elsea.com");
    expect(pilihEmailLogin("  ")).toBe("admin@elsea.com");
    expect(pilihEmailLogin("kasir@elsea.com")).toBe("kasir@elsea.com");
  });

  it("awal selalu terang, gelap hanya pilihan tersimpan pengguna", () => {
    const layout = baca("src", "app", "layout.tsx");
    expect(layout).toContain("kasirkuy-tema')==='gelap'");
    expect(layout).not.toContain("prefers-color-scheme");
    expect(baca("src", "app", "globals.css")).toContain("color-scheme: light");
  });

  it("kata sandi login tidak pernah diisi bawaan", () => {
    const login = baca("src", "app", "login", "page.tsx");
    expect(login).toContain("useState(EMAIL_LOGIN_BAWAAN)");
    expect(login).toContain('const [password, setPassword] = useState("");');
  });
});
