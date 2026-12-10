import { describe, expect, it } from "vitest";
import { RasgosSitio } from "./analogos";
import { AperturaScore, CANIBALIZACION_ANULA, calcularScore, PESOS_DEFAULT } from "./scoring";

const rasgos = (r: Partial<RasgosSitio> = {}): RasgosSitio => ({
  hogares1km: 15000,
  pctNSEAlto: 1,
  pctNSEMedio: 0,
  pctNSEBajo: 0,
  competidores500: 0,
  competidores1000: 0,
  propias1000: 0,
  ...r,
});

const REF = 100_000_000;
const ap = (venta: number, pctDesdePropias = 0): AperturaScore => ({ ventaEstimadaMes: venta, pctDesdePropias });
const comp = (s: ReturnType<typeof calcularScore>, nombre: string) =>
  s.componentes.find((c) => c.nombre === nombre);

describe("calcularScore", () => {
  it("los pesos por defecto suman 1 (score máximo = 100)", () => {
    const suma = Object.values(PESOS_DEFAULT).reduce((s, p) => s + p, 0);
    expect(suma).toBeCloseTo(1);
    expect(calcularScore(rasgos(), ap(REF), REF).score).toBe(100);
  });

  it("la venta incremental satura en la referencia de la marca", () => {
    const a = calcularScore(rasgos(), ap(REF), REF);
    const b = calcularScore(rasgos(), ap(REF * 3), REF);
    expect(b.score).toBe(a.score);
    expect(comp(calcularScore(rasgos(), ap(REF / 2), REF), "Venta incremental")!.valor).toBeCloseTo(0.5);
  });

  it("lo que sale de la red propia no cuenta como venta incremental", () => {
    // vende 2× la referencia pero la mitad se la quita a tiendas propias
    const v = comp(calcularScore(rasgos(), ap(REF * 2, 0.5), REF), "Venta incremental")!.valor;
    expect(v).toBe(1);
    const w = comp(calcularScore(rasgos(), ap(REF, 0.5), REF), "Venta incremental")!.valor;
    expect(w).toBeCloseTo(0.5);
  });

  it("una zona de gasto alto no salva un sitio que canibaliza y está rodeado", () => {
    // el caso Pedro de Valdivia: NSE alto, 23 competidores a 500 m, 48% desde la red propia
    const s = calcularScore(rasgos({ competidores500: 23 }), ap(138e6, 0.48), 142e6);
    expect(s.score).toBeLessThan(55);
  });

  it("10 o más competidores a 500 m anulan el componente de competencia", () => {
    expect(comp(calcularScore(rasgos({ competidores500: 25 }), ap(REF), REF), "Competencia")!.valor).toBe(0);
  });

  it(`canibalizar ${CANIBALIZACION_ANULA * 100}% o más anula el componente`, () => {
    const valor = (p: number) => comp(calcularScore(rasgos(), ap(REF, p), REF), "Canibalización")!.valor;
    expect(valor(0)).toBe(1);
    expect(valor(CANIBALIZACION_ANULA / 2)).toBeCloseTo(0.5);
    expect(valor(0.9)).toBe(0);
  });

  it("sin red propia no hay canibalización y los pesos se reparten", () => {
    const s = calcularScore(rasgos(), ap(REF, 0.4), REF, false);
    expect(comp(s, "Canibalización")).toBeUndefined();
    expect(s.componentes.reduce((t, c) => t + c.peso, 0)).toBeCloseTo(1);
    // el pct de la apertura no descuenta: un independiente no tiene red
    expect(comp(s, "Venta incremental")!.valor).toBe(1);
    expect(s.score).toBe(100);
  });

  it("sin referencia de la marca, la venta no suma", () => {
    expect(comp(calcularScore(rasgos(), ap(REF), 0), "Venta incremental")!.valor).toBe(0);
  });

  it("todos los componentes quedan en 0..1", () => {
    const s = calcularScore(
      rasgos({ hogares1km: 0, pctNSEAlto: 0, pctNSEBajo: 1, competidores500: 99 }),
      ap(0, 2),
      REF,
    );
    for (const c of s.componentes) {
      expect(c.valor).toBeGreaterThanOrEqual(0);
      expect(c.valor).toBeLessThanOrEqual(1);
    }
  });

  it("clasifica en los umbrales 75 / 55 / 35", () => {
    expect(calcularScore(rasgos(), ap(REF), REF).clasificacion).toBe("Alto potencial");
    // sin venta: 15 NSE + 15 competencia + 25 canibalización = 55
    expect(calcularScore(rasgos(), ap(0), REF).clasificacion).toBe("Atractivo");
    expect(calcularScore(rasgos({ competidores500: 10 }), ap(0), REF).clasificacion).toBe("Evaluar con cautela");
    expect(calcularScore(rasgos({ pctNSEAlto: 0, competidores500: 10 }), ap(REF * 0.1, 1), REF)
      .clasificacion).toBe("Descartable");
  });
});
