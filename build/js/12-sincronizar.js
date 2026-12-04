// Parte do frontend da PMS (PMS-017). Carregado em ordem por index.html;
// todos os arquivos compartilham o escopo global, como o antigo script único.
// ─── URLs de exportação (PMS-012: nunca ficar em "Carregando…" para sempre) ───
// Estado explícito: idle → loading → ok | error. Erro sempre vira mensagem na tela.
let calUrlsState = "idle";
let calUrls = null;
let calUrlsError = null;
let calChannels = null; // PMS-010 passo 2: { airbnb: {anúncio: url}, booking: {...} }
async function loadCalUrls() {
  if (calUrlsState === "loading") return;
  calUrlsState = "loading";
  const r = await api("GET", "/calendar-urls");
  if (r && r.urls && typeof r.urls === "object") {
    calUrls = r.urls; calChannels = r.channels || null; calUrlsError = null; calUrlsState = "ok";
  } else {
    calUrls = null; calUrlsState = "error";
    if (r && r.code === "CALENDAR_TOKEN_MISSING") {
      calUrlsError = "As URLs novas (com token) ainda não estão ativas: falta a variável CALENDAR_TOKEN no Render. " +
        "As URLs que já estão cadastradas no Booking/Airbnb continuam funcionando. " +
        "Não troque nada nas plataformas agora: a troca faz parte do plano de transição (PMS-010).";
    } else {
      calUrlsError = apiErrorMessage(r) || "Não foi possível carregar as URLs de exportação.";
    }
  }
  const el = document.getElementById("cal-urls-section");
  if (el) el.innerHTML = renderCalUrls();
}

function renderCalUrls() {
  if (calUrlsState === "idle") loadCalUrls();
  if (calUrlsState === "error") {
    return `<div style="color:#f59e0b;font-size:12px;padding:8px 0;line-height:1.6">
      ⚠️ ${calUrlsError}
      <div style="margin-top:8px"><button class="btn" onclick="calUrlsState='idle';document.getElementById('cal-urls-section').innerHTML=renderCalUrls()">Tentar de novo</button></div>
    </div>`;
  }
  if (calUrlsState !== "ok" || !calUrls) {
    return `<div style="color:var(--mu);font-size:12px">Carregando URLs…</div>`;
  }
  return calUrlRowsHtml(calChannels) + calGeneralUrlsHtml(calUrls);
}

// Uma linha "nome · link · Copiar" (links gerais e por plataforma).
function copyUrlRow(label, url) {
  return `<div class="url-row">
      <div class="url-label">${esc(label)}</div>
      <input readonly value="${esc(url)}" class="url-input" onclick="this.select()" title="Clique para selecionar">
      <button class="btn" onclick="copyCalUrl('${esc(url)}')">Copiar</button>
    </div>`;
}

// Links gerais (todas as origens) continuam existindo para não quebrar nada já
// cadastrado (regra 3), mas ficam recolhidos: num anúncio de OTA eles devolvem
// as reservas do próprio anúncio.
function calGeneralUrlsHtml(urls) {
  const order = ["CF", "11+12", "10", "11", "12", "20", "21", "22", "23", "24", "25"];
  const rows = order.filter(id => urls[id]).map(id => copyUrlRow(CAL_PRODUCT_LABEL[id] || "Qto " + id, urls[id])).join("");
  if (!rows) return "";
  return `<details style="margin-top:14px"><summary style="cursor:pointer;font-size:12px;color:var(--dm)">Links gerais por quarto (todas as origens)</summary>
    <div style="font-size:12px;color:var(--dm);margin:8px 0;line-height:1.6">Para uso fora das plataformas. Não cole estes links num anúncio do Booking ou do Airbnb: eles incluem as reservas do próprio anúncio.</div>
    <div class="stack">${rows}</div></details>`;
}

