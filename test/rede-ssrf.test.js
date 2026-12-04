// Leitor de calendários: IPs internos e DNS rebinding. Só dados fictícios,
// sem rede (o resolvedor é simulado).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { isPrivateIp, createSafeLookup } = require("../lib/rede");

test("IPv4 internos e reservados são recusados", () => {
  for (const ip of ["0.0.0.0", "0.1.2.3", "10.0.0.5", "100.64.0.1", "100.127.255.255", "127.0.0.1", "169.254.169.254",
    "172.16.0.1", "172.31.255.255", "192.0.0.8", "192.168.1.1", "198.18.0.1", "198.19.255.255", "224.0.0.1", "255.255.255.255"])
    assert.equal(isPrivateIp(ip), true, ip);
});

test("IPv4 públicos passam (inclusive vizinhos das faixas)", () => {
  for (const ip of ["8.8.8.8", "100.63.255.255", "100.128.0.1", "172.15.0.1", "172.32.0.1", "198.17.0.1", "198.20.0.1", "223.255.255.255"])
    assert.equal(isPrivateIp(ip), false, ip);
});

test("IPv6 internos, entre colchetes e embutindo IPv4", () => {
  for (const ip of ["::", "::1", "[::1]", "fc00::1", "fd12:3456::1", "fe80::1", "febf::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a00:1", "::ffff:c0a8:101", "::ffff:a9fe:a9fe", "localhost", "app.localhost"])
    assert.equal(isPrivateIp(ip), true, ip);
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
  assert.equal(isPrivateIp("::ffff:808:808"), false);
});

const resolverCom = (addrs, err = null) => (host, opts, cb) => setImmediate(() => cb(err, addrs));
const chamar = (lookup, host, opts) => new Promise((res) => lookup(host, opts, (...a) => res(a)));

test("lookup seguro: público passa, nos dois formatos de resposta", async () => {
  const lk = createSafeLookup(resolverCom([{ address: "8.8.8.8", family: 4 }]));
  assert.deepEqual(await chamar(lk, "calendario.exemplo", {}), [null, "8.8.8.8", 4]);
  assert.deepEqual(await chamar(lk, "calendario.exemplo", { all: true }), [null, [{ address: "8.8.8.8", family: 4 }]]);
});

test("lookup seguro: um único endereço interno entre vários derruba a conexão", async () => {
  const lk = createSafeLookup(resolverCom([{ address: "8.8.8.8", family: 4 }, { address: "10.0.0.9", family: 4 }]));
  const [err] = await chamar(lk, "calendario.exemplo", {});
  assert.equal(err.code, "EPRIVATE");
});

test("rebinding: cada conexão é validada de novo, o 2º DNS interno é recusado", async () => {
  let n = 0;
  const lk = createSafeLookup((h, o, cb) => setImmediate(() => cb(null, [{ address: n++ === 0 ? "8.8.8.8" : "127.0.0.1", family: 4 }])));
  assert.equal((await chamar(lk, "x.exemplo", {}))[0], null);
  assert.equal((await chamar(lk, "x.exemplo", {}))[0].code, "EPRIVATE");
});

test("lookup seguro: erro de DNS e resposta vazia são repassados como erro", async () => {
  assert.ok((await chamar(createSafeLookup(resolverCom(null, new Error("ENOTFOUND"))), "x", {}))[0]);
  assert.ok((await chamar(createSafeLookup(resolverCom([])), "x", {}))[0]);
});
