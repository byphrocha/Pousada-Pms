// Airbnb repete o mesmo UID de evento no calendário da Casa Fechada e no do
// quarto individual. Na PMS os dois apontam para a mesma linha (airbnb-21-UID):
// o calendário da CF cancelava (o evento sumiu dali) e o do quarto 21 reativava,
// trocando as datas só dessa linha. Em produção, 28–30/11/2026: ~200 cancelamentos
// e reativações por dia. Dados fictícios; Supabase simulado com a constraint.
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";

const test = require("node:test");
const assert = require("node:assert/strict");
const { runSync, _setSupabaseForTests, _resetIcalStateForTests } = require("../server");
const { createFakeSupabase } = require("./helpers/fake-supabase");

const URL_CF = "https://www.airbnb.com.br/calendar/ical/ficticio-cf.ics";
const URL_21 = "https://www.airbnb.com.br/calendar/ical/ficticio-21.ics";
const ics = (...evs) => ["BEGIN:VCALENDAR", ...evs.flatMap(([uid, ci, co]) => ["BEGIN:VEVENT", `UID:${uid}`,
  `DTSTART;VALUE=DATE:${ci.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${co.replace(/-/g, "")}`,
  "SUMMARY:Airbnb (Not available)", "END:VEVENT"]), "END:VCALENDAR"].join("\n");
const quiet = (fn) => async () => { const o = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = () => {};
  const p = process.env.ICAL_RECONCILE; process.env.ICAL_RECONCILE = "apply";
  try { _resetIcalStateForTests(); await fn(); }
  finally { [console.log, console.warn, console.error] = o; if (p === undefined) delete process.env.ICAL_RECONCILE; else process.env.ICAL_RECONCILE = p; } };

function cenario() {
  const db = createFakeSupabase({ reservations: [], audit_log: [],
    settings: [{ key: "ical_urls", value: { airbnb: { CF: URL_CF, "21": URL_21 }, booking: {} } }] }, { noOverlap: true });
  _setSupabaseForTests(db);
  const feeds = { [URL_CF]: "", [URL_21]: "" };
  const sync = () => runSync({ fetcher: async (url) => feeds[url] });
  return { db, feeds, sync };
}
const OUTRO_CF = ["OUTRO-CF", "2099-06-01", "2099-06-02"];   // calendário vazio não cancela nada
const OUTRO_21 = ["OUTRO-21", "2099-07-01", "2099-07-02"];

test("mesmo UID na CF e no quarto 21: o quarto 21 não reativa a linha da Casa Fechada", quiet(async () => {
  const { db, feeds, sync } = cenario();
  feeds[URL_CF] = ics(["U1", "2099-11-27", "2099-11-28"], OUTRO_CF);
  feeds[URL_21] = ics(OUTRO_21);
  await sync();
  const cf = db.tables.reservations.filter(r => r.external_uid && r.external_uid.endsWith("-U1"));
  assert.equal(cf.length, 9, "Casa Fechada importada nos 9 quartos");

  // O evento sai da CF e aparece (mesmo UID, outras datas) no calendário do quarto 21.
  feeds[URL_CF] = ics(OUTRO_CF);
  feeds[URL_21] = ics(["U1", "2099-11-27", "2099-11-30"], OUTRO_21);
  for (let i = 0; i < 6; i++) await sync();

  const q21 = cf.find(r => r.room_id === "21");
  const acoes = db.tables.audit_log.filter(a => a.entity_id === q21.id).map(a => a.action);
  assert.deepEqual(acoes, ["ical.cancelar"], "cancelada uma vez pela CF, sem vai e volta");
  assert.ok(cf.every(r => r.status === "cancelled"), "a Casa Fechada inteira fica cancelada (tudo ou nada)");
  assert.ok(cf.every(r => r.check_out === "2099-11-28"), "datas da CF não são trocadas por outro calendário");
}));

test("o próprio calendário da CF continua reativando a CF que reaparece", quiet(async () => {
  const { db, feeds, sync } = cenario();
  feeds[URL_21] = ics(OUTRO_21);
  feeds[URL_CF] = ics(["U2", "2099-12-10", "2099-12-12"], OUTRO_CF);
  await sync();
  feeds[URL_CF] = ics(OUTRO_CF);
  await sync(); await sync();
  const cf = db.tables.reservations.filter(r => r.external_uid && r.external_uid.endsWith("-U2"));
  assert.ok(cf.every(r => r.status === "cancelled"));
  feeds[URL_CF] = ics(["U2", "2099-12-10", "2099-12-12"], OUTRO_CF);
  await sync();
  assert.ok(cf.every(r => r.status === "confirmed"), "reativada pelo calendário dono da linha");
}));
