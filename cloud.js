// Inicio de sesión (en la pantalla principal) y sincronización con Firebase para las 3 apps.
import { initializeApp, getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, setDoc, onSnapshot, runTransaction } from "./firebase-bundle.js";

const host = location.hostname;
const CONFIG = {
  apiKey: "AIzaSyBXe43fQ1JcYMVC42Ux5JTCCneI4rrJiTc",
  authDomain: (host.endsWith(".web.app") || host.endsWith(".firebaseapp.com")) ? host : "finanzas-pareja-173cb.firebaseapp.com",
  projectId: "finanzas-pareja-173cb",
  storageBucket: "finanzas-pareja-173cb.firebasestorage.app",
  messagingSenderId: "538323953572",
  appId: "1:538323953572:web:27b30d9ac6a090a8da0331"
};
// Cuentas autorizadas (huella SHA-256 del correo; el correo no queda escrito aquí).
const QUIEN = {
  "e684a1ad3bd9a2679cc430a250354b865a1ee5f0a083f555d2947c9b2e3db7d7": { p: "L", nombre: "Luisa", app: "luisa.html" },
  "3dd1f4863809fba1905bb26ece79e82af595402753bd5d177b742fda54af1461": { p: "A", nombre: "Andrés", app: "andres.html" }
};
async function huella(t) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }

const fb = initializeApp(CONFIG);
const auth = getAuth(fb);
const APP = window.APP; // no existe en la pantalla principal
const $ = id => document.getElementById(id);
const correo = u => (u && u.email || "").toLowerCase();
async function quienEs(u) { return u ? QUIEN[await huella(correo(u))] || null : null; }
getRedirectResult(auth).catch(() => {});

