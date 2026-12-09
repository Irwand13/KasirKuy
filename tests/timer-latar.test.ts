import { afterEach, describe, expect, it, vi } from "vitest";
import { mulaiTimerLatar, SUMBER_WORKER_TIMER } from "../src/lib/timer-latar";

describe("SUMBER_WORKER_TIMER", () => {
  it("worker berdetak pakai interval dari pesan mulai dan bisa berhenti", () => {
    expect(SUMBER_WORKER_TIMER).toContain("setInterval");
    expect(SUMBER_WORKER_TIMER).toContain("intervalMs");
    expect(SUMBER_WORKER_TIMER).toContain("clearInterval");
  });
});

describe("mulaiTimerLatar", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("jatuh ke setInterval biasa bila Worker tidak tersedia", () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", undefined);
    const detak = vi.fn();
    const berhenti = mulaiTimerLatar(5000, detak);
    vi.advanceTimersByTime(15000);
    expect(detak).toHaveBeenCalledTimes(3);
    berhenti();
    vi.advanceTimersByTime(15000);
    expect(detak).toHaveBeenCalledTimes(3);
  });
});
