// Cabeçalhos de segurança (CSP, HSTS, Permissions-Policy) e texto do usuário
// escapado na tela. Conferido também no Chrome com servidor local e dados
// fictícios: 10 telas e janelas sem bloqueio; fetch/imagem para fora bloqueados.
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";
process.env.CALENDAR_TOKEN = "token-de-teste-123";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { app, _setSupabaseForTests } = require("../server");
const { createFakeSupabase } = require("./helpers/fake-supabase");
const { loadFrontend } = require("./helpers/frontend-harness");

let server, base;
test.before(async () => { server = app.listen(0); await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const quiet = (fn) => async () => { const o = console.log; console.log = () => {}; try { await fn(); } finally { console.log = o; } };

function directives(csp) {
  return Object.fromEntries(csp.split(";").map(s => s.trim().split(/\s+/)).filter(p => p[0]).map(([k, ...v]) => [k, v]));
}

test("página, API e calendário saem com CSP, HSTS e Permissions-Policy", quiet(async () => {
  _setSupabaseForTests(createFakeSupabase({ reservations: [], settings: [] }));
  for (const p of ["/", "/sync/status", "/calendar/token-de-teste-123/booking/20.ics"]) {
    const r = await fetch(base + p); await r.arrayBuffer();
    assert.ok(r.headers.get("content-security-policy"), `CSP em ${p}`);
    assert.match(r.headers.get("strict-transport-security") || "", /max-age=31536000/);
    assert.match(r.headers.get("permissions-policy") || "", /camera=\(\)/);
    assert.equal(r.headers.get("x-frame-options"), "DENY");
  }
}));

test("CSP: só a própria PMS recebe dados; nada de curinga, plugin, <base> ou moldura", quiet(async () => {
  const r = await fetch(base + "/"); await r.text();
  const d = directives(r.headers.get("content-security-policy"));
  assert.deepEqual(d["connect-src"], ["'self'"]);
  assert.deepEqual(d["default-src"], ["'self'"]);
  assert.deepEqual(d["object-src"], ["'none'"]);
  assert.deepEqual(d["base-uri"], ["'none'"]);
  assert.deepEqual(d["frame-ancestors"], ["'none'"]);
  assert.deepEqual(d["form-action"], ["'self'"]);
  assert.ok(!Object.values(d).flat().some(v => v === "*" || v === "https:" || v === "'unsafe-eval'"), "sem curinga nem eval");
}));

test("tudo o que o index.html carrega de fora está liberado na CSP (senão a tela quebra)", quiet(async () => {
  const r = await fetch(base + "/"); await r.text();
  const d = directives(r.headers.get("content-security-policy"));
  const html = fs.readFileSync(path.join(__dirname, "..", "build", "index.html"), "utf8");
  const ext = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map(m => new URL(m[1]).origin);
  for (const origin of ext) assert.ok((d["style-src"] || []).includes(origin) || (d["script-src"] || []).includes(origin), `${origin} liberado`);
  assert.ok((d["font-src"] || []).includes("https://fonts.gstatic.com"), "arquivos das fontes do Google");
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/, "nenhum script embutido na página");
}));

test("menu da conta: nome do usuário passa por esc() antes de ir para a tela", () => {
  // O DOM do harness não guarda innerHTML; confere a função montada e o esc().
  const fe = loadFrontend({});
  const src = fe.run(`showUserMenu.toString()`);
  assert.match(src, /\$\{esc\(authUsername\)\}/);
  assert.doesNotMatch(src, /\$\{authUsername\}/);
  assert.equal(fe.run(`esc('<img src=x onerror=alert(1)>')`), "&lt;img src=x onerror=alert(1)&gt;");
  const all = require("./helpers/frontend-source").scripts().join("\n");
  assert.doesNotMatch(all, /\$\{authUsername\}/, "nenhum outro lugar mostra o nome sem esc()");
});
