// /favicon.ico devolve o ícone, não a página da PMS (antes caía no fallback da SPA).
"use strict";
process.env.JWT_SECRET = "segredo-so-de-teste";
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_KEY = "chave-falsa";
const test = require("node:test");
const assert = require("node:assert/strict");
const { app } = require("../server");

let server, base;
test.before(async () => { server = app.listen(0); await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

test("GET /favicon.ico e /icons/favicon.svg são imagens", async () => {
  const ico = await fetch(base + "/favicon.ico");
  assert.equal(ico.status, 200);
  assert.match(ico.headers.get("content-type"), /image\//);
  assert.doesNotMatch(Buffer.from(await ico.arrayBuffer()).toString("latin1", 0, 200), /<!DOCTYPE html>/i);
  const svg = await fetch(base + "/icons/favicon.svg");
  assert.equal(svg.status, 200);
  assert.match(svg.headers.get("content-type"), /image\/svg\+xml/);
  await svg.text();
});
