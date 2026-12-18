// Inicio de sesión (en la pantalla principal) y sincronización con Firebase para las 3 apps.
import { initializeApp, getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, setDoc, onSnapshot } from "./firebase-bundle.js";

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

const TSK = APP.key + "_ts", ENVK = APP.key + "_envio";
const DEV = localStorage.getItem("finanzasDev") || (() => { const d = Math.random().toString(36).slice(2, 10); localStorage.setItem("finanzasDev", d); return d; })();
let user = null, ref = null, unsub = null, timer = null, listo = false;
const HOGAR = () => doc(db, "hogares", "casa");

// Chip pequeño en el encabezado (toca para volver al inicio)
const chip = document.createElement("a");
chip.href = "index.html"; chip.className = "chip";
chip.style.cssText = "text-decoration:none;margin-left:auto;background:rgba(255,255,255,.18);color:#fff;white-space:nowrap";
const mb = document.querySelector(".monthbar"); if (mb) mb.appendChild(chip);
function estado(t) { chip.textContent = t; }
estado("☁️ …");

function toast(t) {
  let el = $("nubeToast");
  if (!el) { el = document.createElement("div"); el.id = "nubeToast"; el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:90px;background:#1f2937;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;z-index:99;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:90vw;text-align:center"; document.body.appendChild(el); }
  el.textContent = t; el.style.display = "block"; clearTimeout(el._t); el._t = setTimeout(() => { el.style.display = "none"; }, 5000);
}

function subir() {
  if (!user || !ref || !listo) return;
  const ts = Date.now(), data = JSON.stringify(APP.get());
  localStorage.setItem(TSK, String(ts));
  estado("☁️ Guardando…");
  setDoc(ref, { data, ts, dev: DEV }, { merge: true })
    .then(() => { estado("☁️ Guardado"); if (APP.kind === "personal") autoCasa(); })
    .catch(e => { console.warn(e); estado("☁️ Sin conexión"); });
}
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
  conectado: () => !!user,
  enviarCasa
};

function aplicarDatos(d, primera, pendiente) {
  if (pendiente || !d.data) { if (!d.data && primera) subir(); return; }
  const localTs = +localStorage.getItem(TSK) || 0;
  if (primera && !localTs && APP.tieneDatos()) {
    if (!confirm("Este aparato ya tiene datos y tu cuenta también.\n\nAceptar = usar los de la cuenta.\nCancelar = subir los de este aparato y reemplazar los de la cuenta.")) { subir(); return; }
  } else if (d.ts <= localTs) { if (primera && d.ts < localTs) subir(); return; }
  try { APP.set(JSON.parse(d.data)); localStorage.setItem(TSK, String(d.ts)); } catch (e) { console.warn(e); }
}
function revisarEnvios(d) {
  const env = d.envios || {}, S = APP.get(); S.envAplicados = S.envAplicados || {};
  const llegaron = [];
  for (const P of ["L", "A"]) {
    const e = env[P]; if (!e || !e.enviado || (S.envAplicados[P] && S.envAplicados[P] >= e.enviado)) continue;
    try { llegaron.push(APP.aplicarEnvio(e)); } catch (x) { llegaron.push("⚠️ " + x.message); }
    S.envAplicados[P] = e.enviado;
  }
  if (llegaron.length) { window.Nube.push(); toast("📬 Llegó a la casa: " + llegaron.join(" · ")); }
}
function escuchar(r) {
  if (unsub) unsub(); ref = r; listo = false; let primera = true;
  unsub = onSnapshot(ref, s => {
    listo = true;
    if (!s.exists()) { if (primera) subir(); primera = false; estado("☁️ Guardado"); return; }
    const d = s.data();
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
