import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pilihEmailLogin } from "../src/lib/login-default";

const baca = (...bagian: string[]) =>
  readFileSync(path.join(process.cwd(), ...bagian), "utf8");

describe("bawaan login + mode terang", () => {
  it("email pertama kosong, email terakhir boleh terisi lagi", () => {
    expect(pilihEmailLogin(null)).toBe("");
    expect(pilihEmailLogin("  ")).toBe("");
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
    expect(login).toContain('const [email, setEmail] = useState("");');
    expect(login).toContain('const [password, setPassword] = useState("");');
  });
});
