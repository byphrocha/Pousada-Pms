// IP do cliente: o Render não limpa o X-Forwarded-For, então o primeiro valor
// é forjável. Dados fictícios (faixas de documentação 192.0.2/198.51.100/203.0.113).
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";

const test = require("node:test");
const assert = require("node:assert/strict");
const { clientIp, ipDiagnostico } = require("../lib/ip");

test("cabeçalho do Cloudflare vence o X-Forwarded-For", () => {
  assert.equal(clientIp({ "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "1.1.1.1, 203.0.113.9" }, "10.0.0.1"), "198.51.100.7");
  assert.equal(clientIp({ "true-client-ip": "2001:db8::1" }, "10.0.0.1"), "2001:db8::1");
});

test("sem Cloudflare: vale o ÚLTIMO valor do X-Forwarded-For, não o primeiro (forjável)", () => {
  assert.equal(clientIp({ "x-forwarded-for": "9.9.9.9, 203.0.113.9" }, "10.0.0.1"), "203.0.113.9");
  assert.equal(clientIp({ "x-forwarded-for": "203.0.113.9" }, "10.0.0.1"), "203.0.113.9");
});

test("lixo no cabeçalho é ignorado; no fim cai no endereço da conexão", () => {
  assert.equal(clientIp({ "cf-connecting-ip": "não-é-ip", "x-forwarded-for": "abc, def" }, "127.0.0.1"), "127.0.0.1");
  assert.equal(clientIp({}, ""), "unknown");
});

test("diagnóstico só diz presença e contagem, sem endereços", () => {
  const d = ipDiagnostico({ "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "1.1.1.1, 203.0.113.9" });
  assert.equal(d, "cf-connecting-ip=sim true-client-ip=não xff-valores=2");
  assert.doesNotMatch(d, /198\.51|1\.1\.1\.1|203\.0/);
});

test("login: trocar o 1º valor do X-Forwarded-For não escapa do limite por IP", async () => {
  const { app, _setSupabaseForTests } = require("../server");
  const { createFakeSupabase } = require("./helpers/fake-supabase");
  _setSupabaseForTests(createFakeSupabase({}));
  const server = app.listen(0); await new Promise(r => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const o = console.log; console.log = () => {};
  try {
    let ultimo;
    for (let i = 0; i < 11; i++) {
      ultimo = await fetch(base + "/login", { method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": `192.0.2.${i + 1}, 203.0.113.50` },
        body: JSON.stringify({ username: "ninguem", password: "senha-errada-123" }) });
    }
    assert.equal(ultimo.status, 429, "11ª tentativa do mesmo IP real (último valor) é barrada");
  } finally { console.log = o; server.close(); }
});
