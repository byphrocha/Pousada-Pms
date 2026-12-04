// Parte do frontend da PMS (PMS-017). Carregado em ordem por index.html;
// todos os arquivos compartilham o escopo global, como o antigo script único.
// ─── MAP VIEW ─────────────────────────────────────────────────────────────────
// Grupo da reserva (PMS-006: group_id; reservas antigas: marcação nas notas).
const isCasaFechadaRes = r => String(r.groupId || "").startsWith("cf:") || /\[Casa toda:/.test(r.notes || "");
// Uma entrada por estadia: CF e 11+12 viram uma linha só, com o nome do produto.
function oneStayPerGroup(list) {
  const seen = new Set(), out = [];
  for (const r of list) {
    const tag = r.groupId || ((r.notes || "").match(/\[(?:Casa toda|Suíte grupo):([^\]]+)\]/) || [])[1] ||
      (isSuiteRes(r) ? `suite|${r.source}|${r.checkIn}|${r.checkOut}` : null);
    const key = tag ? "g:" + tag : "r:" + r.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ res: r, label: isCasaFechadaRes(r) ? "CF" : isSuiteRes(r) ? "11+12" : r.roomId });
  }
  return out;
}
// Manutenção da casa toda não é Casa Fechada: cada quarto aparece em "Manutenção".
const cfToday = pred => reservations.find(r => occupiesGuest(r) && isCasaFechadaRes(r) && pred(r, todayStr())) || null;
// Casa Fechada em andamento: os quartos aparecem ocupados. Exceção no DIA DA CHEGADA:
// quarto que teve saída hoje e ainda não foi limpo aparece como "Limpeza" (com o botão
// "✓ Limpo"), porque a CF só pode entrar depois da limpeza.
function cfRoomStatus(cfAtiva, roomId) {
  if (!cfAtiva) return getRoomStatus(roomId);
  return cfAtiva.checkIn === todayStr() && getRoomStatus(roomId) === "cleaning" ? "cleaning" : "occupied";
}
function getCasaFechadaToday()    { return cfToday((r, t) => r.checkIn <= t && r.checkOut > t); }
function getCasaFechadaCheckin()  { return cfToday((r, t) => r.checkIn === t); }
function getCasaFechadaCheckout() { return cfToday((r, t) => r.checkOut === t); }

// Cartão de quarto: superfície neutra, faixa e etiqueta na cor do estado (o estado
// vem escrito, não só pela cor), hóspede e data de saída. Um desenho só para
// todos os quartos, inclusive 11 e 12 dentro da suíte.
// Nome para exibir. O iCal do Airbnb/Booking não traz o nome do hóspede: chega
// "Reserved", "CLOSED - Not available" etc. Mostra o canal em vez do texto do feed.
// Só exibição: o dado no banco não muda.
const SRC_LABEL = { direto: "Direto", booking: "Booking", airbnb: "Airbnb", manutencao: "Manutenção" };
function guestDisplay(r) {
  const n = String((r && r.guestName) || "").trim();
  const src = SRC_LABEL[r && r.source] || "";
  if (r && r.source === "airbnb" && CAL_BLOCK_RE.test(n)) return { text: "Bloqueio Airbnb", generic: true };
  if (isMaintRes(r)) return { text: "🔧 " + (n || "Manutenção"), generic: true };
  if (!n || GENERIC_NAMES.test(n)) return { text: src ? `${src} · sem nome` : "Sem nome", generic: true };
  return { text: n, generic: false };
}

