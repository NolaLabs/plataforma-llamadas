import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemo } from "./mode";

// El modo demostración no tiene login: nunca puede quedar encendido en producción.
describe("isDemo", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("apagado por defecto", () => {
    vi.stubEnv("DEMO_MODE", "");
    expect(isDemo()).toBe(false);
  });

  it("encendido en local con DEMO_MODE=true", () => {
    vi.stubEnv("DEMO_MODE", "true");
    vi.stubEnv("VERCEL_ENV", "");
    expect(isDemo()).toBe(true);
  });

  it("apagado en producción de Vercel aunque DEMO_MODE=true", () => {
    vi.stubEnv("DEMO_MODE", "true");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(isDemo()).toBe(false);
  });

  it("solo con el valor exacto true", () => {
    vi.stubEnv("DEMO_MODE", "1");
    expect(isDemo()).toBe(false);
  });
});
