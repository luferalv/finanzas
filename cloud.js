// Sincronización con Firebase (cuenta de Google) para las 3 apps.
import { initializeApp, getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, setDoc, updateDoc, addDoc, collection, query, where, limit, getDocs, onSnapshot } from "./firebase-bundle.js";

const host = location.hostname;
const CONFIG = {
  apiKey: "AIzaSyBXe43fQ1JcYMVC42Ux5JTCCneI4rrJiTc",
  authDomain: (host.endsWith(".web.app") || host.endsWith(".firebaseapp.com")) ? host : "finanzas-pareja-173cb.firebaseapp.com",
  projectId: "finanzas-pareja-173cb",
  storageBucket: "finanzas-pareja-173cb.firebasestorage.app",
  messagingSenderId: "538323953572",
  appId: "1:538323953572:web:27b30d9ac6a090a8da0331"
};

const APP = window.APP;
if (!APP) throw new Error("APP no encontrada");
const fb = initializeApp(CONFIG);
const auth = getAuth(fb);
let db;
try { db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = initializeFirestore(fb, {}); }

const TSK = APP.key + "_ts";
const DEV = localStorage.getItem("finanzasDev") || (() => { const d = Math.random().toString(36).slice(2, 10); localStorage.setItem("finanzasDev", d); return d; })();
let user = null, ref = null, unsub = null, timer = null, listo = false, hogarId = null;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const correo = () => (user && user.email || "").toLowerCase();

/* ---------- barra visible ---------- */
const css = document.createElement("style");
css.textContent = `#nube{margin:12px 0 0;color:#1f2937}
#nube .nb{display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:#fff;border-radius:14px;padding:10px 14px;box-shadow:0 2px 10px rgba(0,0,0,.07);font-size:14px}
#nube .nb b{font-weight:700}#nube .sp{flex:1}
#nube button{border:0;border-radius:999px;padding:8px 14px;font-weight:700;cursor:pointer;background:#1f2937;color:#fff;font-size:14px}
#nube button.lt{background:#eef0f4;color:#1f2937}
#nube input{border:1px solid #d6d9e0;border-radius:10px;padding:8px 10px;font-size:14px;min-width:220px}
#nube .ok{color:#047857}#nube .warn{color:#b45309}#nube small{color:#6b7280}`;
document.head.appendChild(css);
const bar = document.createElement("div"); bar.id = "nube";
const topEl = document.querySelector(".top .wrap") || document.querySelector(".top"); topEl.appendChild(bar);
let estado = "";
function pinta(extra) {
  if (!user) {
    bar.innerHTML = `<div class="nb">☁️ <span><b>Guarda tus datos en tu cuenta</b> para verlos igual en el cel y en el PC.</span><span class="sp"></span><button id="nbIn">Entrar con Google</button></div>`;
    return;
  }
  bar.innerHTML = `<div class="nb">☁️ <span class="${estado === "err" ? "warn" : "ok"}">${estado === "err" ? "Sin conexión: se guarda aquí y se sube después" : estado === "sub" ? "Guardando…" : "Sincronizado"}</span><small>${esc(correo())}</small><span class="sp"></span>${extra || ""}<button class="lt" id="nbOut">Salir</button></div>`;
  const pie = document.getElementById("pie"); if (pie) pie.textContent = "Tus datos se guardan en tu cuenta de Google y se ven igual en el cel y en el PC. Igual puedes descargar un respaldo cada mes.";
}
let otros = [];
bar.addEventListener("click", async ev => {
  const id = ev.target && ev.target.id;
  if (id === "nbIn") entrar();
  else if (id === "nbOut") { if (confirm("¿Cerrar sesión en este aparato? Tus datos quedan guardados en tu cuenta.")) signOut(auth); }
  else if (id === "nbInv") {
    const m = (prompt("Correo de Google de tu pareja:", otros[0] || "") || "").trim().toLowerCase();
    if (!m || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) return;
    try { await updateDoc(ref, { members: [correo(), m] }); alert("Listo. " + m + " ya puede abrir el Hogar con su cuenta de Google."); } catch (e) { alert("No se pudo: " + e.message); }
  } else if (id === "nbCrear") {
    const m = bar.querySelector("#nbMail").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { alert("Escribe un correo válido."); return; }
    if (m === correo()) { alert("Ese es tu propio correo. Escribe el de tu pareja."); return; }
    const ts = Date.now();
    try { const nuevo = await addDoc(collection(db, "hogares"), { members: [correo(), m], data: JSON.stringify(APP.get()), ts, dev: DEV, envios: {} });
      localStorage.setItem(TSK, String(ts)); escuchar(nuevo); } catch (e) { if (!denegado(e)) alert("No se pudo crear: " + e.message); }
  }
});
function setEstado(e) { estado = e; if (user) pintaActual(); }
let pintaActual = () => pinta();

async function entrar() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment" || e.code === "auth/cancelled-popup-request")) await signInWithRedirect(auth, p);
    else if (e && e.code !== "auth/popup-closed-by-user") alert("No se pudo entrar: " + (e.message || e));
  }
}
getRedirectResult(auth).catch(() => {});

