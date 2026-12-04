// Casa Fechada no dia da chegada: quarto com saída hoje e ainda não limpo aparece
// como "Limpeza" (com o botão "✓ Limpo") antes de virar ocupado. Dados fictícios.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFrontend } = require("./helpers/frontend-harness");

const SALAS = ["10", "11", "12", "20", "21", "22", "23", "24", "25"];
function cenario(cfIn, cfOut, saidasHoje = []) {
  const fe = loadFrontend({});
  const t = fe.run("todayStr()");
  const d = (n) => fe.run(`(() => { const x = new Date(${JSON.stringify(t)} + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + ${n}); return x.toISOString().slice(0, 10); })()`);
  const cf = SALAS.map((id) => ({ id: "cf" + id, roomId: id, guestName: "Grupo Fictício", checkIn: d(cfIn), checkOut: d(cfOut), groupId: "cf:teste1" }));
  const saidas = saidasHoje.map((id, i) => ({ id: "s" + i, roomId: id, guestName: "Saindo Teste", checkIn: d(-2), checkOut: d(0) }));
  const list = [...cf, ...saidas].map((r) => ({ adults: 2, children: 0, source: "direto", status: "confirmed", notes: "", ...r }));
  fe.run(`reservations = ${JSON.stringify(list)}.map(normalizeRes); cleanedRooms = new Set(); checkedInRooms = new Set();`);
  return fe;
}
const kpis = (html) => Object.fromEntries([...html.matchAll(/class="val">(\d+)<\/div><div class="lbl">.*?<\/span>([^<]+)<\/div>/g)].map(m => [m[2], Number(m[1])]));
const card = (html, room) => {
  const i = html.indexOf(`<span class="room-num">${room}</span>`);
  const fim = html.indexOf('<div class="room-card', i);
  return html.slice(html.lastIndexOf('<div class="room-card', i), fim < 0 ? undefined : fim);
};

test("chegada da CF hoje: quartos com saída hoje aparecem em Limpeza, os demais ocupados", () => {
  const fe = cenario(0, 2, ["21", "11"]);
  const html = fe.run("renderMap()");
  assert.match(card(html, "21"), /st-cleaning/);
  assert.match(card(html, "21"), /✓ Limpo/);
  assert.match(card(html, "11"), /st-cleaning/);
  assert.match(card(html, "22"), /st-occupied/);
  assert.doesNotMatch(card(html, "22"), /✓ Limpo/);
  const k = kpis(html);
  assert.equal(k["Em Limpeza"], 2);
  assert.equal(k["Ocupados"], 7);
  assert.equal(k["Disponíveis"], 0);
});

test("depois de marcar 'Limpo', o quarto passa a ocupado e o contador acompanha", () => {
  const fe = cenario(0, 2, ["21"]);
  fe.run(`cleanedRooms.add("21")`);
  const html = fe.run("renderMap()");
  assert.match(card(html, "21"), /st-occupied/);
  assert.equal(kpis(html)["Em Limpeza"], 0);
  assert.equal(kpis(html)["Ocupados"], 9);
});

test("CF no meio da estadia (chegou antes): nada muda, todos ocupados e sem Limpeza", () => {
  const fe = cenario(-1, 2, ["21"]);
  const html = fe.run("renderMap()");
  const k = kpis(html);
  assert.equal(k["Ocupados"], 9);
  assert.equal(k["Em Limpeza"], 0);
  assert.match(card(html, "21"), /st-occupied/);
});
