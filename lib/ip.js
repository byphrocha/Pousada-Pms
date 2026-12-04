// IP do cliente atrás do Cloudflare + proxy do Render. O Render NÃO limpa o
// X-Forwarded-For que o cliente manda: só acrescenta no fim. Por isso o PRIMEIRO
// valor é forjável. Ordem: cabeçalho do Cloudflare (que o cliente não controla),
// depois o ÚLTIMO valor do X-Forwarded-For, depois o endereço da conexão.
"use strict";
const net = require("net");

const valido = (v) => { const s = String(v == null ? "" : v).trim(); return net.isIP(s) ? s : null; };

function clientIp(headers = {}, remoteAddress = "") {
  const cf = valido(headers["cf-connecting-ip"]) || valido(headers["true-client-ip"]);
  if (cf) return cf;
  const xff = String(headers["x-forwarded-for"] || "").split(",").map(valido).filter(Boolean);
  if (xff.length) return xff[xff.length - 1];
  return valido(remoteAddress) || "unknown";
}

// Só presença e contagem, nunca os endereços (para conferir o que o Render envia).
function ipDiagnostico(headers = {}) {
  const n = String(headers["x-forwarded-for"] || "").split(",").filter((x) => x.trim()).length;
  return `cf-connecting-ip=${headers["cf-connecting-ip"] ? "sim" : "não"} true-client-ip=${headers["true-client-ip"] ? "sim" : "não"} xff-valores=${n}`;
}

module.exports = { clientIp, ipDiagnostico };