// Uma linha por anúncio que existe em cada plataforma (Booking: 20, 22, 24;
// Airbnb: os anúncios cadastrados em Sincronizar). Cada link já vem sem eco e
// sem os bloqueios automáticos do Airbnb (lib/feed-export.js).
const CAL_PRODUCT_LABEL = { CF: "🏡 Casa Fechada", "11+12": "🔗 Suíte 11+12" };
function calUrlRowsHtml(channels) {
  if (!channels) return `<div style="color:var(--mu);font-size:12px">Nenhum link disponível.</div>`;
  const row = (id, url) => copyUrlRow(CAL_PRODUCT_LABEL[id] || "Quarto " + id, url);
  let s = "";
  for (const [ch, title] of [["booking", "Para colar no Booking"], ["airbnb", "Para colar no Airbnb"]]) {
    const list = Object.entries(channels[ch] || {});
    s += `<div style="font-size:13px;font-weight:700;margin:12px 0 8px">${title}</div>`;
    s += list.length ? `<div class="stack">${list.map(([id, url]) => row(id, url)).join("")}</div>`
                     : `<div style="color:var(--mu);font-size:12px">Nenhum anúncio desta plataforma cadastrado em Sincronizar.</div>`;
  }
  s += `<div style="font-size:12px;color:var(--dm);margin-top:12px;line-height:1.6">
    Cada link fecha no anúncio as datas ocupadas por <b>outros</b> canais e pelas reservas diretas.
    Ele não devolve as reservas do próprio anúncio nem os bloqueios automáticos do Airbnb.
    <b>Não troque links já cadastrados nas plataformas sem o plano de transição (PMS-010).</b>
  </div>`;
  return s;
}

function copyCalUrl(url) {
  navigator.clipboard.writeText(url).then(() => {
    alert("URL copiada!\n\n" + url);
  }).catch(() => {
    prompt("Copie a URL abaixo:", url);
  });
}

// ─── CALENDÁRIOS VIEW ─────────────────────────────────────────────────────────
function renderCalendarios() {
  // Links que as plataformas importam (um por anúncio, com chave). O link antigo
  // /calendar/<quarto>.ics foi desligado em 03/12/2026: aparecia aqui e chegou a
  // ser colado por engano no Booking.
  return `
  <div class="card-panel" style="margin-bottom:20px">
    <div style="font-size:13px;color:var(--dm);line-height:1.7;margin-bottom:12px">
      <b style="color:var(--tx)">Como funciona:</b> cada anúncio do Booking e do Airbnb importa o link
      da PMS correspondente. A PMS fecha nele as datas ocupadas pelos <b style="color:var(--tx)">outros</b>
      canais e pelas reservas diretas. Copie sempre da lista da plataforma certa.
    </div>
    <div id="cal-urls-section">${renderCalUrls()}</div>
  </div>

  <div style="font-size:13px;color:#0066cc;font-weight:700;margin-bottom:12px">No Booking.com</div>
  <div class="card-panel" style="margin-bottom:20px;font-size:13px;line-height:1.9;color:var(--dm)">
    <b style="color:var(--tx)">1.</b> Extranet → <b style="color:var(--tx)">Tarifas e disponibilidade → Sincronizar calendários</b><br>
    <b style="color:var(--tx)">2.</b> No tipo de quarto certo: <b style="color:var(--tx)">Adicionar ligação ao calendário</b><br>
    <b style="color:var(--tx)">3.</b> Cole o link de <b style="color:var(--tx)">"Para colar no Booking"</b> daquele quarto; nome: "PMS Pousada"<br>
    <b style="color:var(--tx)">4.</b> <b style="color:var(--tx)">Próximo passo → Ignorar este passo → Ignorar exportar</b><br>
    <b style="color:var(--tx)">5.</b> <b style="color:var(--tx)">Atualizar ligação</b> para o Booking ler na hora<br>
    <div style="margin-top:8px;font-size:12px;color:var(--mu)">O aviso amarelo "Exportação necessária" é normal: a ligação só importa.
      Não remova as ligações "test": é por elas que a PMS lê o Booking.</div>
  </div>

  <div style="font-size:13px;color:#ff5a5f;font-weight:700;margin-bottom:12px">No Airbnb</div>
  <div class="card-panel" style="margin-bottom:20px;font-size:13px;line-height:1.9;color:var(--dm)">
    <b style="color:var(--tx)">1.</b> Abra o anúncio → <b style="color:var(--tx)">Disponibilidade → Conectar a outro site</b><br>
    <b style="color:var(--tx)">2.</b> Ignore a Etapa 1 (a PMS já lê o Airbnb)<br>
    <b style="color:var(--tx)">3.</b> Etapa 2: cole o link de <b style="color:var(--tx)">"Para colar no Airbnb"</b> daquele anúncio; nome: "PMS Pousada"<br>
    <b style="color:var(--tx)">4.</b> <b style="color:var(--tx)">Adicionar calendário</b><br>
    <div style="margin-top:8px;font-size:12px;color:var(--mu)">Confira o anúncio pelo número no endereço da página antes de colar.</div>
  </div>

  <div class="card-panel" style="font-size:12px;line-height:1.8;color:var(--dm)">
    ⏱️ Não é tempo real: a PMS lê as plataformas a cada 15 min; Booking e Airbnb leem a PMS a cada
    algumas horas (ou na hora, pelo botão de atualizar). Venda dupla nessa janela aparece no aviso vermelho e no celular.
  </div>`;
}



