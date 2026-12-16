// CLI del copiloto territorial: evalúa un sitio candidato desde la terminal
// usando el mismo motor que la página "Evaluar Sitio" de la app.
//
// Uso:
//   npx tsx scripts/evaluar_sitio.ts "Av. Irarrázaval 3400, Ñuñoa"
//   npx tsx scripts/evaluar_sitio.ts "-33.4536,-70.5952"
//   npx tsx scripts/evaluar_sitio.ts --cadena Salcobrand "-33.4536,-70.5952"

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import Papa from "papaparse";
import { Farmacia, CadenaFarmaceutica } from "../src/types";
import { CapaNSE, Punto, calcularVectorSitio } from "../src/utils/territorio";
import { rasgosDesdeVector, ventasEstimadasCadena, seleccionarAnalogos, predecirVenta } from "../src/utils/analogos";
import { referenciaVenta, simularApertura, ventasBase } from "../src/utils/ventasHuff";
import { CADENAS_EVALUABLES, CADENA_CLIENTE, tieneRed } from "../src/constants";
import { DemandaRural, ModeloVentas, ZonaDemanda } from "../src/types";
import { calcularScore } from "../src/utils/scoring";
import { TIPOS_ANCLA, anclasDeFilas, conEje, preparaEje } from "../src/utils/ejeComercial";
import { geocodificar } from "../src/utils/geocodificar";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
// --cadena <marca>: desde qué marca se evalúa (por defecto, la del cliente)
const iCadena = process.argv.indexOf("--cadena");
const CADENA: CadenaFarmaceutica = iCadena > 0 ? process.argv[iCadena + 1] as CadenaFarmaceutica : CADENA_CLIENTE;
if (!CADENAS_EVALUABLES.includes(CADENA)) {
  console.error(`--cadena debe ser una de: ${CADENAS_EVALUABLES.join(", ")}`);
  process.exit(1);
}

// Prefiere el maestro (datos_maestros/, privado); en el repo público o un
// clon sin maestros cae a la muestra publicada.
function ruta(maestro: string, publicada: string): { ruta: string; muestra: boolean } {
  const m = join(BASE, "datos_maestros", maestro);
  return existsSync(m) ? { ruta: m, muestra: false } : { ruta: join(BASE, publicada), muestra: true };
}