/* ================= Pantalla principal ================= */
if (!APP) {
  const ver = id => ["cargando", "login", "menu"].forEach(x => $(x).classList.toggle("hidden", x !== id));
  $("entrar").onclick = async () => {
    $("msg").textContent = "";
    const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
    try { await signInWithPopup(auth, p); }
    catch (e) {
      if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) await signInWithRedirect(auth, p);
      else if (e && e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") $("msg").textContent = "No se pudo entrar: " + (e.message || e);
    }
  };
  $("salir").onclick = () => signOut(auth);
  onAuthStateChanged(auth, async u => {
    if (!u) { ver("login"); return; }
    const q = await quienEs(u);
    if (!q) { await signOut(auth); $("msg").textContent = "La cuenta " + correo(u) + " no tiene acceso. Entra con tu cuenta autorizada."; ver("login"); return; }
    localStorage.setItem("finanzasQuien", q.p);
    $("hola").textContent = "Hola, " + q.nombre + " 👋";
    $("aL").classList.toggle("hidden", q.p !== "L"); $("aA").classList.toggle("hidden", q.p !== "A");
    ver("menu");
  });
} else {
/* ================= Dentro de cada app ================= */
let db;
try { db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = initializeFirestore(fb, {}); }

const TSK = APP.key + "_ts", ENVK = APP.key + "_envio", BASEK = APP.key + "_base", BAKK = APP.key + "_bak";
// BASEK = versión de la nube sobre la que están hechos los datos de este aparato.
// Si la nube cambió desde entonces (otro aparato guardó), no se pisa: se trae lo de la nube y lo de aquí queda en una copia.
const base = () => +localStorage.getItem(BASEK) || +localStorage.getItem(TSK) || 0;
const setBase = t => { localStorage.setItem(BASEK, String(t)); localStorage.setItem(TSK, String(t)); };
function copiaLocal(motivo) {
  try {
    if (!APP.tieneDatos()) return;
    const data = JSON.stringify(APP.get()); let arr = []; try { arr = JSON.parse(localStorage.getItem(BAKK) || "[]"); } catch (e) {}
    if (arr[0] && arr[0].data === data) return;
    arr.unshift({ t: Date.now(), motivo, data }); localStorage.setItem(BAKK, JSON.stringify(arr.slice(0, 8)));
  } catch (e) { console.warn("copia", e); }
}
const DEV = localStorage.getItem("finanzasDev") || (() => { const d = Math.random().toString(36).slice(2, 10); localStorage.setItem("finanzasDev", d); return d; })();
let user = null, ref = null, unsub = null, timer = null, listo = false, ultimo = null;
const HOGAR = () => doc(db, "hogares", "casa");

// Chip pequeño en el encabezado (toca para volver al inicio)
const chip = document.createElement("a");
chip.href = "index.html"; chip.className = "chip"; chip.title = "Guardado en la nube · toca para ver copias o ir al inicio";
chip.addEventListener("click", e => { e.preventDefault(); panelCopias(); });
const fecha = t => new Date(t).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
function resumen(data) { try { const S = JSON.parse(data), ks = Object.keys(S.meses || {}).sort(); return ks.length ? "Meses: " + ks.map(k => { const [y, m] = k.split("-"); return ["", "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][+m] + " " + y.slice(2); }).join(", ") : ""; } catch (e) { return ""; } }
function panelCopias() {
  let loc = []; try { loc = JSON.parse(localStorage.getItem(BAKK) || "[]"); } catch (e) {}
  const nube = (ultimo && Array.isArray(ultimo.copias)) ? ultimo.copias : [];
  const items = [...loc.map(c => ({ t: c.t, data: c.data, txt: c.motivo, de: "En este aparato" })), ...nube.map(c => ({ t: c.ts, data: c.data, txt: "Versión guardada en la nube" + (c.dev === DEV ? " desde este aparato" : " desde otro aparato"), de: "En la nube" }))].sort((a, b) => b.t - a.t);
  let el = $("nubePanel"); if (el) el.remove();
  el = document.createElement("div"); el.id = "nubePanel";
  el.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100;display:flex;align-items:flex-end;justify-content:center";
  el.innerHTML = `<div style="background:#fff;color:#1f2937;max-width:560px;width:100%;max-height:85vh;overflow:auto;border-radius:18px 18px 0 0;padding:18px">
    <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:17px">☁️ Nube y copias</b><button id="npX" class="btn small ghost">Cerrar</button></div>
    <p class="help" style="margin:6px 0 10px">${user ? "Tus datos se guardan solos en tu cuenta. " : ""}Si algo se perdió o se borró, aquí hay copias automáticas de antes. Restaurar reemplaza lo que ves ahora (lo actual también queda como copia).</p>
    <a href="index.html" class="btn small ghost" style="text-decoration:none;display:inline-block;margin-bottom:10px">🏠 Ir al inicio</a>
    <h3 style="margin:6px 0">🕘 Copias</h3>
    ${items.length ? items.map((c, i) => `<div class="mv"><div class="tx"><b>${fecha(c.t)} · ${c.de}</b><small>${c.txt}${resumen(c.data) ? " · " + resumen(c.data) : ""}</small></div><button class="btn small" data-rest="${i}">Restaurar</button></div>`).join("") : `<p class="help">Aún no hay copias. Se van creando solas cuando hay cambios.</p>`}</div>`;
  document.body.appendChild(el);
  el.addEventListener("click", e => { if (e.target === el || e.target.id === "npX") el.remove(); });
  el.querySelectorAll("[data-rest]").forEach(b => b.onclick = () => {
    const c = items[+b.dataset.rest];
    if (!confirm("¿Restaurar la copia del " + fecha(c.t) + "?\n\nLo que ves ahora queda guardado como otra copia.")) return;
    copiaLocal("Lo que había antes de restaurar una copia");
    try { APP.set(JSON.parse(c.data)); localStorage.setItem(TSK, String(Date.now())); window.Nube.push(); toast("♻️ Copia restaurada"); } catch (x) { alert("No se pudo restaurar: " + x.message); }
    el.remove();
  });
}
chip.style.cssText = "text-decoration:none;margin-left:auto;background:rgba(255,255,255,.18);color:#fff;white-space:nowrap";
const mb = document.querySelector(".monthbar"); if (mb) mb.appendChild(chip);
function estado(t) { chip.textContent = t; }
estado("☁️ …");

function toast(t) {
  let el = $("nubeToast");
  if (!el) { el = document.createElement("div"); el.id = "nubeToast"; el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:90px;background:#1f2937;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;z-index:99;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:90vw;text-align:center"; document.body.appendChild(el); }
  el.textContent = t; el.style.display = "block"; clearTimeout(el._t); el._t = setTimeout(() => { el.style.display = "none"; }, 5000);
}

let subiendo = false;
async function subir() {
  if (!user || !ref || !listo) return;
  if (subiendo) { window.Nube.push(); return; }
  subiendo = true; estado("☁️ Guardando…");
  const data = JSON.stringify(APP.get()), b = base(), ts = Math.max(Date.now(), b + 1);
  let choque = null;
  try {
    await runTransaction(db, async tx => {
      choque = null;
      const snap = await tx.get(ref), r = snap.exists() ? snap.data() : {};
      if (r.data && r.ts > b && r.data !== data) { choque = r; return; }
      // Copias en la nube: guarda la versión anterior (máximo una cada 30 min, las últimas 8)
      let copias = Array.isArray(r.copias) ? r.copias : [];
      if (r.data && r.data !== data && (!copias[0] || copias[0].ts < r.ts - 30 * 60 * 1000)) copias = [{ ts: r.ts, dev: r.dev || "", data: r.data }, ...copias].slice(0, 8);
      tx.set(ref, { data, ts, dev: DEV, copias }, { merge: true });
    });
    if (choque) {
      copiaLocal("Mis cambios en este aparato (otro aparato había guardado algo más nuevo)");
      APP.set(JSON.parse(choque.data)); setBase(choque.ts);
      toast("⚠️ Otro aparato había guardado cambios más nuevos. Traje esos. Lo que hiciste aquí quedó en 🕘 Copias (toca ☁️ arriba).");
    } else { setBase(ts); if (APP.kind === "personal") autoCasa(); }
    estado("☁️ Guardado");
  } catch (e) { console.warn(e); estado(e && e.code === "permission-denied" ? "🔒 Sin permiso" : "☁️ Sin conexión"); pendienteSubir = true; }
  finally { subiendo = false; }
}
let pendienteSubir = false;
window.addEventListener("online", () => { if (pendienteSubir) { pendienteSubir = false; subir(); } });
async function enviarCasa(d) { await setDoc(HOGAR(), { envios: { [d.persona]: d } }, { merge: true }); }
async function autoCasa() {
  try {
    const e = APP.envio(); if (!e.ingreso && !e.aporteQ1 && !e.aporteQ2) return;
    const firma = JSON.stringify(e); if (localStorage.getItem(ENVK) === firma) return;
    await enviarCasa(Object.assign({}, e, { enviado: new Date().toISOString() }));
    localStorage.setItem(ENVK, firma); toast("🏡 Actualizado en el Hogar");
  } catch (x) { console.warn("autoCasa", x && x.message); }
}
window.Nube = {
  push() { clearTimeout(timer); timer = setTimeout(subir, 700); },
  // Guarda ya (antes de pasar a otra app); si no hay internet no espera más de 4 segundos
  ya() { clearTimeout(timer); return Promise.race([subir(), new Promise(r => setTimeout(r, 4000))]); },
  conectado: () => !!user,
  copia: m => copiaLocal(m),
  enviarCasa
};

function aplicarDatos(d, primera, pendiente) {
  if (pendiente || !d.data) { if (!d.data && primera) subir(); return; }
  const b = base(), localTs = +localStorage.getItem(TSK) || 0;
  if (primera && !b && APP.tieneDatos()) {
    if (JSON.stringify(APP.get()) === d.data) { setBase(d.ts); return; }
    copiaLocal("Lo que había en este aparato antes de conectarlo a la cuenta");
    if (!confirm("Este aparato ya tiene datos y tu cuenta también.\n\nAceptar = usar los de la cuenta (lo de este aparato queda en 🕘 Copias).\nCancelar = subir los de este aparato (lo de la cuenta queda en 🕘 Copias).")) { setBase(d.ts); subir(); return; }
  } else if (d.ts <= b) { if (primera && localTs > b) subir(); return; }
  else if (localTs > b && JSON.stringify(APP.get()) !== d.data) copiaLocal("Mis cambios en este aparato (otro aparato había guardado algo más nuevo)");
  else copiaLocal("Antes de traer los cambios de otro aparato");
  try { APP.set(JSON.parse(d.data)); setBase(d.ts); } catch (e) { console.warn(e); }
}
function revisarEnvios(d) {
  const env = d.envios || {}, S = APP.get(); S.envAplicados = S.envAplicados || {};
  const llegaron = [];
  for (const P of ["L", "A"]) {
    const e = env[P]; if (!e || !e.enviado || (S.envAplicados[P] && S.envAplicados[P] >= e.enviado)) continue;
    try { llegaron.push(APP.aplicarEnvio(e)); } catch (x) { continue; } // p. ej. el mes aún no existe en el Hogar: se aplica cuando exista
    S.envAplicados[P] = e.enviado;
  }
  if (llegaron.length) { window.Nube.push(); toast("📬 Llegó a la casa: " + llegaron.join(" · ")); }
}
function escuchar(r) {
  if (unsub) unsub(); ref = r; listo = false; let primera = true;
  unsub = onSnapshot(ref, s => {
    listo = true;
    if (!s.exists()) { if (primera) subir(); primera = false; estado("☁️ Guardado"); return; }
    const d = s.data(); ultimo = d;
    aplicarDatos(d, primera, s.metadata.hasPendingWrites);
    if (APP.kind === "hogar") revisarEnvios(d);
    primera = false; if (!s.metadata.hasPendingWrites) estado("☁️ Guardado");
  }, e => { console.warn(e); estado(e && e.code === "permission-denied" ? "🔒 Sin permiso" : "☁️ Sin conexión"); });
}

onAuthStateChanged(auth, async u => {
  user = null; if (unsub) { unsub(); unsub = null; } ref = null; listo = false;
  if (!u) { location.replace("index.html"); return; }
  const q = await quienEs(u);
  if (!q || (APP.kind === "personal" && q.p !== APP.persona)) { location.replace("index.html"); return; }
  user = u;
  escuchar(APP.kind === "hogar" ? HOGAR() : doc(db, "users", u.uid, "apps", APP.slug));
});
}
