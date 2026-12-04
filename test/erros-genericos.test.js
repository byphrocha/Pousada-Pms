// Erro de banco não vai para a tela: nome de tabela, coluna e constraint ficam
// só no log (e só o código). Dados fictícios.
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { app, _setSupabaseForTests } = require("../server");
const { createFakeSupabase } = require("./helpers/fake-supabase");
const { ADMIN } = require("./helpers/auth");

let server, base;
test.before(async () => { server = app.listen(0); await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

const SEGREDO = 'relation "tabela_interna" violates constraint "restricao_secreta_key"';

test("falha de leitura: 500 genérico, sem o texto do banco, e o log só leva o código", async () => {
  _setSupabaseForTests(createFakeSupabase({}, { failSelect: { code: "XX999", message: SEGREDO } }));
  const logs = [];
  const orig = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    for (const rota of ["/guests", "/transactions", "/reports/monthly?month=2099-01"]) {
      const r = await fetch(base + rota, { headers: { Authorization: ADMIN() } });
      const corpo = await r.text();
      assert.equal(r.status, 500, rota);
      assert.doesNotMatch(corpo, /tabela_interna|restricao_secreta/, rota);
      assert.ok(JSON.parse(corpo).error.length < 60, rota); // mensagem curta e fixa, nunca texto do banco
    }
  } finally { console.error = orig; }
  const todo = logs.join("\n");
  assert.match(todo, /XX999/);
  assert.doesNotMatch(todo, /tabela_interna|restricao_secreta/);
});

test("server.js não devolve mais error.message do banco em nenhuma rota", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.doesNotMatch(src, /json\(\{ error: (error|readErr|err|e)\.message \}\)/);
  assert.doesNotMatch(src, /send\("Erro: " \+ e\.message\)/);
});