function csv<T>(path: string): T[] {
  return Papa.parse<T>(readFileSync(path, "utf-8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;
}

function cargarFarmacias(): Farmacia[] {
  const raw = readFileSync(ruta("farmacias.csv", "src/data/farmacias.csv").ruta, "utf-8");
  const res = Papa.parse<Record<string, string>>(raw, { header: true, skipEmptyLines: true });
  return res.data
    // coord_dudosa: el local existe, pero su punto no sirve para medir distancias.
    .filter((r) => r.lat && r.lon && r.coord_dudosa !== "1")
    .map((r) => ({
      id: r.id, nombre: r.nombre, cadena: (r.cadena as CadenaFarmaceutica) ?? "Otra",
      direccion: r.direccion, comuna: r.comuna, region: r.region,
      lat: parseFloat(r.lat), lon: parseFloat(r.lon), tipo: r.tipo as Farmacia["tipo"],
      formato: r.formato as Farmacia["formato"], estado: r.estado as Farmacia["estado"],
      cod_comuna: r.cod_comuna ? parseInt(r.cod_comuna, 10) : undefined,
    }));
}

function cargarAnclas() {
  return TIPOS_ANCLA.flatMap((t) => {
    const raw = readFileSync(ruta(`${t}.csv`, `src/data/${t}.csv`).ruta, "utf-8");
    return anclasDeFilas(t, Papa.parse<Record<string, string>>(raw, { header: true, skipEmptyLines: true }).data);
  });
}

const fmtCLP = (v: number) => `$${(v / 1e6).toFixed(1)} M`;
const fmtPct = (v: number) => `${Math.round(v * 100)}%`;

async function main() {
  const arg = process.argv.slice(2).filter((_, i, a) => a[i] !== "--cadena" && a[i - 1] !== "--cadena").join(" ").trim();
  if (!arg) {
    console.error('Uso: npx tsx scripts/evaluar_sitio.ts "<dirección>" | "<lat,lon>"');
    process.exit(1);
  }

  let centro: Punto;
  let etiqueta = arg;
  const coords = arg.match(/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/);
  if (coords) {
    centro = { lat: parseFloat(coords[1]), lon: parseFloat(coords[2]) };
  } else {
    const res = await geocodificar(arg);
    if (res.length === 0) { console.error("Dirección no encontrada."); process.exit(1); }
    centro = { lat: res[0].lat, lon: res[0].lon };
    etiqueta = res[0].displayName;
  }

  console.log(`\n── DOSIER DE SITIO · REALI ─────────────────────────────`);
  console.log(`Sitio: ${etiqueta}`);
  console.log(`Evaluado como: ${tieneRed(CADENA) ? CADENA : "farmacia independiente"}`);
  console.log(`Coordenadas: ${centro.lat.toFixed(5)}, ${centro.lon.toFixed(5)}\n`);

  const farmacias = cargarFarmacias();
  // Prefiere el maestro nacional; si no está (repo público, clon sin
  // datos_maestros/), cae a la muestra publicada y avisa que la cobertura
  // es parcial en vez de reventar con ENOENT.
  const rutasNSE = [
    join(BASE, "datos_maestros/nse_uv.geojson"),
    join(BASE, "public/data/nse_uv.geojson"),
  ];
  const rutaNSE = rutasNSE.find((r) => existsSync(r));
  if (!rutaNSE) {
    console.error("No encontré la capa NSE. Rutas probadas:");
    for (const r of rutasNSE) console.error("  " + r);
    process.exit(1);
  }
  if (rutaNSE !== rutasNSE[0]) {
    console.warn("⚠  Usando la muestra publicada: cobertura limitada a Providencia y Ñuñoa.");
  }
  const capaNSE: CapaNSE = JSON.parse(readFileSync(rutaNSE, "utf-8"));

  const vector = calcularVectorSitio(centro, farmacias, capaNSE, null);
  const rasgos = rasgosDesdeVector(vector, CADENA);

  console.log(`Comuna (UV): ${vector.comuna ?? "s/d"} · NSE del punto: ${vector.nseSitio ?? "s/d"}`);
  console.log(`Hogares a 1 km: ${rasgos.hogares1km.toLocaleString("es-CL")}`);
  for (const r of vector.radios) {
    const propias = r.porCadena[CADENA] ?? 0;
    console.log(`  ${String(r.radioM).padStart(4)} m → ${r.totalFarmacias} farmacias (${propias} ${CADENA}, ${r.totalFarmacias - propias} otras)`);
  }
  const mix = Object.entries(vector.mixNSE).filter(([, v]) => v > 0.005)
    .map(([g, v]) => `${g} ${fmtPct(v)}`).join(" · ");
  console.log(`Mix NSE 1 km: ${mix || "sin datos"}\n`);

  const rm = ruta("modelo_ventas.json", "public/data/modelo_ventas.json");
  const eje = preparaEje(cargarAnclas());
  const modelo: ModeloVentas = conEje(JSON.parse(readFileSync(rm.ruta, "utf-8")), eje);
  const zonas = csv<ZonaDemanda>(ruta("demanda_hex.csv", "public/data/demanda_hex.csv").ruta);
  const rural = csv<DemandaRural>(ruta("demanda_rural.csv", "public/data/demanda_rural.csv").ruta);
  if (rm.muestra) console.warn("⚠  Modelo de ventas con la muestra publicada: demanda solo de Providencia y Ñuñoa.");

  console.log("Estimando la venta de cada farmacia (Huff calibrado)…");
  const base = ventasBase(farmacias, zonas, rural, modelo);
  const ap = simularApertura(centro, CADENA, farmacias, zonas, rural, modelo, base);
  const canib = ap.ventaEstimadaMes > 0 ? ap : null;
  if (canib) {
    const o = canib.origen;
    console.log(`\nVenta mensual estimada: ${fmtCLP(canib.ventaEstimadaMes)} [ESTIMADA, corte ${modelo.fecha_corte}]`);
    console.log(`  sale de: red propia ${fmtCLP(o.propia)} (${fmtPct(canib.pctDesdePropias)}) · otras cadenas ${fmtCLP(o.otrasCadenas)} · independientes ${fmtCLP(o.independientes)}`);
    for (const t of canib.propias.slice(0, 5)) {
      console.log(`  · ${t.farmacia.nombre} a ${t.distanciaM} m: ${fmtCLP(t.ventaAntes)} → ${fmtCLP(t.ventaDespues)} (−${(t.pctCanibalizado * 100).toFixed(1)}%)`);
    }
  } else {
    console.log("\nVenta mensual estimada: s/d (sin demanda modelada en la zona)");
  }

  const pool = ventasEstimadasCadena(farmacias, capaNSE, base, CADENA);
  // sin demanda en la zona, los análogos son de otra comuna: no son referencia
  const pred = canib ? predecirVenta(seleccionarAnalogos(rasgos, pool, 5)) : null;
  if (pred) {
    console.log(`\nReferencia por análogos: ${fmtCLP(pred.ventaEstimadaCLP)} (rango ${fmtCLP(pred.rangoCLP[0])}–${fmtCLP(pred.rangoCLP[1])})`);
    for (const a of pred.analogos) {
      console.log(`  · ${a.tienda.farmacia.nombre} (${a.tienda.farmacia.comuna}) — similitud ${fmtPct(a.similitud)}, venta estimada ${fmtCLP(a.tienda.ventaMensualCLP)}`);
    }
  }

  // sin demanda en la zona, un score con 0 hogares no dice nada
  if (!canib) {
    console.log("\nSCORE: s/d (sin demanda modelada en la zona)");
  } else {
    const score = calcularScore(rasgos, canib, eje(centro), referenciaVenta(modelo, CADENA, farmacias, base), tieneRed(CADENA));
    console.log(`\nSCORE: ${score.score}/100 → ${score.clasificacion}`);
    for (const c of score.componentes) {
      console.log(`  ${c.nombre.padEnd(16)} ${fmtPct(c.valor).padStart(4)} × peso ${fmtPct(c.peso).padStart(3)} — ${c.detalle}`);
    }
  }
  console.log("");
}

main();
