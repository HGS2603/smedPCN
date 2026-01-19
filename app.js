// ===== CONFIG =====
const API_URL = "https://script.google.com/macros/s/AKfycbyEBZbuABs5g9TJl4E08Qkmop4GPEXuWNqm9gRnzR3EfV7nve_lLpxhSgMeqZPDQFM6/exec";

// ===== Storage =====
const TOKEN_KEY = "smed_token_v1";
const QUEUE_KEY = "smed_queue_v1";

const $ = (id)=>document.getElementById(id);

function toast(msg){
  const t = $("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(()=>t.style.display="none", 3200);
}

function setStatus(text, state){
  $("statusTxt").textContent = text;
  const dot = $("dot");
  dot.className = "dot" + (state==="ok" ? " ok" : state==="err" ? " err" : "");
}

function getToken(){ return localStorage.getItem(TOKEN_KEY) || ""; }
function setToken(t){ localStorage.setItem(TOKEN_KEY, t); }
function clearToken(){ localStorage.removeItem(TOKEN_KEY); }

function getQueue(){
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; }
}
function setQueue(q){ localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); updateQueueInfo(); }
function enqueue(data){
  const q = getQueue();
  q.push({ t: Date.now(), data });
  setQueue(q);
}
function updateQueueInfo(){
  $("queueInfo").textContent = `Cola offline: ${getQueue().length}`;
}

// ===== API =====
async function api(payload){
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type":"text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  return await res.json();
}

// ===== Catalogs =====
async function loadCatalogs(){
  const token = getToken();
  const r = await api({ action:"catalogs", token });
  if(!r.ok) throw new Error(r.error || "Error catálogos");

  // Maquinas
  const sel = $("maquina");
  sel.innerHTML = `<option value="">Selecciona…</option>`;
  (r.maquinas||[]).forEach(m=>{
    const opt = document.createElement("option");
    opt.value = m.maquina_id;
    opt.textContent = m.maquina_nombre ? `${m.maquina_id} — ${m.maquina_nombre}` : m.maquina_id;
    sel.appendChild(opt);
  });

  // SKUs
  const dl = $("dl_sku");
  dl.innerHTML = "";
  (r.skus||[]).forEach(s=>{
    const opt = document.createElement("option");
    opt.value = s;
    dl.appendChild(opt);
  });
}

// Autollenar cliente al cambiar SKU (opcional pero útil)
async function onSkuChange(){
  const token = getToken();
  const sku = $("sku").value.trim();
  if(!sku) return;

  const r = await api({ action:"skuInfo", token, sku });
  if(r.ok){
    if(!$("cliente_id").value.trim() && r.cliente_id) $("cliente_id").value = r.cliente_id;
  }
}

// ===== Units UI =====
function buildUnits(){
  const container = $("units");
  container.innerHTML = "";

  for(let u=1; u<=8; u++){
    const det = document.createElement("details");
    det.open = (u===1);
    det.innerHTML = `
      <summary><b>Unidad u${u}</b></summary>
      <div class="unitBody">
        <div class="grid2">
          ${field(`u${u}_proveedor`)}
          ${field(`u${u}_manga`)}
        </div>
        <div class="grid3">
          ${field(`u${u}_anilox`)}
          ${field(`u${u}_tinta`)}
          ${field(`u${u}_stick_back`)}
        </div>
        <div class="grid3">
          ${field(`u${u}_densidad`, "decimal")}
          ${field(`u${u}_viscosidad`, "decimal")}
          ${field(`u${u}_imagen_calza`, "url")}
        </div>
        <div>
          <label>u${u}_observaciones</label>
          <textarea name="u${u}_observaciones"></textarea>
        </div>
      </div>
    `;
    container.appendChild(det);
  }
}

function field(name, mode="text"){
  const label = `<label>${name}</label>`;
  if(mode==="url"){
    return `<div>${label}<input name="${name}" inputmode="url" placeholder="https://..." /></div>`;
  }
  if(mode==="decimal"){
    return `<div>${label}<input name="${name}" inputmode="decimal" /></div>`;
  }
  return `<div>${label}<input name="${name}" /></div>`;
}

// ===== Form =====
function formToObject(form){
  const o = {};
  const fd = new FormData(form);
  for(const [k,v] of fd.entries()) o[k] = v;
  return o;
}

async function save(e){
  e.preventDefault();
  const token = getToken();
  const data = formToObject($("frm"));

  if(!navigator.onLine){
    enqueue(data);
    toast("Sin internet: guardado en cola");
    setStatus("Offline", "err");
    return;
  }

  const r = await api({ action:"save", token, data });
  if(r.ok){
    toast("Guardado");
    setStatus("En línea", "ok");
  } else {
    enqueue(data);
    toast("Falló guardado: a cola");
  }
}

async function syncQueue(){
  if(!navigator.onLine){ toast("Sin internet"); return; }
  const token = getToken();
  const q = getQueue();
  if(q.length===0){ toast("Cola vacía"); return; }

  let ok=0;
  const remaining=[];
  for(const it of q){
    const r = await api({ action:"save", token, data: it.data });
    if(r.ok) ok++; else remaining.push(it);
  }
  setQueue(remaining);
  toast(`Sync: ${ok} enviados · ${remaining.length} pendientes`);
}

// ===== Auth =====
async function doLogin(){
  const usuario = $("user").value.trim();
  const password = $("pass").value;

  const r = await api({ action:"login", usuario, password });
  if(!r.ok){ toast(r.error || "Login inválido"); return; }

  setToken(r.token);
  $("loginBox").classList.add("hidden");
  $("appBox").classList.remove("hidden");
  setStatus(`En línea (${r.usuario})`, navigator.onLine ? "ok" : "err");

  await loadCatalogs();
  buildUnits();
  updateQueueInfo();
  toast("Listo");
}

function doLogout(){
  clearToken();
  location.reload();
}

// ===== Init =====
window.addEventListener("online", ()=>{ setStatus("En línea","ok"); syncQueue(); });
window.addEventListener("offline", ()=> setStatus("Offline","err"));

$("btnLogin").addEventListener("click", doLogin);
$("btnLogout").addEventListener("click", doLogout);
$("btnSync").addEventListener("click", syncQueue);
$("frm").addEventListener("submit", save);
$("sku").addEventListener("change", onSkuChange);

(async function init(){
  updateQueueInfo();
  const token = getToken();

  if(token){
    $("loginBox").classList.add("hidden");
    $("appBox").classList.remove("hidden");
    setStatus(navigator.onLine ? "En línea" : "Offline", navigator.onLine ? "ok" : "err");
    try{
      await loadCatalogs();
      buildUnits();
    } catch(e){
      toast(String(e.message || e));
    }
  } else {
    setStatus("Sin sesión","err");
  }
})();
