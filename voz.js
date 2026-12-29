// Registro por voz: botón 🎤 que escucha (o recibe texto), entiende la frase y propone los registros.
// Nada se guarda hasta que la persona confirma. Cada app dice qué hay disponible y cómo se guarda en window.APP.voz.
(function (raiz) {
"use strict";
/* ================= Entender la frase ================= */
// Quita tildes sin cambiar el largo del texto, para poder usar las mismas posiciones en ambos
const norm = s => [...String(s || "").normalize("NFC")].map(c => { const b = c.normalize("NFD")[0].toLowerCase(); return b.length === c.length ? b : c; }).join("");
const p2 = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
const NUM = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

function numero(t) {
  t = t.replace(/^\$/, "").replace(/[.,]+$/, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return +t.replace(/[.,]/g, "");
  const v = parseFloat(t.replace(",", ".")); return isNaN(v) ? 0 : v;
}
// Montos: "45 mil", "$45.000", "un millón doscientos", "millón y medio", "45 lucas", "cuarenta y cinco mil"
function montos(n) {
  const T = []; let m; const re = /\$?\s?\d[\d.,]*|[a-zñ]+/g;
  while ((m = re.exec(n))) { const lead = m[0].match(/^\$?\s*/)[0]; const tx = m[0].trim(); T.push({ t: tx.replace(/\s/g, ""), i: m.index + (lead.includes("$") ? 0 : lead.length), f: m.index + m[0].replace(/[.,]+$/, "").length }); }
  const esMil = t => /^(mil|lucas?|k)$/.test(t), esMill = t => /^(millon|millones|palos?)$/.test(t), out = [];
  for (let i = 0; i < T.length;) {
    let j = i, tot = 0, cur = null, min = 0, fuerte = false, fin = -1, mult = 0, curIni = -1;
    for (; j < T.length; j++) {
      const t = T[j].t, sig = T[j + 1] && T[j + 1].t;
      if (j > i && /[;:.!?]/.test(n.slice(T[j - 1].f, T[j].i))) break;
      if (j > i && n.slice(T[j - 1].f, T[j].i).includes(",") && !mult) break;
      if (/\d/.test(t)) { if (cur !== null) break; cur = numero(t); min = 0; if (t[0] === "$" || cur >= 1000) fuerte = true; curIni = j; }
      else if ((t === "un" || t === "una" || t === "uno") && cur === null) { if (sig && esMill(sig)) { cur = 1; min = 0; curIni = j; } else break; }
      else if (NUM[t] != null) { const v = NUM[t]; if (cur !== null && (v >= min || min === 0)) break; if (cur === null) curIni = j; cur = (cur || 0) + v; min = v >= 100 ? 100 : v >= 30 && v % 10 === 0 ? 10 : 0; }
      else if (t === "y" && cur !== null && min === 10 && NUM[sig] < 10) { continue; }
      else if (t === "y" && mult === 1e6 && cur === null && sig === "medio") { tot += 5e5; fin = T[j + 1].f; j += 2; break; }
      else if (t === "medio" && sig && esMill(sig) && cur === null) { tot += 5e5; mult = 1e6; fuerte = true; j++; }
      else if (esMil(t) && mult !== 1000) { tot += (cur === null ? 1 : cur) * 1000; cur = null; min = 0; mult = 1000; fuerte = true; }
      else if (esMill(t) && !mult) { tot += (cur === null ? 1 : cur) * 1e6; cur = null; min = 0; mult = 1e6; fuerte = true; }
      else break;
      fin = T[j].f;
    }
    if (fin < 0) { i++; continue; }
    if (cur !== null) {
      if (mult && (cur < 100 || cur >= 1000)) { j = curIni; fin = T[j - 1].f; } // "45 mil 2 cafés": el 2 no es parte del monto
      else tot += mult === 1e6 ? cur * 1000 : cur;
    }
    if (T[j] && /^(pesos?|cop)$/.test(T[j].t)) { fuerte = true; fin = T[j].f; j++; }
    else if (T[j] && T[j].t === "de" && T[j + 1] && T[j + 1].t === "pesos") { fin = T[j + 1].f; j += 2; }
    const crudo = n.slice(T[i].i, fin);
    if (tot > 0 && !/^20[2-3]\d$/.test(crudo) && n[fin] !== "%") out.push({ i: T[i].i, f: fin, v: Math.round(tot), fuerte });
    i = Math.max(j, i + 1);
  }
  const f = out.filter(x => x.fuerte);
  // Sin "mil" ("gasté 45 en mercado"): nadie paga 45 pesos, son 45 mil
  return f.length ? f : out.map(x => ({ ...x, v: x.v < 1000 ? x.v * 1000 : x.v, supuesto: x.v < 1000 }));
}
function fechas(n, hoy) {
  const H = new Date(hoy + "T12:00:00"), out = [], dia = k => { const d = new Date(H); d.setDate(d.getDate() - k); return iso(d); };
  const palDia = Object.keys(NUM).filter(w => NUM[w] <= 30 && !/^(un|una)$/.test(w)).sort((a, b) => b.length - a.length).join("|");
  const D = `(\\d{1,2}|treinta y uno|primero|${palDia})`, WD = DIAS.join("|"), MS = MES.join("|") + "|setiembre";
  const nd = s => /^\d/.test(s) ? +s : s === "primero" ? 1 : s === "treinta y uno" ? 31 : NUM[s];
  const poner = (re, f) => { n = n.replace(re, (...a) => { const s = a[0], pos = a[a.length - 2], r = f(...a); if (!r) return s; out.push({ i: pos, d: r }); return "\u0001".repeat(s.length); }); };
  poner(/\b(antes de ayer|anteayer|antier|antes de anoche|anteanoche)\b/g, () => dia(2));
  poner(/\b(ayer|anoche)\b/g, () => dia(1));
  poner(/\b(hoy|esta manana|esta tarde|esta noche)\b/g, () => dia(0));
  const fijo = (d, mes, y) => { const f = new Date(y, mes, d, 12); return d >= 1 && f.getDate() === d ? f : null; };
  poner(new RegExp(`\\b(?:el |del )?(?:(?:${WD}) )?(?:dia )?${D} de (${MS})(?: (?:de |del )?(20\\d\\d))?\\b`, "g"), (s, d, mm, y) => {
    const mi = MES.indexOf(mm === "setiembre" ? "septiembre" : mm); let f = fijo(nd(d), mi, y ? +y : H.getFullYear());
    if (f && !y && f - H > 45 * 864e5) f = fijo(nd(d), mi, H.getFullYear() - 1);
    return f && iso(f); });
  poner(new RegExp(`\\b(?:el |del )(?:(?:${WD}) )?(?:dia )?${D}\\b(?![.,]\\d)(?! (?:mil|lucas?|millon|millones|pesos|por ciento|y )|%)`, "g"), (s, d) => {
    let f = fijo(nd(d), H.getMonth(), H.getFullYear()); if (!f || f > H) f = fijo(nd(d), H.getMonth() - 1, H.getFullYear()); return f && iso(f); });
  poner(new RegExp(`\\b(?:el |este )(${WD})(?: pasado)?\\b`, "g"), (s, w) => dia((H.getDay() - DIAS.indexOf(w) + 7) % 7 || (/pasado/.test(s) ? 7 : 0)));
  return { n, out: out.sort((a, b) => a.i - b.i) };
}
const VACIAS = new Set("de del la el los las un una unos unas en a al y o con por para mi mis su sus me le les se lo que fue es son otro otros otra otras gasto gastos casa hogar varios nuestro mes este esta plata pesos pago pagos cosas".split(" "));
const raizPal = w => w.replace(/(es|s)$/, "").replace(/[aeo]$/, "");
const palabras = s => norm(s).split(/[^a-z0-9ñ]+/).filter(w => w.length > 1 && !VACIAS.has(w));
// Palabras de todos los días y el tipo de categoría en la que suelen ir
const PISTAS = [
  [/\b(mercad\w*|supermercado|tienda|verduras?|frutas?|carne|pollo|huevos?|leche|pan|panaderia|arroz|granos|fruver|plaza de mercado|remesa)\b/, /mercado|despensa/],
  [/\b(bus|buses|buseta|taxi|metro|pasajes?|transporte|carrera|colectivo)\b/, /pasaje|transporte|taxi|bus/],
  [/\b(gasolina|tanque\w*|tanquie|combustible|acpm)\b/, /gasolina|combustible|moto|carro|transporte/],
  [/\b(parqueader\w*|parqueo)\b/, /parqueadero|transporte|gasolina/],
  [/\b(almuerz\w*|almorz\w*|almorce|desayun\w*|cen[aeo]\w*|comida|restaurante|domicilios?|hamburguesas?|pizza|perros? calientes?|sushi|corrientazo)\b/, /comida|domicilio|restaurante|almuerzo/],
  [/\b(tinto|cafe|cafes|cafecito|helados?|dulces?|snacks?|mecato|empanadas?|gaseosas?|chicles?|antojos?)\b/, /hormiga|antojo/],
  [/\b(medicinas?|medicamentos?|drogueria|farmacia|pastillas|medico|doctora?|odontolog\w*|examenes|terapia|eps|copago)\b/, /salud|medic/],
  [/\b(ropa|camisas?|camisetas?|pantalon(es)?|zapatos|tenis|vestido|peluqueria|corte de pelo|barberia|unas|maquillaje|shampoo|crema|perfume)\b/, /ropa|cuidado|personal|belleza/],
  [/\b(gimnasio|gym|entrenador)\b/, /gimnasio|gym|deporte/],
  [/\b(guitarra|cuerdas|ensayos?|instrumentos?)\b/, /ensayo|musica/],
  [/\b(cine|fiesta|bar|cervezas?|tragos?|rumba|concierto|paseo|salida|salimos|discoteca|boletas?)\b/, /salida|diversion|ocio/],
  [/\b(celular|plan de datos|recarga|minutos)\b/, /celular/],
  [/\b(internet|wifi)\b/, /internet/],
  [/\b(suscripcion\w*|mensualidad|streaming)\b/, /suscripcion/],
  [/\b(luz|agua|energia|acueducto|alcantarillado|servicios)\b/, /servicios|luz|agua|energia/],
  [/\b(gas)\b/, /\bgas\b|servicios/],
  [/\b(arriendo|alquiler|renta)\b/, /arriendo|alquiler|vivienda/],
  [/\b(administracion|aseo|detergente|jabon|limpieza|escoba|trapero|limpido|mantenimiento)\b/, /aseo|mantenimiento|administracion/],
  [/\b(concentrado|cuido|purina|comida (del|de la|para el|para la) (perr|gat|mascot)\w*|croquetas)\b/, /alimentacion|mascota/],
  [/\b(veterinari\w*)\b/, /veterinari|mascota/], [/\b(vacunas?)\b/, /vacuna/], [/\b(juguetes?)\b/, /juguete/]
];
const USO_CASA = /\b(aport\w*|puse|pase|mande|transferi|gire|di|consigne)\b/;
function categoria(n, cats, aprendido) {
  let mejor = null, top = 0; const ws = palabras(n), rs = ws.map(raizPal);
  cats.forEach(c => {
    const nc = norm(c.nombre + " " + (c.grupo || "")); let p = 0;
    if (c.key === "casa") { if (USO_CASA.test(n) && /\b(casa|hogar)\b/.test(n)) p = 9; }
    else {
      palabras(c.nombre).forEach(w => { if (rs.includes(raizPal(w))) p += 3; });
      PISTAS.forEach(([a, b]) => { if (a.test(n) && b.test(nc)) p += b.test(norm(c.nombre)) ? 2 : 1; });
      ws.forEach(w => { if (aprendido && Object.prototype.hasOwnProperty.call(aprendido, w) && aprendido[w] === c.nombre) p += 5; });
    }
    if (p > top) { top = p; mejor = c; }
  });
  return mejor;
}
// ¿Aparece en la frase alguna palabra propia de este nombre? (cuentas, tarjetas, deudas, emprendimientos)
const GENER = /^(tarjeta|credito|debito|cuenta|ahorros?|corriente|banco|prestamo|deuda|efectivo)$/;
const nombrado = (n, lista, f) => { const ws = palabras(n); let m = null, top = 0; lista.forEach(x => { const p = palabras(f(x)).filter(w => !GENER.test(w) && ws.includes(w)).length; if (p > top) { top = p; m = x; } }); return m; };

const RE_PAGO = /\b(?:(?:pagu?e|pago|pagado|pagando) )?(?:con|en|por|a) (?:la |el |mi |una )?(?:tarjeta(?: de| con)?(?: la| el)? ?)?(?:credito|debito|efectivo|transferencia|nequi|daviplata|pse|qr|llave)\b|\bcon (?:la |mi |una )?tarjeta\b|\b(?:pedi |con )?factura electronica(?: a mi nombre)?\b|\bpor transferencia\b/g;
const V_GASTO = /\b(gast\w*|pag(ue|o|amos)|compr\w*|cost\w*|me salio|salio|tanque\w*|almorce|mercamos|mercamos|invert\w*|se me fue\w*)\b/;
function pagoDe(n, ctx) {
  if (/\befectivo\b/.test(n)) return { pago: "" };
  const tcs = ctx.tcs || [], t = /\bcon\b/.test(n) && nombrado(n.slice(n.search(/\bcon\b/)), tcs, x => x.nombre);
  if (t && !/\bdebito\b/.test(n)) return { pago: t.id, frase: palabras(t.nombre) };
  if (/\b(tarjeta de credito|con (la |mi )?(tarjeta )?(de )?credito|a credito)\b/.test(n)) return { pago: tcs.length ? tcs[0].id : "__tc", duda: tcs.length > 1 ? "¿Con cuál tarjeta fue?" : "" };
  if (/\b(debito|transferencia|transferi|nequi|daviplata|pse|qr|llave)\b/.test(n)) return { pago: "deb" };
  if (/\bcon (la |mi |una )?tarjeta\b/.test(n)) return { pago: "deb", duda: "¿La tarjeta fue débito o crédito?" };
  return null;
}
// ---- Billeteras: personal, hogar, o la de un negocio / plata que dan para manejar ----
const patBil = e => palabras(e.nombre).map(w => (/^3d$/.test(w) ? "3d" : raizPal(w).replace(/[^a-z0-9ñ]/g, "") + "(?:[aeo]?s?|es)")).filter(w => w.length > 2 || w === "3d");
const reBil = e => { const w = patBil(e); return w.length ? new RegExp(`(?:\\b(?:de|del|en|para|por|a|al)\\s+)?(?:\\b(?:la|el|las|los|mi)\\s+)?(?:\\b(?:billetera|cuenta|plata|negocio)\\s+(?:de\\s+)?(?:la\\s+|las\\s+|el\\s+|los\\s+)?)?\\b(?:${w.join("|")})\\b`, "g") : null; };
const RE_PERS = /^\s*personal\b|\b(?:en|a|de|para) (?:lo |la |mi )?(?:billetera |cuenta |plata )?personal\b/;
const RE_HOGAR = /^\s*(?:hogar|casa)\b|\b(?:en|de|del|para) (?:el |la |lo de la )?(?:billetera del? )?(?:casa|hogar)\b/;
// Devuelve { b, i }: id de billetera, "hogar" o "" (personal), y en qué parte de la frase se dijo
function billeteraDe(n, ctx) {
  let m = null, top = 0; (ctx.empr || []).forEach(e => { const re = reBil(e); if (!re) return; const h = n.match(re); if (h && h.length > top) { top = h.length; m = { b: e.id, i: n.search(re) }; } });
  if (m) return m;
  if ((ctx.empr || []).length === 1 && /\b(emprendimiento|negocio)\b/.test(n)) return { b: ctx.empr[0].id, i: n.search(/\b(emprendimiento|negocio)\b/) };
  let i = n.search(RE_PERS); if (i >= 0) return { b: "", i };
  if (ctx.kind === "personal" && !USO_CASA.test(n)) { i = n.search(RE_HOGAR); if (i >= 0) return { b: "hogar", i }; }
  return null;
}
const RE_ENTRA = /\bme (pag(o|aron)|pas(o|aron)|d(io|ieron)|mand(o|aron)|consign\w*|transfir\w*|entr(o|aron)|lleg(o|aron)|depositaron|gir(o|aron)|abon(o|aron)|devolvi\w*)\b|\brecibi\b|\bcobre\b|\b(entro|entraron|llego|llegaron|vendi|vendimos|venta|ventas)\b/;
// Qué pasó en una billetera: entra, parte, gasto, devuelve, socio, mepague
function opDe(n, e) {
  if (/\bme pague\b|\bsaque\b.*\bpara mi\b/.test(n)) return "mepague";
  if (e.encargo && /\b(devolvi|devolvimos|regrese|entregue)\b/.test(n)) return "devuelve";
  if (e.conjunto && /\b(mi|la) parte\b/.test(n) && RE_ENTRA.test(n)) return "parte";
  if (e.conjunto && /\ble (pase|di|transferi|mande|gire|consigne|entregue)\b/.test(n)) return "socio";
  if (RE_ENTRA.test(n) && !/^\s*(gaste|pague|compre)\b/.test(n)) return "entra";
  return V_GASTO.test(n) ? "gasto" : "";
}
function tipoDe(n, ctx) {
  const sinPago = n.replace(RE_PAGO, " ");
  const fondo = /\bimprevistos?\b/.test(n) ? "imprevistos" : /\boxigeno\b/.test(n) ? "oxigeno" : ctx.kind === "personal" && /\b(cuenta de retiro|para (el |mi )?retiro|al retiro|pension)\b/.test(n) ? "retiro" : ctx.kind === "personal" && /\binver(sion|ti)\w*\b/.test(n) ? "inversion" : "";
  const saca = /\b(saque|sacamos|use|usamos|gast\w*|retire|retiramos|cogi|cogimos)\b/.test(n);
  if (fondo && fondo !== "inversion" || fondo === "inversion" && !saca) return { tipo: saca ? "retiro" : "aporte", cta: fondo };
  if (ctx.kind === "hogar") {
    if (/\bme (pag(o|aron)|consign|lleg|entr|transfir)|\bsueldo\b|\bahorr(e|amos)\b/.test(n) || (USO_CASA.test(n) && /\b(para|a) (la casa|el hogar|el fondo)\b/.test(n) && !V_GASTO.test(n))) return { tipo: "personal" };
    return { tipo: "gasto", seguro: V_GASTO.test(n) };
  }
  const entra = /\bme (pag(o|aron)|pas(o|aron)|mand(o|aron)|consign\w*|transfir\w*|entr(o|aron)|lleg(o|aron)|gane|depositaron|giraron|abon(o|aron))\b|\brecibi\b|\bcobre\b|\bme cay(o|eron)\b|\b(entro|entraron|llego|llegaron)\b/.test(n);
  const vende = /\b(vendi|vendimos|venta|ventas|rendimientos?|intereses|bono|premio)\b/.test(n);
  if (/\bme prest(o|aron)\b|\bpedi prestad/.test(n)) return { tipo: "ingreso", clase: "prestamo" };
  if (/\bpreste\b|\ble di prestad/.test(n)) return { tipo: "preste" };
  if (/\bme (devolvi|reembols)\w*|\bme pag(o|aron) lo que me debia/.test(n)) return { tipo: "ingreso", clase: (ctx.prestamos || []).length ? "reembolso" : "regalo" };
  if (/\bme (regal(o|aron)|dieron|dio)\b|\bde regalo\b.*\bme\b/.test(n)) return { tipo: "ingreso", clase: "regalo" };
  if (entra && !/^\s*(gaste|pague|compre)\b/.test(n)) return { tipo: "ingreso", clase: vende ? "otro" : "trabajo" };
  if (vende) return { tipo: "ingreso", clase: "otro" };
  if (/\b(sueldo|salario|mi quincena)\b/.test(n) && !V_GASTO.test(n)) return { tipo: "ingreso", clase: "trabajo" };
  const ds = ctx.deudas || [];
  if (ds.length) { const d = nombrado(sinPago.split(/\bcon (?:la|mi|el) /)[0], ds, x => x.nombre);
    if (/\babon(e|amos|o)\b/.test(n) || /\b(pague|pago)\b(?: \S+){0,4}? (?:de )?(?:la|mi|el|una|a la|al) (?:cuota|tarjeta|deuda|credito|prestamo)\b/.test(sinPago.replace(/\s+/g, " ")) || /\bcuota\b/.test(n) || (d && /\bpague\b/.test(n))) return { tipo: "abono", deuda: (d || (ds.length === 1 ? ds[0] : null) || {}).id || "" }; }
  if (/\b(ahorr(e|o|amos)|(guarde|aparte)\b.*\bahorr\w*)\b/.test(n) || /\b(guarde|aparte)\b/.test(n) && !V_GASTO.test(n)) return { tipo: "aporte", cta: "ahorro" };
  return { tipo: "gasto", seguro: V_GASTO.test(n) };
}
const LIMPIA_INI = /^(?:[\s,.;:\u0001-]+|(?:y|e|paso|pasaron|pase|mando|mandaron|mande|devolvi|vendimos|luego|despues|tambien|ademas|entonces|bueno|que|yo|me|nos|le|les|se|lo|la|el|los|las|un|una|unos|unas|en|de|del|a|al|por|para|con|gast\w+|gasto|pague|pago|pagaron|pagamos|pagado|compre|compramos|compro|costo|costaron|salio|fue|fueron|anota|anotar|anotame|registra|registrar|agrega|pon|hice|di|dieron|dio|puse|regalo|regalaron|presto|prestaron|preste|devolvio|devolvieron|consigno|consignaron|transfirio|transfirieron|entro|entraron|llego|llegaron|recibi|cobre|gane|abone|vendi|ahorre|aparte|guarde|meti|metimos|saque|sacamos|use|usamos|luisa|andres)(?![a-z0-9ñ]))+/;
const LIMPIA_FIN = /(?:[\s,.;:\u0001-]+|(?<![a-z0-9ñ])(?:y|e|paso|pasaron|mando|mandaron|vendimos|luego|despues|tambien|ademas|me|nos|le|les|se|lo|la|el|los|las|un|una|en|de|del|a|al|por|para|con|gast\w+|pague|pago|pagaron|pagamos|compre|costo|costaron|fue|fueron|regalo|regalaron|presto|prestaron|preste|devolvio|devolvieron|consigno|consignaron|transfirio|transfirieron|entro|entraron|llego|llegaron|vendi|luisa|andres))+$/;
function pelar(s) { let n = norm(s), a = 0, b = s.length; const i = n.match(LIMPIA_INI); if (i) a = i[0].length; n = n.slice(a); const f = n.match(LIMPIA_FIN); if (f) b -= f[0].length; return a >= b ? "" : s.slice(a, b).replace(/[\u0001]/g, " ").replace(/\s+/g, " ").trim(); }
const mayus = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// Devuelve la lista de registros que propone la frase
function interpretar(texto, ctx) {
  texto = String(texto || "").normalize("NFC").replace(/\s+/g, " ").trim()
    .replace(/(^|[^\wñ])(?:3|tres)[ -]?d(?![\wñáéíóú])/gi, "$13D").replace(/(impresi[oó]n(?:es)?(?: en)?) (?:3|tres) de(?![\wñáéíóú])/gi, "$1 3D");
  const F = fechas(norm(texto), ctx.hoy), n = F.n, ms = montos(n.replace(/\b3d\b/g, "xx")), out = [];
  if (!ms.length) return out;
  // Corta la frase en un pedazo por cada monto
  const cortes = [0];
  for (let i = 0; i < ms.length - 1; i++) {
    const a = ms[i].f, b = ms[i + 1].i, medio = n.slice(a, b), re = /[,;.]| (?:y|luego|despues|tambien|ademas|mas) /g; let m, u = -1, largo = 0;
    while ((m = re.exec(medio))) { u = m.index; largo = m[0].length; re.lastIndex = m.index + 1; }
    cortes.push(u >= 0 ? a + u + (largo > 1 ? 1 : largo) : /^\s*(en|de|por|para|del|con|a)\b/.test(medio) || !medio.trim() ? b : a);
  }
  cortes.push(n.length);
  const segs = ms.map((m, i) => ({ m, a: cortes[i], b: cortes[i + 1], n: n.slice(cortes[i], cortes[i + 1]) }));
  const pagos = segs.map(s => pagoDe(s.n, ctx)), dichos = pagos.filter(Boolean);
  let fecha = null, tipo = null, quien = null;
  // "En <billetera>: me pasaron 500 y gasté 80" → lo que se dice al comienzo vale para toda la frase
  const enc = billeteraDe(segs[0].n, ctx), verbo = segs[0].n.search(new RegExp(V_GASTO.source + "|" + RE_ENTRA.source));
  const cabeza = enc && enc.i <= 1 + segs[0].n.search(/\S/) + 12 && enc.i < segs[0].m.i && (verbo < 0 || enc.i < verbo) ? enc.b : ctx.bil || null;
  const porId = id => (ctx.empr || []).find(e => e.id === id);
  segs.forEach((s, i) => {
    const fs = F.out.filter(f => f.i >= s.a && f.i < s.b); if (fs.length) fecha = fs[0].d;
    const dicha = billeteraDe(s.n, ctx); let b = dicha ? dicha.b : cabeza, sueldo = false;
    if (b && ctx.kind === "hogar") b = "personal"; else if (b === "" && ctx.kind === "hogar") b = "personal";
    let t = null; let eb = porId(b);
    // "Me pagó <quien me da la plata>" es mi sueldo, no plata para manejar
    if (eb && eb.encargo && /\bme pag(o|aron)\b|\b(sueldo|salario|quincena|nomina)\b/.test(s.n) && !/\bcompras?\b/.test(s.n)) { sueldo = true; b = ""; t = { tipo: "ingreso", clase: "trabajo" }; }
    else if (eb) { let op = opDe(s.n, eb), duda = false; if (!op) { if (tipo && tipo.tipo === "bil" && tipo.empr === b) op = tipo.op; else { op = "gasto"; duda = true; } } t = { tipo: "bil", op, empr: b, duda }; }
    else if (b === "personal") t = { tipo: "personal" };
    else { t = tipoDe(s.n, ctx); if (t.tipo === "gasto" && !t.seguro && tipo && tipo.tipo !== "gasto" && dicha === null && !(["bil", "personal"].includes(tipo.tipo) && categoria(s.n, ctx.cats, ctx.aprendido))) { t = tipo; if (t.empr) { b = t.empr; eb = porId(b); } } }
    tipo = t;
    const x = { tipo: t.tipo, monto: s.m.v, fecha: fecha || ctx.hoy, avisos: [], det: "", bil: b === null ? "" : b, txt: texto.slice(s.a, s.b).trim() };
    if (sueldo) x.avisos.push("Lo puse como un pago tuyo. Si es plata para manejar o comprar, cambia la billetera.");
    if (s.m.supuesto) x.avisos.push("Entendí miles: revisa el monto.");
    // Lo que queda al quitar monto, forma de pago, fecha y verbos es el detalle
    const o = texto.slice(s.a, s.b).split(""); const borrar = (p, l) => { for (let z = p; z < p + l; z++) if (o[z] !== undefined) o[z] = " "; };
    borrar(s.m.i - s.a, s.m.f - s.m.i); for (let z = 0; z < s.n.length; z++) if (s.n[z] === "\u0001") o[z] = " ";
    let m; RE_PAGO.lastIndex = 0; while ((m = RE_PAGO.exec(s.n))) borrar(m.index, m[0].length);
    const pg = pagos[i] || (dichos.length === 1 ? dichos[0] : null);
    if (pg && pg.frase) { const c = s.n.search(/\bcon\b/); if (c >= 0) borrar(c, s.n.length - c); }
    (ctx.empr || []).filter(e => e.id === b || sueldo).forEach(e => { const re = reBil(e); while (re && (m = re.exec(s.n))) borrar(m.index, m[0].length); });
    if (dicha && !dicha.b) { m = s.n.match(RE_PERS); if (m) borrar(m.index, m[0].length); } if (b === "hogar" && (m = s.n.match(RE_HOGAR))) borrar(m.index, m[0].length);
    const resto = o.join("").replace(/^[\s:,.]+/, ""); x.det = mayus(pelar(resto));
    if (x.tipo === "bil") {
      x.op = t.op; x.empr = b; if (t.duda) x.avisos.push("No supe si entró o salió: revísalo."); if (["parte", "socio", "mepague", "devuelve"].includes(x.op)) x.det = "";
      const cs = ctx.cuentas || [], ct = /\befectivo\b/.test(s.n) ? cs.find(c => c.efectivo) : nombrado(s.n, cs.filter(c => !c.efectivo), c => c.nombre);
      x.cta = ct ? ct.id : x.op === "gasto" && pg && (ctx.tcs || []).some(c => c.id === pg.pago) ? "tc:" + pg.pago : (eb || {}).cta || "";
      if (x.op === "gasto") x.fe = /factura electronica/.test(s.n) || !eb.encargo && !(ct && ct.efectivo);
    }
    if (x.tipo === "gasto") {
      const c = categoria(norm(resto) + (/\b(casa|hogar)\b/.test(s.n) && USO_CASA.test(s.n) ? " " + s.n : ""), ctx.cats, ctx.aprendido); x.cat = c ? c.id : ""; x.catAdiv = x.cat;
      if (!c && b !== "hogar") x.avisos.push("No supe en qué categoría va: elígela.");
      if (ctx.kind === "personal") { x.pago = pg ? pg.pago : "deb"; x.fe = /factura electronica/.test(s.n); if (!pg && b !== "hogar") x.avisos.push("No dijiste cómo pagaste: puse débito."); else if (pg && pg.duda) x.avisos.push(pg.duda); }
    }
    if (ctx.kind === "hogar") {
      const L = /\bluisa\b/.test(s.n), A = /\bandres\b/.test(s.n); if (L !== A) quien = L ? "L" : "A"; else if (/\b(yo|pague|gaste|compre|puse|meti)\b/.test(s.n)) quien = null;
      x.quien = quien || ctx.yo || "L"; if (!quien && !ctx.yo) x.avisos.push("Revisa quién lo pagó.");
    }
    if (t.cta) x.cta = t.cta;
    if (x.tipo === "aporte" || x.tipo === "retiro") x.det = x.tipo === "retiro" ? mayus(pelar(norm(resto) && resto.replace(/\b(del?|al?) (la |el )?(fondo|cuenta|reserva)( de)?( los| el)? (imprevistos?|ox[ií]geno|retiro|inversi[oó]n)/i, " ").replace(/\b(de |del |a )?(los )?(imprevistos?|ox[ií]geno)\b/i, " "))) : "";
    if (x.tipo === "ingreso") {
      x.clase = t.clase;
      if (t.clase !== "prestamo") { const ct = /\befectivo\b/.test(s.n) ? (ctx.cuentas || []).find(c => c.efectivo) : nombrado(s.n, (ctx.cuentas || []).filter(c => !c.efectivo), c => c.nombre); if (ct) x.cuenta = ct.id; }
      if (t.clase === "reembolso") { const p = nombrado(s.n, ctx.prestamos, q => q.persona); x.prest = p ? p.id : ""; if (!p) x.avisos.push("¿Quién te devolvió la plata? Elígelo."); }
    }
    if (x.tipo === "abono") { x.deuda = t.deuda; if (!t.deuda) x.avisos.push("¿A cuál deuda fue? Elígela."); }
    if (x.tipo === "preste") {
      const r = resto.replace(/\s+/g, " "), nr = norm(r), q = nr.match(/\ba (.+?)(?= para | por | de |$)/), c = nr.match(/ (?:para|por) (.+)$/);
      x.persona = q ? mayus(pelar(r.slice(q.index + 2, q.index + 2 + q[1].length))) : ""; x.det = c ? mayus(pelar(r.slice(c.index + c[0].length - c[1].length))) : ""; if (!x.persona) x.avisos.push("¿A quién le prestaste?");
    }
    // Con varias billeteras, si no se dijo cuál y no es claro, hay que elegirla
    if (ctx.kind === "personal" && b === null && (ctx.empr || []).length && (x.tipo === "gasto" && !x.cat || x.tipo === "ingreso" && !/\bme pag(o|aron)\b|\b(sueldo|salario|quincena)\b/.test(s.n) && ["trabajo", "otro", "regalo"].includes(x.clase))) { x.bil = null; x.avisos = x.avisos.filter(a => !/categoría/.test(a)); x.avisos.unshift("¿De cuál billetera es? Tócala arriba."); }
    if (b === "hogar") x.tipo = "hogar";
    if (x.fecha > ctx.hoy) x.avisos.push("La fecha es más adelante: revísala.");
    out.push(x);
  });
  return out;
}
if (typeof module !== "undefined" && module.exports) { module.exports = { interpretar, montos: s => montos(norm(s)).map(x => x.v) }; return; }

/* ================= Pantalla ================= */
const APP = raiz.APP; if (!APP || !APP.voz) return;
const V = APP.voz, H = APP.kind === "hogar", Rec = raiz.SpeechRecognition || raiz.webkitSpeechRecognition;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pesos = n => "$" + String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const ctxt = () => Object.assign({ kind: APP.kind, hoy: iso(new Date()), yo: H ? localStorage.getItem("finanzasQuien") : APP.persona }, V.ctx());
const EJ = H ? ["Pagué 180 mil de mercado", "Andrés pagó 95 mil de internet ayer", "Metimos 100 mil a imprevistos"]
  : (V.ctx().empr || []).length ? (e => ["Gasté 45 mil en almuerzo con débito", `En ${e.nombre} me ${e.encargo ? "pasaron" : "entraron"} 300 mil y gasté 80 mil en materiales`, "Compré 60 mil de mercado para la casa"])(V.ctx().empr[0])
  : ["Gasté 45 mil en almuerzo con débito", "Ayer 12 mil en bus y 8 mil en un café, en efectivo", "Me pagaron 800 mil de una clase"];

const css = document.createElement("style");
css.textContent = `#vozFab{position:fixed;right:16px;bottom:calc(84px + env(safe-area-inset-bottom));width:58px;height:58px;border-radius:50%;border:0;background:var(--pri);color:#fff;font-size:26px;box-shadow:0 8px 24px rgba(0,0,0,.28);z-index:30;cursor:pointer}
@media(max-width:819px){body{padding-bottom:160px}}
@media(min-width:820px){#vozFab{bottom:24px;right:24px}}
#vozPanel{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:90;display:flex;align-items:flex-end;justify-content:center}
#vozPanel .vz{background:#fff;color:var(--ink);max-width:560px;width:100%;max-height:92vh;overflow:auto;border-radius:20px 20px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom))}
@media(min-width:820px){#vozPanel{align-items:center}#vozPanel .vz{border-radius:20px}}
#vozPanel .vh{display:flex;justify-content:space-between;align-items:center;font-size:18px;font-weight:800}
#vozMic{display:block;margin:14px auto 6px;width:84px;height:84px;border-radius:50%;border:0;background:var(--pri);color:#fff;font-size:36px;cursor:pointer}
#vozMic.on{background:var(--bad);animation:vzp 1.2s infinite}@keyframes vzp{50%{box-shadow:0 0 0 16px rgba(220,38,38,.18)}}@media(prefers-reduced-motion:reduce){#vozMic.on{animation:none}}
#vozEst{text-align:center;font-weight:700;margin-bottom:8px}
#vozTxt{width:100%;font:inherit;border:1.5px solid var(--soft);border-radius:12px;padding:10px;min-height:64px;resize:vertical;color:var(--ink)}
.vzc{border:1.5px solid var(--soft);border-radius:16px;padding:12px;margin-top:12px}.vzc .t{display:flex;gap:8px;align-items:center}.vzc .t select{font-weight:700}
.vzc .g{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.vzc label{font-size:12px;color:var(--muted);font-weight:600;display:flex;flex-direction:column;gap:3px;min-width:0}.vzc label.w{grid-column:1/-1}.vzc label.k{flex-direction:row;align-items:center;grid-column:1/-1;font-size:14px}
.vzb{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.vzb button{border:1.5px solid var(--soft);background:#fff;color:var(--ink);border-radius:999px;padding:7px 12px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}.vzb button.on{background:var(--pri);border-color:var(--pri);color:#fff}.vzb.f button{border-color:var(--warn)}
.vzc input.money{width:100%;font-weight:800;font-size:17px}.vzc .av{background:var(--warnsoft);border-radius:10px;padding:6px 10px;font-size:13px;margin-top:8px}.vzc .er{background:var(--badsoft);border-radius:10px;padding:6px 10px;font-size:13px;margin-top:8px}
#vozToast{position:fixed;left:50%;transform:translateX(-50%);bottom:150px;background:#1f2937;color:#fff;padding:10px 12px 10px 16px;border-radius:14px;font-size:14px;z-index:98;display:flex;gap:12px;align-items:center;width:max-content;max-width:92vw}#vozToast button{background:#fff;color:#1f2937;border:0;border-radius:10px;padding:8px 12px;font:inherit;font-weight:700;cursor:pointer}`;
document.head.appendChild(css);
const fab = document.createElement("button"); fab.id = "vozFab"; fab.type = "button"; fab.textContent = "🎤"; fab.title = "Anotar hablando"; fab.setAttribute("aria-label", "Anotar hablando");
document.body.appendChild(fab);

let el = null, rec = null, oyendo = false, items = [], grupo = 0;
const $ = s => el && el.querySelector(s);
const estado = t => { if (el) $("#vozEst").textContent = t; };
function abrir(callado) {
  if (el) return; items = []; grupo = 0;
  el = document.createElement("div"); el.id = "vozPanel";
  el.innerHTML = `<div class="vz" role="dialog" aria-modal="true" aria-label="Anotar hablando"><div class="vh"><span>🎤 Anotar hablando</span><button class="btn small ghost" id="vozX">Cerrar</button></div>
   ${Rec ? `<button id="vozMic" type="button" aria-label="Hablar o parar">🎤</button>` : ""}<div id="vozEst" aria-live="polite">${Rec ? "Toca el micrófono y habla" : "Este navegador no escucha. Escribe la frase, o usa el micrófono del teclado del celular."}</div>
   <textarea id="vozTxt" aria-label="Lo que dijiste" placeholder="Aquí aparece lo que digas. También puedes escribirlo."></textarea>
   <div class="actions"><button class="btn ghost" id="vozVer">✨ Acomodar</button></div>
   <div id="vozEj" class="help" style="margin-top:12px"><b>Ejemplos:</b><br>${EJ.map(e => "“" + esc(e) + "”").join("<br>")}</div>
   <div id="vozItems"></div>
   ${Rec ? `<p class="help" style="margin:12px 0 0">🔒 Para pasar tu voz a texto, el navegador puede enviar el audio a su propio servicio (en Chrome, el de Google). La app no graba ni guarda el audio, solo lo que confirmes.</p>` : ""}</div>`;
  document.body.appendChild(el);
  el.addEventListener("click", e => { if (e.target === el && !items.length || e.target.id === "vozX") cerrar(); });
  el.addEventListener("keydown", e => { if (e.key === "Escape") cerrar(); });
  $("#vozVer").onclick = () => { parar(); acomodar(); };
  if (Rec) { $("#vozMic").onclick = () => oyendo ? parar() : escuchar(); if (!callado) escuchar(); } else $("#vozTxt").focus();
}
function cerrar() { if (rec) { rec.onend = rec.onresult = rec.onerror = null; try { rec.abort(); } catch (e) {} } rec = null; oyendo = false; if (el) el.remove(); el = null; fab.focus(); }
function parar() { if (rec && oyendo) try { rec.stop(); } catch (e) {} }
const ERR = { "not-allowed": "No hay permiso para el micrófono. Toca el candado junto a la dirección (o los permisos de la app en el celular) y permite el micrófono.", "service-not-allowed": "El navegador no dejó usar el reconocimiento de voz. Escribe la frase o usa el micrófono del teclado.",
  "no-speech": "No te escuché. Toca el micrófono e intenta otra vez.", "audio-capture": "No encontré un micrófono en este aparato.", network: "Para escucharte se necesita internet. Mientras tanto puedes escribir la frase.", "language-not-supported": "Este navegador no entiende español por voz. Escribe la frase." };
function escuchar() {
  if (rec) return; let dicho = "", error = ""; leer();
  const r = rec = new Rec(); r.lang = "es-CO"; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  r.onstart = () => { oyendo = true; $("#vozMic").classList.add("on"); estado("Te escucho…"); };
  // En Android a veces llega la misma frase repetida o acumulada: se queda la más completa
  r.onresult = e => { let t = ""; for (let i = 0; i < e.results.length; i++) { const s = e.results[i][0].transcript.trim(); if (!s) continue; const a = norm(t), b = norm(s); t = !t || b.startsWith(a) ? s : a.endsWith(b) ? t : t + " " + s; } dicho = t; $("#vozTxt").value = t; };
  r.onerror = e => { error = e.error; };
  r.onend = () => { rec = null; oyendo = false; if (!el) return; $("#vozMic").classList.remove("on");
    if (dicho) { grupo++; acomodar(); } else estado(error === "aborted" ? "Toca el micrófono y habla" : ERR[error] || ERR["no-speech"]); };
  try { r.start(); } catch (e) { rec = null; estado(ERR["service-not-allowed"]); }
}
function acomodar() {
  const t = $("#vozTxt").value.trim(); if (!t) { estado("Primero di o escribe algo."); return; }
  leer(); const nuevos = interpretar(t, ctxt()).map(x => Object.assign(x, { g: grupo }));
  if (!nuevos.length) { estado("No escuché el valor. Dilo con el monto, por ejemplo: “" + EJ[0] + "”."); return; }
  if (H) nuevos.forEach(x => { x.bil = x.tipo === "personal" ? "personal" : "hogar"; });
  estado("Revisa y guarda:");
  // Si se vuelve a acomodar el mismo dictado, primero vuelve lo que ese dictado había reemplazado
  let previos = items.flatMap(x => x.g !== grupo ? [x] : x.antes || []);
  nuevos.forEach((x, i) => {
    // Repetir un gasto en otro dictado es corregirlo: queda el último. Dentro de la misma frase pueden ser dos: quedan y se avisa.
    const y = previos.find(p => !p.dos && mismo(p, x)); if (y) { x.antes = [y]; previos = previos.filter(p => p !== y); }
    x.rep = nuevos.slice(0, i).some(p => mismo(p, x));
  });
  items = previos.concat(nuevos); pintar();
}
const entraPlata = x => x.tipo === "ingreso" || x.tipo === "bil" && ["entra", "parte"].includes(x.op);
// ¿Parece el mismo registro dicho dos veces? Mismo valor, fecha y detalle, aunque cambie la billetera
function mismo(a, b) {
  if (a.monto !== b.monto || a.fecha !== b.fecha || entraPlata(a) !== entraPlata(b) || (a.persona || "") !== (b.persona || "") || (a.quien || "") !== (b.quien || "")) return false;
  const A = palabras(a.det).map(raizPal), B = palabras(b.det).map(raizPal), [c, l] = A.length < B.length ? [A, B] : [B, A]; return c.every(w => l.includes(w));
}
// Pasar un registro a otra billetera
function cambiarBil(x, b) {
  const c = ctxt(), e = c.empr.find(y => y.id === b), entra = x.tipo === "ingreso" || x.tipo === "bil" && ["entra", "parte"].includes(x.op); x.error = ""; x.avisos = [];
  if (b === "hogar" || b === "personal") x.tipo = b;
  if (b === "hogar" && H) x.tipo = "gasto";
  if (e) { x.op = entra ? "entra" : "gasto"; x.tipo = "bil"; x.empr = b; x.cta = x.cuenta || e.cta || ""; x.fe = !e.encargo; }
  if (b === "" && !["ingreso", "gasto", "aporte", "retiro", "preste", "abono"].includes(x.tipo)) x.tipo = entra ? "ingreso" : "gasto";
  if (x.tipo === "ingreso") x.clase = x.clase || "trabajo";
  if (x.tipo === "gasto") { if (!x.cat) { const k = categoria(norm(x.det || x.txt), c.cats, c.aprendido); x.cat = x.catAdiv = k ? k.id : ""; } if (x.pago === undefined) x.pago = "deb"; if (H && !x.quien) x.quien = c.yo || "L"; }
  x.bil = b;
}
function chips(x, i, c) {
  const ent = x.tipo === "ingreso" || x.tipo === "bil" && ["entra", "parte"].includes(x.op);
  const L = H ? [["hogar", "🏡 Hogar"], ["personal", "👤 Lo mío"]] : [["", "👤 Personal"], ...c.empr.map(e => [e.id, e.ico + " " + e.nombre]), ...(ent ? [] : [["hogar", "🏡 Hogar"]])];
  return `<div class="vzb ${x.bil === null ? "f" : ""}" role="group" aria-label="¿De cuál billetera es?">${L.map(o => `<button type="button" data-b="${i}" data-v="${esc(o[0])}" class="${x.bil === o[0] ? "on" : ""}" aria-pressed="${x.bil === o[0]}">${esc(o[1])}</button>`).join("")}</div>`;
}
const op = (v, t, sel) => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(t)}</option>`;
const campo = (i, k, t, h, w) => `<label class="${w ? "w" : ""}">${t}${h.replace("@", `data-i="${i}" data-k="${k}"`)}</label>`;
const sel = (i, k, t, ops, w) => campo(i, k, t, `<select class="txt" @>${ops}</select>`, w);
function pintar() {
  const c = ctxt(), TT = H ? [["gasto", "🧾 Gasto de la casa"], ["aporte", "⬆️ Meter a cimientos"], ["retiro", "⬇️ Usar de cimientos"]]
    : [["gasto", "🧾 Gasto"], ["ingreso", "💵 Me entró plata"], ["aporte", "🌱 Ahorro"], ["retiro", "⬇️ Usé de mis cimientos"], ["preste", "🤝 Presté plata"], ...(c.deudas.length ? [["abono", "💳 Abono a deuda"]] : [])];
  const CT = [["imprevistos", "Imprevistos"], ["oxigeno", "Oxígeno"], ...(H ? [] : [["retiro", "Retiro"], ["inversion", "Inversión"]])];
  const card = (x, i) => { let f = "";
    if (x.tipo === "gasto") {
      f += sel(i, "cat", "¿En qué categoría?", `<option value="">— Elige —</option>` + c.cats.map(y => op(y.id, (y.grupo ? y.grupo + " · " : "") + y.nombre, x.cat)).join("") + (H ? "" : op("__otro", "➕ Otro gasto (no planeado)", x.cat)), 1);
      if (!H) { f += sel(i, "pago", "¿Cómo pagaste?", op("deb", "🏦 Débito o transferencia", x.pago) + op("", "💵 Efectivo", x.pago) + c.tcs.map(d => op(d.id, "💳 " + d.nombre, x.pago)).join("") + op("__tc", "💳 Otra tarjeta de crédito…", x.pago), 1);
        if (x.pago === "") f += `<label class="k"><input type="checkbox" data-i="${i}" data-k="fe" ${x.fe ? "checked" : ""}> 🧾 Pedí factura electrónica a mi nombre</label>`; }
    } else if (x.tipo === "ingreso") {
      f += sel(i, "clase", "¿Qué fue?", [["trabajo", "💼 Pago por mi trabajo"], ["otro", "📈 Otro ingreso (venta, bono)"], ["regalo", "🎁 Regalo"], ["prestamo", "🏦 Me prestaron plata"], ...(c.prestamos.length ? [["reembolso", "↩️ Me devolvieron plata"]] : [])].map(o => op(o[0], o[1], x.clase)).join(""), 1);
      if (x.clase === "reembolso") f += sel(i, "prest", "¿Quién?", `<option value="">— Elige —</option>` + c.prestamos.map(p => op(p.id, p.persona + " · " + p.concepto, x.prest)).join(""), 1);
      else if (c.pro) f += sel(i, "cuenta", "¿A qué cuenta llegó?", `<option value="">Sin decir</option>` + c.cuentas.map(y => op(y.id, (y.efectivo ? "💵 " : "🏦 ") + y.nombre, x.cuenta)).join(""), 1);
    } else if (x.tipo === "abono") f += sel(i, "deuda", "¿A cuál deuda?", `<option value="">— Elige —</option>` + c.deudas.map(d => op(d.id, d.nombre, x.deuda)).join(""), 1);
    else if (x.tipo === "preste") f += campo(i, "persona", "¿A quién?", `<input class="txt" @ value="${esc(x.persona)}">`, 1);
    else if (x.tipo === "aporte" || x.tipo === "retiro") f += sel(i, "cta", x.tipo === "aporte" ? "¿Para dónde?" : "¿De dónde?", (!H && x.tipo === "aporte" ? op("ahorro", "Ahorro del mes (págate primero)", x.cta) : "") + CT.map(o => op(o[0], o[1], x.cta)).join(""), 1);
    const eb = x.tipo === "bil" && c.empr.find(e => e.id === x.empr), otra = x.tipo === "hogar" || x.tipo === "personal";
    if (eb) { f += sel(i, "cta", ["entra", "parte"].includes(x.op) ? "¿A qué cuenta llegó?" : "¿De qué cuenta salió?", `<option value="">Sin decir</option>` + c.cuentas.map(y => op(y.id, (y.efectivo ? "💵 " : "🏦 ") + y.nombre, x.cta)).join("") + (x.op === "gasto" ? c.tcs.map(d => op("tc:" + d.id, "💳 " + d.nombre, x.cta)).join("") : ""), 1);
      if (x.op === "gasto") f += `<label class="k"><input type="checkbox" data-i="${i}" data-k="fe" ${x.fe ? "checked" : ""}> 🧾 La factura quedó a mi nombre</label>`; }
    if (otra) f += `<div class="help" style="grid-column:1/-1;margin:0">Al guardar se abre ${H ? "tu app" : "el Hogar"} con esto listo para confirmar.</div>`;
    if (H && !otra && x.tipo !== "retiro") f += sel(i, "quien", x.tipo === "gasto" ? "¿Quién pagó?" : "¿Quién la puso?", op("L", "Luisa", x.quien) + op("A", "Andrés", x.quien), 1);
    const conDet = !(H && x.tipo === "gasto") && x.tipo !== "abono" && x.tipo !== "aporte" && !(x.tipo === "ingreso" && x.clase === "reembolso");
    if (conDet) f += campo(i, "det", x.tipo === "ingreso" ? "¿De quién o de qué?" : "Detalle", `<input class="txt" @ value="${esc(x.det)}">`, 1);
    return `<div class="vzc">${H || c.empr.length || x.bil ? chips(x, i, c) : ""}<div class="t">${otra ? `<b style="flex:1">${H ? "👤 Va para lo mío" : "🏡 Va para el Hogar"}</b>` : eb ? `<select class="txt" data-i="${i}" data-k="op" aria-label="Qué pasó">${eb.ops.map(o => op(o[0], o[1], x.op)).join("")}</select>` : `<select class="txt" data-i="${i}" data-k="tipo" aria-label="Qué es">${TT.map(o => op(o[0], o[1], x.tipo)).join("")}</select>`}<button class="btn x" data-q="${i}" aria-label="Quitar">✕</button></div>
     <div class="g">${campo(i, "monto", "Valor", `<input class="money" inputmode="numeric" @ value="${pesos(x.monto)}">`)}${campo(i, "fecha", "Fecha", `<input class="txt" type="date" @ value="${x.fecha}">`)}${f}</div>
     ${x.antes ? `<div class="av">🔁 Ya habías dicho este registro: quedó solo el último. ¿Son dos distintos? <button type="button" class="btn small ghost" data-dos="${i}">Dejar los dos</button></div>` : ""}${x.rep ? `<div class="av">🔁 Se parece al de arriba. Si es el mismo, quítalo. <button type="button" class="btn small ghost" data-q="${i}">Quitar este</button></div>` : ""}
     ${x.avisos.length ? `<div class="av">👀 ${x.avisos.map(esc).join(" ")}</div>` : ""}${x.error ? `<div class="er">⚠️ ${esc(x.error)}</div>` : ""}</div>`; };
  $("#vozEj").style.display = items.length ? "none" : "";
  $("#vozItems").innerHTML = items.map(card).join("") + (items.length ? `<button class="btn" id="vozOk" style="width:100%;margin-top:12px;padding:14px;font-size:16px">✅ Guardar${items.length > 1 ? " los " + items.length : ""}</button>` : "");
  el.querySelectorAll("[data-k]").forEach(e => e.addEventListener("change", () => { leer(); const x = items[+e.dataset.i], k = e.dataset.k; x.error = "";
    if (k === "tipo") { x.avisos = []; if (x.tipo === "ingreso" && !x.clase) x.clase = "trabajo"; if (x.tipo === "gasto") { x.cat = x.cat || ""; if (x.pago === undefined) x.pago = "deb"; } if ((x.tipo === "aporte" || x.tipo === "retiro")) x.cta = H || x.tipo === "retiro" ? "imprevistos" : "ahorro"; }
    if (["tipo", "clase", "pago", "op"].includes(k)) pintar(); }));
  el.querySelectorAll("[data-b]").forEach(b => b.onclick = () => { leer(); cambiarBil(items[+b.dataset.b], b.dataset.v); pintar(); });
  el.querySelectorAll("[data-dos]").forEach(b => b.onclick = () => { leer(); const i = +b.dataset.dos, x = items[i], a = x.antes; a.forEach(y => { y.dos = true; }); delete x.antes; items.splice(i, 0, ...a); pintar(); });
  el.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { leer(); items.splice(+b.dataset.q, 1); pintar(); });
  if (items.length) $("#vozOk").onclick = guardar;
}
// Pasa lo que está en pantalla a los registros
function leer() { if (el) el.querySelectorAll("#vozItems [data-k]").forEach(e => { const x = items[+e.dataset.i]; if (x && e.dataset.k === "cat" && e.selectedOptions[0]) x.catN = e.selectedOptions[0].text; if (x) x[e.dataset.k] = e.type === "checkbox" ? e.checked : e.dataset.k === "monto" ? +e.value.replace(/\D/g, "") : e.value; }); }
function falta(x) {
  if (!H && x.bil === null) return "Elige de cuál billetera es."; if (!x.monto) return "Falta el valor."; if (!x.fecha) return "Falta la fecha.";
  if (x.tipo === "gasto" && !x.cat) return "Elige la categoría."; if (x.tipo === "abono" && !x.deuda) return "Elige la deuda.";
  if (x.tipo === "preste" && !x.persona.trim()) return "Escribe a quién le prestaste."; if (x.tipo === "ingreso" && x.clase === "reembolso" && !x.prest) return "Elige quién te devolvió la plata."; return "";
}
// Pasa registros a la otra app (Hogar ↔ personal), donde se confirman con sus propias categorías
async function pasar(L) {
  const quien = localStorage.getItem("finanzasQuien"), a = H ? (quien === "A" ? "andres" : "luisa") : "hogar";
  const d = L.map(x => ({ t: x.txt || x.det, m: x.monto, f: x.fecha, d: x.det }));
  estado("Abriendo " + (H ? "tu app" : "el Hogar") + "…"); if (raiz.Nube && raiz.Nube.ya) await raiz.Nube.ya();
  location.href = a + ".html#voz=" + encodeURIComponent(JSON.stringify(d));
}
function recibir() {
  const h = location.hash.match(/^#voz=(.+)/); if (!h) return; history.replaceState(null, "", location.pathname);
  let d; try { d = JSON.parse(decodeURIComponent(h[1])); } catch (e) { return; } if (!Array.isArray(d)) return;
  const c = ctxt(); abrir(true); items = d.slice(0, 20).map(r => { const m = Math.round(+r.m) || 0, f = /^\d{4}-\d\d-\d\d$/.test(r.f) ? r.f : c.hoy, det = String(r.d || "");
    const x = interpretar(String(r.t || ""), c)[0] || { tipo: H ? "gasto" : "ingreso", clase: "trabajo", avisos: [], txt: det, det, bil: "" };
    Object.assign(x, { monto: m, fecha: f, det, g: -1 }); if (H ? x.tipo === "personal" : x.tipo === "hogar") cambiarBil(x, H ? "hogar" : ""); if (H) x.bil = "hogar"; return x; });
  $("#vozTxt").value = ""; estado("Esto viene de " + (H ? "tu app" : "el Hogar") + ". Revisa y guarda:"); pintar();
}
function guardar() {
  parar(); leer();
  // Si la nube trajo otras categorías mientras se revisaba, las busca por nombre
  const cc = ctxt().cats; items.forEach(x => { if (x.tipo === "gasto" && x.cat && x.cat !== "__otro" && !cc.some(y => y.id === x.cat)) { const y = cc.find(z => (z.grupo ? z.grupo + " · " : "") + z.nombre === x.catN); x.cat = y ? y.id : ""; } });
  items.forEach(x => { if (x.tipo === "preste") x.persona = x.persona || ""; x.error = falta(x); });
  if (items.some(x => x.error)) { pintar(); return; }
  const fuera = items.filter(x => x.tipo === "hogar" || x.tipo === "personal"); items = items.filter(x => !fuera.includes(x));
  const antes = JSON.stringify(APP.get()), cats = ctxt().cats, ok = [], quedan = [];
  items.forEach(x => { let e; try { e = V.guardar(x); } catch (z) { console.warn(z); e = "No se pudo guardar."; } if (e) { x.error = e; quedan.push(x); } else ok.push(x); });
  // Si corrigió la categoría, recuerda esas palabras para la próxima
  const ap = {}; ok.forEach(x => { if (x.tipo !== "gasto" || !x.cat || x.cat === "__otro" || x.cat === x.catAdiv) return; const c = cats.find(y => y.id === x.cat); if (c) palabras(x.det).filter(w => w.length > 2 && !/^\d+$/.test(w)).slice(0, 4).forEach(w => { ap[w] = c.nombre; }); });
  if (Object.keys(ap).length) V.aprender(ap);
  const despues = JSON.stringify(APP.get());
  if (ok.length) aviso("✅ " + (ok.length > 1 ? ok.length + " registros guardados" : "Guardado: " + pesos(ok[0].monto)), () => {
    if (JSON.stringify(Object.assign({}, APP.get(), { tab: "", actual: "" })) !== JSON.stringify(Object.assign(JSON.parse(despues), { tab: "", actual: "" }))) { aviso("Ya hubo otros cambios. Bórralo desde su pestaña."); return; }
    APP.set(JSON.parse(antes)); if (raiz.Nube) raiz.Nube.push(); aviso("↩️ Deshecho"); });
  items = quedan; if (quedan.length) { items = items.concat(fuera); pintar(); } else if (fuera.length) pasar(fuera); else cerrar();
}
let tt = null;
function aviso(t, deshacer) {
  let a = document.getElementById("vozToast"); if (a) a.remove(); clearTimeout(tt);
  a = document.createElement("div"); a.id = "vozToast"; a.setAttribute("role", "status"); a.innerHTML = `<span>${esc(t)}</span>`;
  if (deshacer) { const b = document.createElement("button"); b.textContent = "Deshacer"; b.onclick = deshacer; a.appendChild(b); }
  document.body.appendChild(a); tt = setTimeout(() => a.remove(), deshacer ? 10000 : 4000);
}
fab.onclick = () => abrir();
recibir(); addEventListener("hashchange", recibir);
})(typeof window !== "undefined" ? window : globalThis);