function renderSync() {
  let html = `
  <!-- ── Seção: URLs de exportação do calendário ── -->
  <div style="background:var(--bg2);border:1px solid var(--bd);border-radius:12px;padding:16px 18px;margin-bottom:24px">
    <div style="font-size:12px;color:#22c55e;font-weight:700;margin-bottom:12px">
      📤 Exportar o calendário do PMS para Booking e Airbnb
    </div>
    <div style="font-size:12px;color:var(--dm);margin-bottom:14px;line-height:1.6">
      Cole estas URLs no Booking e Airbnb para que eles bloqueiem automaticamente
      as datas já reservadas no PMS (reservas diretas, etc).
    </div>
    <div id="cal-urls-section">${renderCalUrls()}</div>
  </div>

  <div class="sync-info">
    <b style="color:var(--tx)">Como usar o iCal (importar Booking/Airbnb → PMS):</b> Cole o link iCal do
    <b style="color:#0066cc">Booking.com</b> e do <b style="color:#ff5a5f">Airbnb</b> para cada quarto.
    O servidor busca as reservas e evita overbooking.<br><br>
    <b style="color:var(--tx)">Booking:</b> Extranet → Propriedade → Calendário → Exportar iCal<br>
    <b style="color:var(--tx)">Airbnb:</b> Calendário → Exportar → Copiar link
  </div>`;

  // iCal pousada toda (Airbnb)
  const cfUrl = (icalUrls["airbnb"]||{})["CF"]||"";
  html+=`<div style="margin-bottom:22px;background:#0f1e2b;border:1px solid #3b82f644;border-radius:12px;padding:14px">
    <div style="font-size:12px;color:#3b82f6;font-weight:700;margin-bottom:10px">
      🏡 Pousada toda: Casa Fechada (Airbnb)
    </div>
    <div style="display:flex;gap:10px;align-items:center">
      <div style="width:42px;color:#3b82f6;font-weight:800;font-size:12px;text-align:center;
        background:#0f1e2b;border-radius:6px;padding:4px 2px;border:1px solid #3b82f644">CF</div>
      <input style="flex:1;background:var(--bg0);border:1px solid ${cfUrl?"#3b82f655":"var(--bd)"};border-radius:8px;
        color:${cfUrl?"var(--tx)":"var(--bd)"};padding:8px 12px;font-size:11px;outline:none;font-family:inherit"
        value="${esc(cfUrl)}" placeholder="URL iCal do anúncio da pousada toda (Airbnb)"
        oninput="setIcalUrl('airbnb','CF',this.value)">
    </div>
    <div style="font-size:10px;color:var(--mu);margin-top:6px;padding-left:52px">
      Importa como Casa Fechada — bloqueia todos os ${ROOMS.length} quartos automaticamente.
    </div>
  </div>`;

  [["booking","🔵 Booking.com","#0066cc"],["airbnb","🔴 Airbnb","#ff5a5f"]].forEach(([src,label,clr])=>{
    html+=`<div style="margin-bottom:22px">
      <div style="font-size:12px;color:${clr};font-weight:700;margin-bottom:12px">${label}</div>`;

    // Airbnb: suíte 11+12 tem um único link — mostra campo combinado em vez de dois separados
    const roomsToShow = src==="airbnb"
      ? ROOMS.filter(r=>r.id!=="11"&&r.id!=="12")
      : ROOMS;

    if (src==="airbnb") {
      const val = (icalUrls["airbnb"]||{})["11+12"]||"";
      html+=`<div style="margin-bottom:10px">
        <div style="font-size:12px;color:#f59e0b;font-weight:700;margin-bottom:6px">
          🔗 Suíte 11+12 (anúncio combinado)
        </div>
        <div style="display:flex;gap:10px;align-items:center">
          <div style="width:42px;color:#f59e0b;font-weight:800;font-size:12px;text-align:center;
            background:#2b1e0a;border-radius:6px;padding:4px 2px;border:1px solid #f59e0b44">11+12</div>
          <input style="flex:1;background:var(--bg0);border:1px solid ${val?"#f59e0b55":"var(--bd)"};border-radius:8px;
            color:${val?"var(--tx)":"var(--bd)"};padding:8px 12px;font-size:11px;outline:none;font-family:inherit"
            value="${esc(val)}" placeholder="URL iCal única do anúncio Suíte 11+12 no Airbnb"
            oninput="setIcalUrl('airbnb','11+12',this.value)">
        </div>
        <div style="font-size:10px;color:var(--mu);margin-top:4px;padding-left:52px">
          Esta URL criará reservas automaticamente nos quartos 11 e 12 simultaneamente.
        </div>
      </div>
      <div style="border-top:1px solid var(--bd);margin:12px 0 10px"></div>
      <div style="font-size:12px;color:var(--mu);font-weight:700;margin-bottom:8px">Quartos individuais</div>`;
    }

    roomsToShow.forEach(r=>{
      const val = (icalUrls[src]||{})[r.id]||"";
      html+=`<div style="display:flex;gap:10px;align-items:center;margin-bottom:6px">
        <div style="width:32px;color:var(--bl);font-weight:800;font-size:14px;text-align:center">${r.id}</div>
        <input style="flex:1;background:var(--bg0);border:1px solid var(--bd);border-radius:8px;
          color:${val?"var(--tx)":"var(--bd)"};padding:8px 12px;font-size:11px;outline:none;font-family:inherit"
          value="${esc(val)}" placeholder="URL iCal — Qto ${r.id} (${r.type})"
          oninput="setIcalUrl('${src}','${r.id}',this.value)">
      </div>`;
    });
    html+=`</div>`;
  });

  if (syncHealth) {
    const okLine = syncHealth.neverRan ? "Nenhuma sincronização registrada ainda."
      : syncHealth.ok ? `✅ Última sincronização ${fmtWhen(syncHealth.lastRunAt)}: todos os calendários em dia.`
      : `⚠️ ${syncWarning()}`;
    html+=`<div style="font-size:12px;color:var(--dm);margin-bottom:12px">${esc(okLine)}</div>`;
    const echo = echoNote(syncHealth.echoes);
    if (echo) html+=`<div style="font-size:12px;color:var(--dm);margin:-4px 0 12px;line-height:1.6">${esc(echo)}</div>`;
  }
  html+=`<div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap">
    <button class="btn btn-green" onclick="saveUrls()">💾 Salvar URLs</button>
    <button class="btn btn-blue" id="sync-btn" onclick="doSync()">🔄 Sincronizar Agora</button>
    <button class="btn" id="clean-btn" onclick="doCleanup()" title="Marca como cancelados os bloqueios do Airbnb que já terminaram. Nada é apagado; bloqueios atuais e futuros ficam.">🧹 Arquivar bloqueios antigos</button>
  </div>`;

  if (syncLog.length) {
    html+=`<div class="log-box" id="log-box">${syncLog.map(l=>`<div>${l}</div>`).join("")}</div>`;
  }
  html += renderFeedInventory();
  return html;
}

