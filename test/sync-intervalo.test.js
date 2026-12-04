// Intervalo do auto-sync (04/12/2026): 5 min por padrão, configurável por
// SYNC_INTERVAL_MIN e preso entre 2 e 60 min. Função pura; nenhum dado real.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { syncIntervalMin, SYNC_INTERVAL_DEFAULT_MIN } = require("../lib/sync-status");

test("padrão de 5 minutos quando a variável não está definida ou não é número inteiro", () => {
  assert.equal(SYNC_INTERVAL_DEFAULT_MIN, 5);
  for (const raw of [undefined, "", null, "abc", "5min", "7.5", NaN, {}])
    assert.equal(syncIntervalMin(raw), 5, `raw=${String(raw)}`);
});

test("valor válido é usado como está", () => {
  assert.equal(syncIntervalMin("3"), 3);
  assert.equal(syncIntervalMin("15"), 15);
  assert.equal(syncIntervalMin(60), 60);
});

test("valor fora da faixa é preso entre 2 e 60 minutos", () => {
  assert.equal(syncIntervalMin("0"), 2);
  assert.equal(syncIntervalMin("1"), 2);
  assert.equal(syncIntervalMin("-10"), 2);
  assert.equal(syncIntervalMin("600"), 60);
});