function roomCardHtml(room, st, res, cf) {
  const s = STATUS[st] || STATUS.free;
  const g = res ? guestDisplay(res) : null;
  const src = res && SRC_LABEL[res.source] && !isMaintRes(res) ? ` · ${SRC_LABEL[res.source]}` : "";
  const out = res && res.checkOut ? `<div class="rc-out">${isMaintRes(res) ? "reabre" : "sai"} ${esc(fmtDate(res.checkOut).slice(0, 5))}${esc(src)}</div>` : "";
  return `<div class="room-card st-${esc(st)}" style="--sc:${s.color}" onclick="handleRoomClick('${esc(room.id)}')"
    title="Quarto ${esc(room.id)} — ${esc(s.label)}${g ? " — " + esc(g.text) : ""}">
    <div class="rc-top"><span class="room-num">${esc(room.id)}</span><span class="rc-chip">${s.icon} ${esc(s.label)}</span></div>
    <div class="room-type">${esc(room.type)} · <span class="nw">${room.climate === "AC" ? "❄ AC" : "💨 Vent."}</span></div>
    ${res ? `<div class="rc-guest${g.generic ? " rc-empty" : ""}">${esc(g.text)}</div>${out}` : ""}
    ${!cf && st === "checkin" ? `<button class="clean-btn rc-act" onclick="markCheckedIn('${esc(room.id)}',event)">✓ Check-in feito</button>` : ""}
    ${!cf && st === "cleaning" ? `<button class="clean-btn rc-act" onclick="markClean('${esc(room.id)}',event)">✓ Limpo</button>` : ""}
    ${(() => { const k = !cf && undoableMark(room.id); return k
      ? `<button class="rc-undo" onclick="unmarkRoomState('${esc(room.id)}','${k}',event)">↩ Desfazer ${UNDO_LABEL[k]}</button>` : ""; })()}
  </div>`;
}

