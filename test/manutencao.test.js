// Manutenção (04/12/2026): "+ Nova Reserva" → "🔧 Manutenção" fecha o quarto na
// PMS e, pelo calendário exportado, no Airbnb e no Booking. Não tem hóspede, valor
// nem pagamento e fica fora da ocupação. Supabase simulado; dados fictícios.
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";

const test = require("node:test");
const assert = require("node:assert/strict");
const { app, _setSupabaseForTests } = require("../server");
const { createFakeSupabase } = require("./helpers/fake-supabase");
const { TEST_USERS, ADMIN, STAFF } = require("./helpers/auth");
const { loadFrontend } = require("./helpers/frontend-harness");
const feedExport = require("../lib/feed-export");
const reports = require("../lib/reports");

let server, base;
test.before(async () => { server = app.listen(0); await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const call = (method, p, body, auth = ADMIN()) => fetch(base + p, { method, headers: { "Content-Type": "application/json", Authorization: auth },
  body: body ? JSON.stringify(body) : undefined }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
function banco(reservations = []) {
  const db = createFakeSupabase({ users: TEST_USERS.map(u => ({ ...u })), reservations, payments: [], audit_log: [], settings: [] }, { noOverlap: true });
  _setSupabaseForTests(db);
  return db;
}
const MANUT = { guestName: "Manutenção", roomId: "21", checkIn: "2099-03-10", checkOut: "2099-03-12", source: "manutencao", notes: "pintura" };

test("servidor: manutenção grava sem valor, sem pagamento e sem dados de hóspede, mesmo se o corpo trouxer", async () => {
  const db = banco();
  const r = await call("POST", "/reservations", { ...MANUT, id: "m1", amount: 900, payment: "cartao", phone: "44999", adults: 4, children: 2 });
  assert.equal(r.status, 200);
  const row = db.tables.reservations.find(x => x.id === "m1");
  assert.deepEqual([row.source, Number(row.amount), row.phone, row.adults, row.children], ["manutencao", 0, "", 1, 0]);
  assert.equal(db.tables.payments.length, 0);
});

test("servidor: manutenção ocupa o quarto (reserva nas mesmas noites leva 409)", async () => {
  banco();
  assert.equal((await call("POST", "/reservations", { ...MANUT, id: "m1" }, STAFF())).status, 200);
  const r = await call("POST", "/reservations", { guestName: "Hóspede Teste", roomId: "21", checkIn: "2099-03-11", checkOut: "2099-03-13", source: "direto" });
  assert.equal(r.status, 409);
});

test("servidor: manutenção da pousada toda pelo grupo, sem pagamento", async () => {
  const db = banco();
  const r = await call("POST", "/reservations/group", { rows: feedExport.ALL_ROOMS.map(room => ({ ...MANUT, id: "c" + room, roomId: room, amount: 100, notes: "[Casa toda:t9]" })) });
  assert.equal(r.status, 200);
  assert.equal(db.tables.reservations.filter(x => x.source === "manutencao").length, 9);
  assert.ok(db.tables.reservations.every(x => Number(x.amount) === 0));
  assert.equal(db.tables.payments.length, 0);
});

test("servidor: editar uma manutenção mantém o valor zerado", async () => {
  const db = banco([{ id: "m1", room_id: "21", guest_name: "Manutenção", check_in: "2099-03-10", check_out: "2099-03-12", source: "manutencao", status: "confirmed", amount: 0, notes: "" }]);
  const r = await call("PUT", "/reservations/m1", { source: "manutencao", checkOut: "2099-03-14", amount: 500 });
  assert.equal(r.status, 200);
  const row = db.tables.reservations.find(x => x.id === "m1");
  assert.deepEqual([row.check_out, Number(row.amount)], ["2099-03-14", 0]);
});

test("calendário exportado: manutenção fecha a data para o Airbnb e para o Booking", () => {
  const rows = [{ id: "m1", room_id: "21", check_in: "2099-03-10", check_out: "2099-03-12", status: "confirmed", source: "manutencao", guest_name: "Manutenção" }];
  for (const channel of feedExport.CHANNELS) {
    const ical = feedExport.buildCalendar(feedExport.feedRows(rows, { channel, product: "21" }), { channel, product: "21" });
    assert.match(ical, /DTSTART;VALUE=DATE:20990310/);
    assert.match(ical, /SUMMARY:Reservado/);
    assert.doesNotMatch(ical, /Manuten|pintura/);
  }
  // A Casa Fechada do Airbnb também fecha, porque um quarto dela está fechado.
  assert.match(feedExport.buildCalendar(feedExport.feedRows(rows, { channel: "airbnb", product: "CF" }), { channel: "airbnb", product: "CF" }), /20990310/);
});

test("relatório: noites de manutenção não contam como ocupação", () => {
  const o = reports.occupancy([{ room_id: "21", check_in: "2099-03-10", check_out: "2099-03-12", status: "confirmed", source: "manutencao", guest_name: "Manutenção" }], "2099-03");
  assert.equal(o.occupied, 0);
  assert.equal(o.blockedOnly, 2);
});

// ── Tela ──────────────────────────────────────────────────────────────────────
function tela(list) {
  const fe = loadFrontend({});
  const t = fe.run("todayStr()");
  const d = (n) => fe.run(`(() => { const x = new Date(${JSON.stringify(t)} + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + ${n}); return x.toISOString().slice(0, 10); })()`);
  const rows = list(d).map((r) => ({ adults: 1, children: 0, status: "confirmed", notes: "", ...r }));
  fe.run(`reservations = ${JSON.stringify(rows)}.map(normalizeRes); cleanedRooms = new Set(); checkedInRooms = new Set();`);
  return fe;
}
const kpis = (html) => Object.fromEntries([...html.matchAll(/class="val">(\d+)<\/div><div class="lbl">.*?<\/span>([^<]+)<\/div>/g)].map(m => [m[2], Number(m[1])]));
const card = (html, room) => {
  const i = html.indexOf(`<span class="room-num">${room}</span>`);
  const fim = html.indexOf('<div class="room-card', i);
  return html.slice(html.lastIndexOf('<div class="room-card', i), fim < 0 ? undefined : fim);
};

test("mapa: quarto em manutenção aparece como Manutenção, fora de Ocupados, Check-ins e Disponíveis", () => {
  const fe = tela((d) => [{ id: "m1", roomId: "21", guestName: "Manutenção", source: "manutencao", checkIn: d(0), checkOut: d(2) }]);
  const html = fe.run("renderMap()");
  assert.match(card(html, "21"), /st-maintenance/);
  assert.match(card(html, "21"), /reabre/);
  assert.doesNotMatch(card(html, "21"), /Check-in feito/);
  const k = kpis(html);
  assert.equal(k["Ocupados"], 0);
  assert.equal(k["Check-ins"], 0);
  assert.equal(k["Disponíveis"], 8);
});

test("mapa: manutenção da pousada toda não vira banner de Casa Fechada", () => {
  const fe = tela((d) => ["10", "11", "12", "20", "21", "22", "23", "24", "25"].map(id =>
    ({ id: "c" + id, roomId: id, guestName: "Manutenção", source: "manutencao", checkIn: d(-1), checkOut: d(3), groupId: "cf:t1" })));
  const html = fe.run("renderMap()");
  assert.doesNotMatch(html, /🏡<\/span>/);
  assert.match(card(html, "24"), /st-maintenance/);
  assert.equal(kpis(html)["Disponíveis"], 0);
});

test("Nova Reserva tem a aba Manutenção, e o formulário grava canal manutencao sem valor", async () => {
  const fe = loadFrontend({ fields: { "f-roomId": "22", "f-guestName": "Manutenção", "f-source": "manutencao", "f-checkIn": "2099-04-01",
    "f-checkOut": "2099-04-03", "f-adults": "1", "f-children": "0", "f-notes": "ar-condicionado", "f-amount": "300" } });
  fe.run(`authRole = "admin"; reservations = [];`);
  const form = fe.run(`maintenanceForm({ roomId: "22", checkIn: "2099-04-01", checkOut: "", notes: "" }, false)`);
  assert.match(form, /Fechar datas/);
  assert.match(form, /Reabre em/);
  assert.match(fe.run(`newKindTabs("reserva")`), /🔧 Manutenção/);
  await fe.run(`submitForm(null)`);
  const post = fe.calls.find(c => c.method === "POST" && c.path.endsWith("/reservations"));
  assert.ok(post, "deveria chamar POST /reservations");
  assert.equal(post.body.source, "manutencao");
  assert.equal(post.body.amount, undefined);
  assert.equal(fe.calls.filter(c => c.path.includes("/transactions") || c.path.includes("/payments")).length, 0);
});
