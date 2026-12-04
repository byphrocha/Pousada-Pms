// /push/inbox é público (a credencial é o endereço secreto do aparelho). Quem
// fica tentando endereços que não existem é freado por IP. Dados fictícios.
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";

const test = require("node:test");
const assert = require("node:assert/strict");
const { app, _setSupabaseForTests, _resetInboxMissesForTests } = require("../server");
const { createFakeSupabase } = require("./helpers/fake-supabase");

let server, base;
test.before(async () => { server = app.listen(0); await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const pedir = (ip, endpoint) => fetch(base + "/push/inbox", { method: "POST",
  headers: { "Content-Type": "application/json", "X-Forwarded-For": ip }, body: JSON.stringify({ endpoint }) });
const EP = (n) => `https://web.push.apple.com/QFicticio-${n}`;

test("20 endereços desconhecidos por IP passam como 404; o 21º já recebe 429, sem tocar no banco", async () => {
  _resetInboxMissesForTests();
  _setSupabaseForTests(createFakeSupabase({ settings: [] }));
  for (let i = 0; i < 20; i++) assert.equal((await pedir("203.0.113.7", EP(i))).status, 404, `tentativa ${i + 1}`);
  const r = await pedir("203.0.113.7", EP(99));
  assert.equal(r.status, 429);
  assert.deepEqual((await r.json()).messages, []);
});

test("o limite é por IP: outro IP continua respondendo normalmente", async () => {
  _resetInboxMissesForTests();
  _setSupabaseForTests(createFakeSupabase({ settings: [] }));
  for (let i = 0; i < 21; i++) await pedir("203.0.113.8", EP(i));
  assert.equal((await pedir("203.0.113.8", EP(1))).status, 429);
  assert.equal((await pedir("203.0.113.9", EP(1))).status, 404);
});

test("endereço que não é de serviço de push conta como erro e também é freado", async () => {
  _resetInboxMissesForTests();
  _setSupabaseForTests(createFakeSupabase({ settings: [] }));
  for (let i = 0; i < 20; i++) assert.equal((await pedir("203.0.113.10", "https://exemplo.invalid/x" + i)).status, 404);
  assert.equal((await pedir("203.0.113.10", "https://exemplo.invalid/x")).status, 429);
});