function renderMap() {
  const t        = todayStr();
  const cfAtiva    = getCasaFechadaToday();
  const cfCheckin  = getCasaFechadaCheckin();
  const cfCheckout = getCasaFechadaCheckout();

  // Se há Casa Fechada, todos os quartos são contados como ocupados
  // Quartos físicos ocupados (um quarto com duas linhas conta uma vez).
  const cfLimpeza = cfAtiva ? ROOMS.filter(r => cfRoomStatus(cfAtiva, r.id) === "cleaning") : [];
  const occupied = cfAtiva
    ? ROOMS.filter(r => !cfLimpeza.includes(r)).map(r => ({roomId: r.id}))  // virtual: todos ocupados, menos os que aguardam limpeza
    : [...new Set(reservations.filter(r=>occupiesGuest(r)&&r.checkIn<=t&&r.checkOut>t).map(r=>r.roomId))].map(roomId=>({roomId}));

  // Chegadas e saídas: uma por estadia (CF e 11+12 contam uma vez). Pendente fica à parte.
  const checkins  = oneStayPerGroup(reservations.filter(r=>occupiesGuest(r)&&r.checkIn===t));
  const checkouts = oneStayPerGroup(reservations.filter(r=>occupiesGuest(r)&&r.checkOut===t));
  const toConfirm = oneStayPerGroup(reservations.filter(r=>r.status==="pending"&&r.checkIn===t));
  const cleaning  = cfAtiva ? cfLimpeza : ROOMS.filter(r=>getRoomStatus(r.id)==="cleaning");
  // Em manutenção (e sem hóspede no quarto): não está disponível nem ocupado.
  const inMaint   = cfAtiva ? [] : ROOMS.filter(r=>getRoomStatus(r.id)==="maintenance" && !occupied.some(o=>o.roomId===r.id));

  // KPIs
  let html = `<div class="kpi-grid">`;
  [
    [occupied.length, "#ef4444","Ocupados"],
    [checkins.length,  "#3b82f6","Check-ins"],
    [checkouts.length, "#f59e0b","Check-outs"],
    [cleaning.length, "#a855f7","Em Limpeza"],
    [cfAtiva ? 0 : ROOMS.length - occupied.length - cleaning.length - inMaint.length, "#22c55e","Disponíveis"],
  ].forEach(([v,c,l])=>{
    html+=`<div class="kpi" style="--kc:${c}"><div class="val">${v}</div><div class="lbl"><span class="legend-dot" style="background:${c}"></span>${l}</div></div>`;
  });
  html+=`</div>`;

  // Banner Casa Fechada
  if (cfAtiva) {
    html+=`<div style="background:#0f1e2b;border:1px solid #3b82f644;border-radius:10px;padding:12px 18px;
      margin-bottom:16px;display:flex;align-items:center;gap:12px">
      <span style="font-size:24px">🏡</span>
      <div>
        <div style="font-size:13px;font-weight:700;color:#3b82f6">Casa Fechada</div>
        <div class="meta-tight">
          ${esc(cfAtiva.guestName)} · ${fmtRange(cfAtiva.checkIn, cfAtiva.checkOut)}
        </div>
      </div>
      <span class="pill" style="background:#3b82f622;color:#3b82f6;margin-left:auto">CF</span>
    </div>`;
  }

  // Legend
  html+=`<div class="legend">`;
  Object.entries(STATUS).forEach(([k,v])=>{
    html+=`<div class="legend-item"><div class="legend-dot" style="background:${v.color}"></div>${v.label}</div>`;
  });
  html+=`</div>`;

  // Room grid — quartos 11 e 12 aparecem agrupados como suíte
  html+=`<div class="room-grid">`;
  ROOMS.forEach(room=>{
    // Quarto 11 → abre o bloco da suíte
    if (room.id==="11") {
      const st11 = cfRoomStatus(cfAtiva, "11");
      const st12 = cfRoomStatus(cfAtiva, "12");
      const res11= cfAtiva ? cfAtiva : getRoomRes("11");
      const res12= cfAtiva ? cfAtiva : getRoomRes("12");
      const suiteOccupied = ["11","12"].every(id=>["occupied","checkin"].includes(getRoomStatus(id)));
      const bothFree      = ["11","12"].every(id=>getRoomStatus(id)==="free");

      html+=`<div class="suite-group">
        <div class="suite-label">🔗 Suíte 11+12</div>
        <div class="suite-rooms">
          ${roomCardHtml(ROOMS.find(r=>r.id==="11"), st11, res11, !!cfAtiva && st11 !== "cleaning")}
          ${roomCardHtml(ROOMS.find(r=>r.id==="12"), st12, res12, !!cfAtiva && st12 !== "cleaning")}
        </div>
        ${bothFree
          ? `<button class="suite-join-btn" onclick="openSuiteModal()">+ Reservar Suíte 11+12 juntos</button>`
          : suiteOccupied
            ? `<div style="font-size:12px;color:#f59e0b;text-align:center;padding:4px 0;opacity:.8">Suíte ocupada em conjunto</div>`
            : ""}
      </div>`;
      return; // pula o render individual do 11
    }
    if (room.id==="12") return; // já renderizado dentro da suíte

    // Casa Fechada: todos os quartos ocupados
    const st  = cfRoomStatus(cfAtiva, room.id);
    const s   = STATUS[st];
    const res = cfAtiva ? cfAtiva : getRoomRes(room.id);
    html+=roomCardHtml(room, st, res, !!cfAtiva && st !== "cleaning");
  });
  html+=`</div>`;

  // Hoje agenda
  if (checkins.length||checkouts.length||toConfirm.length) {
    html+=`<div class="agenda"><div class="section-title">Hoje</div>
    <div class="agenda-grid">`;
    const cols = [["Chegadas (check-in)",checkins,"#3b82f6","#0f1e2b"],["Saídas (check-out)",checkouts,"#f59e0b","#2b1e0a"]];
    // Pendente não ocupa o quarto: aparece à parte até ser confirmada.
    if (toConfirm.length) cols.push(["⏳ A confirmar (pendente)",toConfirm,"#94a3b8","transparent"]);
    cols.forEach(([lbl,list,clr,bg])=>{
      html+=`<div><div class="agenda-lbl" style="color:${clr}">${lbl}</div>`;
      if (!list.length) { html+=`<div style="color:var(--mu);font-size:13px">Nenhuma hoje</div>`; }
      list.forEach(({res:r,label})=>{
        // Pendente: o quarto está livre, então o toque abre a própria reserva para confirmar.
        const act = r.status==="pending" ? `openEditModal('${esc(r.id)}')` : `handleRoomClick('${esc(r.roomId)}')`;
        html+=`<div class="agenda-row" style="background:${bg};border:1px solid ${clr}44" onclick="${act}">
          <span class="agenda-room" style="color:${clr}">${esc(label)}</span>
          <div>
            <div style="color:var(--tx);font-size:13px;font-weight:600">${esc(guestDisplay(r).text)}</div>
            <div style="color:var(--dm);font-size:12px">${r.adults} adulto(s)${r.children>0?` + ${r.children} criança(s)`:""}</div>
          </div>
        </div>`;
      });
      html+=`</div>`;
    });
    html+=`</div></div>`;
  }
  return html;
}
