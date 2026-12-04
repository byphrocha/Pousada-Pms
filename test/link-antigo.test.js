// Link antigo do calendário (/calendar/<quarto>.ics, sem chave): desligado em
// 03/12/2026. Nenhuma plataforma o usa; ele mostrava as datas ocupadas a quem
// tivesse o endereço e chegou a ser colado por engano no Booking. Dados fictícios.
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";
process.env.CALENDAR_TOKEN = "token-de-teste-123";
delete process.env.LEGACY_ICAL_FEED;

const test = require("node:test");
const assert = require("node:assert/strict");
const { app, _setSupabaseForTests, _flushFeedAccessForTests, _resetFeedAccessForTests } = require("../server");
const { createFakeSupabase } = require("./helpers/fake-supabase");
const { loadFrontend } = require("./helpers/frontend-harness");

let server, base;
test.before(async () => { server = app.listen(0); await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const quiet = (fn) => async () => { const o = console.log; console.log = () => {}; try { await fn(); } finally { console.log = o; } };
const RES = [{ id: "d1", room_id: "20", guest_name: "Hóspede Fictício", check_in: "2099-05-01", check_out: "2099-05-03", status: "confirmed", source: "direto" }];
function seed() {
  _resetFeedAccessForTests();
  const db = createFakeSupabase({ reservations: RES.map(r => ({ ...r })), settings: [] });
  _setSupabaseForTests(db);
  return db;
}
const withLegacy = async (value, fn) => {
  const prev = process.env.LEGACY_ICAL_FEED;
  if (value === undefined) delete process.env.LEGACY_ICAL_FEED; else process.env.LEGACY_ICAL_FEED = value;
  try { await fn(); } finally { if (prev === undefined) delete process.env.LEGACY_ICAL_FEED; else process.env.LEGACY_ICAL_FEED = prev; }
};

test("padrão: link antigo responde 410, sem nenhuma data, e diz onde está o link certo", quiet(async () => {
  seed();
  for (const room of ["20", "all"]) {
    const r = await fetch(base + `/calendar/${room}.ics`);
    assert.equal(r.status, 410);
    const body = await r.text();
    assert.doesNotMatch(body, /BEGIN:VCALENDAR|2099/);
    assert.match(body, /Para colar no Booking/);
  }
}));

test("tentativa no link antigo continua no inventário (legado, status 410), para ver se algo ainda usa", quiet(async () => {
  const db = seed();
  await (await fetch(base + "/calendar/22.ics", { headers: { "User-Agent": "Booking.com iCal" } })).text();
  await _flushFeedAccessForTests();
  const inv = db.tables.settings.find(r => r.key === "feed_access").value;
  assert.equal(inv["legado:22"].agents.Booking.lastStatus, 410);
}));

test("religar sem deploy: LEGACY_ICAL_FEED=on devolve o calendário como antes", quiet(async () => {
  seed();
  await withLegacy("on", async () => {
    const r = await fetch(base + "/calendar/20.ics");
    assert.equal(r.status, 200);
    assert.match(await r.text(), /DTSTART;VALUE=DATE:20990501/);
  });
  await withLegacy("sim", async () => assert.equal((await fetch(base + "/calendar/20.ics")).status, 410, "só \"on\" religa"));
}));

test("links novos (com chave) não mudam", quiet(async () => {
  seed();
  assert.equal((await fetch(base + "/calendar/token-de-teste-123/booking/20.ics")).status, 200);
  assert.equal((await fetch(base + "/calendar/token-de-teste-123/20.ics")).status, 200);
}));

test("tela Links iCal: não mostra mais o link antigo; mostra os links por plataforma", () => {
  const fe = loadFrontend({});
  fe.run(`calUrlsState = "ok";
    calUrls = { "20": "https://pms.exemplo/calendar/CHAVE/20.ics" };
    calChannels = { booking: { "20": "https://pms.exemplo/calendar/CHAVE/booking/20.ics" }, airbnb: { "21": "https://pms.exemplo/calendar/CHAVE/airbnb/21.ics" } };`);
  const html = fe.run(`renderCalendarios()`);
  assert.doesNotMatch(html, /\/calendar\/(\d+|all)\.ics/, "nenhum link antigo na tela");
  assert.doesNotMatch(html, /ICAL_TOKEN|são públicas/);
  assert.match(html, /Para colar no Booking/);
  assert.match(html, /\/calendar\/CHAVE\/booking\/20\.ics/);
  assert.match(html, /\/calendar\/CHAVE\/airbnb\/21\.ics/);
  assert.match(html, /Ignorar exportar/);
  assert.match(html, /id="cal-urls-section"/);
});

test("Sincronizar não repete os links de Links iCal: só um atalho para lá", () => {
  const fe = loadFrontend({});
  fe.run(`calUrlsState = "ok";
    calUrls = { "20": "https://pms.exemplo/calendar/CHAVE/20.ics" };
    calChannels = { booking: { "20": "https://pms.exemplo/calendar/CHAVE/booking/20.ics" }, airbnb: {} };`);
  const sync = fe.run(`renderSync()`);
  assert.doesNotMatch(sync, /Para colar no Booking|\/calendar\/CHAVE\//, "links de exportação ficam só em Links iCal");
  assert.doesNotMatch(sync, /id="cal-urls-section"/);
  assert.match(sync, /showView\('calendarios'\)/);
  assert.match(fe.run(`renderCalendarios()`), /\/calendar\/CHAVE\/booking\/20\.ics/);
});