// ─── Quem consulta os calendários do PMS (PMS-010, passo 1) ───────────────────
// Inventário para decidir com segurança a troca de links (regra 3).
let feedInventory = null;
async function loadFeedInventory() {
  const d = await api("GET", "/calendar/inventory");
  feedInventory = d && Array.isArray(d.feeds) ? d.feeds : [];
  render();
}
// Nome de cada tipo de link no inventário. Desconhecido aparece como veio
// (nunca como "antigo", que levaria a conclusão errada na troca de links).
function feedVariantLabel(v) {
  return { legado: "🔓 antigo (sem token)", token: "🔒 geral com token",
           "canal-booking": "🔒 link do Booking", "canal-airbnb": "🔒 link do Airbnb" }[v] || String(v);
}
function renderFeedInventory() {
  const head = `<div style="margin-top:20px;font-size:13px;color:var(--mu);font-weight:700">Quem consulta os calendários do PMS</div>`;
  if (feedInventory === null)
    return `${head}<button class="btn" style="margin-top:8px" onclick="loadFeedInventory()">📋 Ver inventário de acessos</button>`;
  if (!feedInventory.length)
    return `${head}<div style="font-size:12px;color:var(--mu);margin-top:8px">Nenhum acesso registrado ainda (o registro começou com esta versão).</div>`;
  const rows = feedInventory
    .sort((a, b) => (a.variant + a.room).localeCompare(b.variant + b.room))
    .flatMap(f => Object.entries(f.agents || {}).map(([agent, a]) => `<tr>
      <td>${esc(feedVariantLabel(f.variant))}</td>
      <td>${esc(f.room === "CF" ? productName("CF") : f.room)}</td><td>${esc(agent)}</td>
      <td style="text-align:right">${Number(a.count) || 0}</td>
      <td>${esc(new Date(a.lastAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</td>
      <td>${a.lastStatus === 200 ? "ok" : esc(String(a.lastStatus))}</td></tr>`)).join("");
  return `${head}
    <div style="overflow-x:auto;margin-top:8px"><table style="width:100%;font-size:11px;border-collapse:collapse">
      <thead><tr style="color:var(--mu);text-align:left"><th>Feed</th><th>Quarto</th><th>Quem</th><th style="text-align:right">Acessos</th><th>Último</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div style="font-size:10px;color:var(--mu);margin-top:6px">Só registra a plataforma, o quarto e a variante do link — nunca o token.</div>`;
}

