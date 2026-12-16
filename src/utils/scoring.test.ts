import { describe, expect, it } from "vitest";
import { RasgosSitio } from "./analogos";
import { ANCLAS_SATURA, TipoAncla } from "./ejeComercial";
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
const EJE: TipoAncla[] = ["supermercados", "bancos", "bencineras"];
const ap = (venta: number, pctDesdePropias = 0): AperturaScore => ({ ventaEstimadaMes: venta, pctDesdePropias });
const comp = (s: ReturnType<typeof calcularScore>, nombre: string) =>
  s.componentes.find((c) => c.nombre === nombre);

describe("calcularScore", () => {
  it("los pesos por defecto suman 1 (score máximo = 100)", () => {
    const suma = Object.values(PESOS_DEFAULT).reduce((s, p) => s + p, 0);
    expect(suma).toBeCloseTo(1);
    expect(calcularScore(rasgos(), ap(REF), EJE, REF).score).toBe(100);
  });

  it("la venta incremental satura en la referencia de la marca", () => {
    const a = calcularScore(rasgos(), ap(REF), EJE, REF);
    const b = calcularScore(rasgos(), ap(REF * 3), EJE, REF);
    expect(b.score).toBe(a.score);
    expect(comp(calcularScore(rasgos(), ap(REF / 2), EJE, REF), "Venta incremental")!.valor).toBeCloseTo(0.5);
  });

  it("lo que sale de la red propia no cuenta como venta incremental", () => {
    // vende 2× la referencia pero la mitad se la quita a tiendas propias
    const v = comp(calcularScore(rasgos(), ap(REF * 2, 0.5), EJE, REF), "Venta incremental")!.valor;
    expect(v).toBe(1);
    const w = comp(calcularScore(rasgos(), ap(REF, 0.5), EJE, REF), "Venta incremental")!.valor;
    expect(w).toBeCloseTo(0.5);
  });

  it("una zona de gasto alto no salva un sitio que canibaliza", () => {
    // NSE alto y eje completo, pero casi todo lo que vende sale de la red propia
    const s = calcularScore(rasgos(), ap(138e6, 0.6), EJE, 142e6);
    expect(s.score).toBeLessThan(75);
    expect(comp(s, "Canibalización")!.valor).toBe(0);
  });

  it("las farmacias vecinas no restan aparte: el Huff ya las descontó de la venta", () => {
    const s = (n: number) => calcularScore(rasgos({ competidores500: n }), ap(REF / 2), EJE, REF).score;
    expect(s(25)).toBe(s(0));
  });

  it("el eje comercial sube por tipo de ancla y satura", () => {
    const v = (n: number) =>
      comp(calcularScore(rasgos(), ap(REF), [...EJE, "gimnasios" as const].slice(0, n), REF), "Eje comercial")!.valor;
    expect(v(0)).toBe(0);
    expect(v(1)).toBeCloseTo(1 / ANCLAS_SATURA);
    expect(v(ANCLAS_SATURA)).toBe(1);
    expect(v(ANCLAS_SATURA + 1)).toBe(1);
  });

  it("un lugar sin clientes ni comercio no llega a atractivo por estar vacío", () => {
    // el caso Chicureo: 0 farmacias, NSE alto, poca venta
    const s = calcularScore(rasgos(), ap(30e6, 0.4), [], 145e6);
    expect(s.score).toBeLessThan(35);
  });

  it(`canibalizar ${CANIBALIZACION_ANULA * 100}% o más anula el componente`, () => {
    const valor = (p: number) => comp(calcularScore(rasgos(), ap(REF, p), EJE, REF), "Canibalización")!.valor;
    expect(valor(0)).toBe(1);
    expect(valor(CANIBALIZACION_ANULA / 2)).toBeCloseTo(0.5);
    expect(valor(0.9)).toBe(0);
  });

  it("sin red propia no hay canibalización y los pesos se reparten", () => {
    const s = calcularScore(rasgos(), ap(REF, 0.4), EJE, REF, false);
    expect(comp(s, "Canibalización")).toBeUndefined();
    expect(s.componentes.reduce((t, c) => t + c.peso, 0)).toBeCloseTo(1);
    // el pct de la apertura no descuenta: un independiente no tiene red
    expect(comp(s, "Venta incremental")!.valor).toBe(1);
    expect(s.score).toBe(100);
  });

  it("sin referencia de la marca, la venta no suma", () => {
    expect(comp(calcularScore(rasgos(), ap(REF), EJE, 0), "Venta incremental")!.valor).toBe(0);
  });

  it("todos los componentes quedan en 0..1", () => {
    const s = calcularScore(
      rasgos({ hogares1km: 0, pctNSEAlto: 0, pctNSEBajo: 1, competidores500: 99 }),
      ap(0, 2),
      [],
      REF,
    );
    for (const c of s.componentes) {
      expect(c.valor).toBeGreaterThanOrEqual(0);
      expect(c.valor).toBeLessThanOrEqual(1);
    }
  });

  it("clasifica en los umbrales 75 / 60 / 35", () => {
    expect(calcularScore(rasgos(), ap(REF), EJE, REF).clasificacion).toBe("Alto potencial");
    // sin venta: 10 NSE + 10 eje + 25 canibalización = 45, nunca atractivo
    expect(calcularScore(rasgos(), ap(0), EJE, REF).clasificacion).toBe("Evaluar con cautela");
    // un cuarto de la referencia: 13,75 más = 59, todavía bajo el corte
    expect(calcularScore(rasgos(), ap(REF / 4), EJE, REF).clasificacion).toBe("Evaluar con cautela");
    expect(calcularScore(rasgos(), ap(REF * 0.3), EJE, REF).clasificacion).toBe("Atractivo");
    expect(calcularScore(rasgos({ pctNSEAlto: 0 }), ap(REF * 0.1, 1), [], REF)
      .clasificacion).toBe("Descartable");
  });
});