/* ---------- guardar / recibir ---------- */
function subir() {
  if (!user || !ref || !listo) return;
  const ts = Date.now(), data = JSON.stringify(APP.get());
  localStorage.setItem(TSK, String(ts));
  setEstado("sub");
  const p = APP.kind === "hogar" ? updateDoc(ref, { data, ts, dev: DEV }) : setDoc(ref, { data, ts, dev: DEV });
  p.then(() => { setEstado("ok"); if (APP.kind === "personal") autoCasa(); }).catch(e => { console.warn(e); if (!denegado(e)) setEstado("err"); });
}
// Las apps personales mandan solas su ingreso y aporte al Hogar cuando cambian.
const ENVK = APP.key + "_envio";
async function autoCasa() {
  try {
    if (!APP.envio) return;
    const e = APP.envio(); if (!e.ingreso && !e.aporteQ1 && !e.aporteQ2) return;
    const firma = JSON.stringify(e); if (localStorage.getItem(ENVK) === firma) return;
    await window.Nube.enviarCasa(Object.assign({}, e, { enviado: new Date().toISOString() }));
    localStorage.setItem(ENVK, firma); toast("🏡 Actualizado en la App Hogar");
  } catch (x) { console.warn("autoCasa", x && x.message); }
}
function toast(t) {
  let el = document.getElementById("nubeToast");
  if (!el) { el = document.createElement("div"); el.id = "nubeToast"; el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:90px;background:#1f2937;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;z-index:99;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:90vw;text-align:center"; document.body.appendChild(el); }
  el.textContent = t; el.style.display = "block"; clearTimeout(el._t); el._t = setTimeout(() => { el.style.display = "none"; }, 5000);
}
window.Nube = {
  push() { clearTimeout(timer); timer = setTimeout(subir, 700); },
  conectado: () => !!user,
  async enviarCasa(d) {
    if (!user) throw new Error("No has entrado con Google.");
    const q = query(collection(db, "hogares"), where("members", "array-contains", correo()), limit(1));
    const r = await getDocs(q);
    if (r.empty) throw new Error("Todavía no está creado el hogar compartido con tu correo (" + correo() + "). Ábranlo en la App Hogar.");
    await updateDoc(r.docs[0].ref, { ["envios." + d.persona]: d });
  }
};

function recibir(snap, primera) {
  if (!snap.exists()) { if (primera) { listo = true; subir(); } return; }
  const d = snap.data(); listo = true;
  aplicarDatos(d, primera, snap.metadata.hasPendingWrites);
  if (APP.kind === "hogar") { revisarEnvios(d); pintaHogar(d); }
}
function aplicarDatos(d, primera, pendiente) {
  if (pendiente || !d.data) { if (!d.data && primera) subir(); return; }
  const localTs = +localStorage.getItem(TSK) || 0;
  if (primera && !localTs && APP.tieneDatos()) {
    const usarNube = confirm("Este aparato ya tiene datos y tu cuenta también.\n\nAceptar = usar los de la cuenta (nube).\nCancelar = subir los de este aparato y reemplazar los de la nube.");
    if (!usarNube) { subir(); return; }
  } else if (d.ts <= localTs) { if (primera && d.ts < localTs) subir(); return; }
  try { APP.set(JSON.parse(d.data)); localStorage.setItem(TSK, String(d.ts)); setEstado("ok"); } catch (e) { console.warn(e); }
}
let avisado = false;
function denegado(e) {
  if (!(e && (e.code === "permission-denied" || /permission/i.test(e.message || "")))) return false;
  if (!avisado) { avisado = true; alert("La cuenta " + correo() + " no tiene acceso a estas apps.\nEntra con tu cuenta autorizada."); signOut(auth); }
  return true;
}
function escuchar(r) {
  if (unsub) unsub(); ref = r; listo = false; let primera = true;
  unsub = onSnapshot(ref, { includeMetadataChanges: false }, s => { recibir(s, primera); primera = false; }, e => { console.warn(e); setEstado("err"); });
}

/* ---------- hogar compartido ---------- */
function revisarEnvios(d) {
  const env = d.envios || {}, S = APP.get(); S.envAplicados = S.envAplicados || {};
  const llegaron = [];
  for (const P of ["L", "A"]) {
    const e = env[P]; if (!e || !e.enviado || (S.envAplicados[P] && S.envAplicados[P] >= e.enviado)) continue;
    try { const t = APP.aplicarEnvio(e); S.envAplicados[P] = e.enviado; llegaron.push(t); }
    catch (x) { S.envAplicados[P] = e.enviado; llegaron.push("⚠️ " + x.message); }
  }
  if (llegaron.length) { window.Nube.push(); toast("📬 Llegó a la casa: " + llegaron.join(" · ")); }
}
function pintaHogar(d) {
  otros = (d.members || []).filter(m => m !== correo());
  pintaActual = () => pinta(`<small>· Compartido con ${esc(otros.join(", ") || "nadie aún")}</small><button class="lt" id="nbInv">Cambiar pareja</button>`);
  pintaActual();
}
async function buscarHogar() {
  const r = await getDocs(query(collection(db, "hogares"), where("members", "array-contains", correo()), limit(1)));
  if (!r.empty) { hogarId = r.docs[0].id; escuchar(r.docs[0].ref); return; }
  pintaActual = () => pinta(`<span>Crea el hogar compartido. Correo de Google de tu pareja:</span><input id="nbMail" type="email" placeholder="correo@gmail.com"><button id="nbCrear">Crear</button>`);
  pintaActual();
}

onAuthStateChanged(auth, u => {
  user = u; if (u) avisado = false; if (unsub) { unsub(); unsub = null; } ref = null; listo = false; pintaActual = () => pinta();
  if (!u) { pinta(); return; }
  estado = "ok"; pinta();
  if (APP.kind === "hogar") buscarHogar().catch(e => { console.warn(e); if (!denegado(e)) setEstado("err"); });
  else escuchar(doc(db, "users", u.uid, "apps", APP.slug));
});
pinta();
