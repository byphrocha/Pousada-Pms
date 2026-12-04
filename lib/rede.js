// Proteção contra SSRF no leitor de calendários externos: decide se um IP é
// interno e valida o IP REALMENTE usado na conexão (anti DNS rebinding).
"use strict";
const dns = require("dns");
const net = require("net");

function v4Privado(ip) {
  const [a, b, c] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||           // CGNAT
    (a === 169 && b === 254) ||                     // link-local / metadados de nuvem
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||            // protocolo IETF
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||        // benchmark
    a >= 224;                                       // multicast e reservado
}

// Converte "::ffff:7f00:1" ou "::ffff:127.0.0.1" no IPv4 embutido; null se não for.
function v4Embutido(h) {
  const m = /^(?:0{0,4}:){2,5}(?:ffff:)(.+)$/.exec(h) || /^::ffff:(.+)$/.exec(h);
  if (!m) return null;
  if (net.isIPv4(m[1])) return m[1];
  const p = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(m[1]);
  if (!p) return null;
  const hi = parseInt(p[1], 16), lo = parseInt(p[2], 16);
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

function isPrivateIp(ip) {
  let h = String(ip || "").toLowerCase().trim().replace(/^\[|\]$/g, "").split("%")[0];
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (net.isIPv4(h)) return v4Privado(h);
  if (net.isIPv6(h)) {
    if (h === "::" || h === "::1") return true;
    const emb = v4Embutido(h);
    if (emb) return v4Privado(emb);
    if (/^f[cd]/.test(h)) return true;                 // ULA fc00::/7
    if (/^fe[89ab]/.test(h)) return true;              // link-local fe80::/10
    if (/^ff/.test(h)) return true;                    // multicast
    return false;
  }
  return false; // nome de domínio: quem decide é a resolução DNS
}

/**
 * Função `lookup` para https.get: resolve e recusa se QUALQUER endereço for interno.
 * Como a conexão usa exatamente o endereço devolvido aqui, uma segunda resolução
 * (DNS rebinding) não consegue trocar o destino depois da checagem.
 */
function createSafeLookup(resolver = dns.lookup) {
  return function safeLookup(hostname, options, cb) {
    if (typeof options === "function") { cb = options; options = {}; }
    resolver(hostname, { ...options, all: true, verbatim: true }, (err, addrs) => {
      if (err) return cb(err);
      if (!addrs || !addrs.length) return cb(new Error("Hostname sem resolução DNS"));
      if (addrs.some((a) => isPrivateIp(a.address))) {
        const e = new Error("Destino resolve para IP privado/interno");
        e.code = "EPRIVATE";
        return cb(e);
      }
      if (options && options.all) return cb(null, addrs);
      cb(null, addrs[0].address, addrs[0].family);
    });
  };
}

module.exports = { isPrivateIp, createSafeLookup };