function setIcalUrl(src, roomId, val) {
  if (!icalUrls[src]) icalUrls[src]={};
  icalUrls[src][roomId]=val;
}

async function saveUrls() {
  const r = await api("POST","/urls", icalUrls);
  const err = apiErrorMessage(r);
  // Antes mostrava "sucesso" mesmo quando o servidor recusava (PMS-012).
  alert(err ? `Não foi possível salvar as URLs: ${err}` : "URLs salvas com sucesso!");
}

async function doCleanup() {
  const btn = document.getElementById("clean-btn");
  if (btn) btn.disabled = true;
  syncLog = ["🧹 Arquivando bloqueios do Airbnb que já terminaram..."];
  render();
  try {
    const data = await api("POST", "/cleanup-blocked");
    if (data.ok) {
      syncLog = [`✅ ${data.cancelled} bloqueio(s) já encerrado(s) marcado(s) como cancelado(s). Nada foi apagado.`];
    } else {
      syncLog = ["✗ Erro: " + (apiErrorMessage(data) || "desconhecido")];
    }
  } catch(e) {
    syncLog = ["✗ Erro: " + e.message];
  }
  if (btn) btn.disabled = false;
  render();
  await loadAll();
}

async function doSync() {
  const btn = document.getElementById("sync-btn");
  if (btn) btn.disabled=true;
  syncLog=["⏳ Sincronizando..."];
  render();
  try {
    const data = await api("POST","/sync");
    syncLog = data.log || ["✅ Concluído"];
  } catch(e) {
    syncLog=["✗ Erro: "+e.message];
  }
  if (btn) btn.disabled=false;
  render();
  await loadAll();
  const lb = document.getElementById("log-box");
  if (lb) lb.scrollTop=lb.scrollHeight;
}
