import { describe, expect, it } from "vitest";
import { elegirImagen, rumboHacia, type ImagenCalle } from "./mapillary";

const local = { lat: -33.4263, lon: -70.6135 };
const AÑO = 365.25 * 86_400_000;
const hoy = Date.UTC(2026, 0, 1);

// Un grado de latitud son ~111 km: 0,0001° ≈ 11 m.
const img = (id: string, dLat: number, extra: Partial<ImagenCalle> = {}): ImagenCalle => ({
  id, lat: local.lat + dLat, lon: local.lon, capturada: hoy, rumbo: null, panoramica: true, ...extra,
});

describe("elegirImagen", () => {
  it("sin candidatas o todas lejos, no hay foto", () => {
    expect(elegirImagen([], local)).toBeNull();
    expect(elegirImagen([img("lejos", 0.001)], local)).toBeNull(); // ~110 m
  });

  it("a igual antigüedad gana la más cercana", () => {
    expect(elegirImagen([img("a", 0.0004), img("b", 0.0001)], local)?.id).toBe("b");
  });

  it("una foto cinco años más vieja pierde contra una algo más lejana", () => {
    const vieja = img("vieja", 0.0001, { capturada: hoy - 5 * AÑO }); // 11 m + 75
    const nueva = img("nueva", 0.0003);                                // 33 m
    expect(elegirImagen([vieja, nueva], local)?.id).toBe("nueva");
  });

  it("una foto plana que da la espalda al local pierde", () => {
    // Ambas al sur del local: mirar al local es rumbo ~0° (norte).
    const espalda = img("espalda", -0.0001, { panoramica: false, rumbo: 180 });
    const mira = img("mira", -0.0003, { panoramica: false, rumbo: 10 });
    expect(elegirImagen([espalda, mira], local)?.id).toBe("mira");
  });
});

describe("rumboHacia", () => {
  it("norte 0°, este 90°", () => {
    expect(rumboHacia(local, { lat: local.lat + 0.01, lon: local.lon })).toBeCloseTo(0, 5);
    expect(rumboHacia(local, { lat: local.lat, lon: local.lon + 0.01 })).toBeCloseTo(90, 5);
  });
});
