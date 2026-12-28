// Compara a coleta (coleta/) com a agenda publicada (data/eventos.json) e escreve
// coleta/candidatos.md: a lista de eventos novos para conferir. Nada é publicado no site.
// Ordem da lista: primeiro a programação pública e gratuita (governo, prefeitura, feiras, largos),
// depois o que tem indício de entrada gratuita nas demais fontes, e só então as bilheterias.
// A issue tem limite de tamanho; a lista inteira fica em coleta/candidatos-completo.md (branch "coleta").
import { readFile, readdir, writeFile } from "node:fs/promises";

const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date());
const agenda = JSON.parse(await readFile("data/eventos.json", "utf8")).eventos;
const norm = (u) => String(u || "").split(/[?#]/)[0].replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?/, "").toLowerCase();
const jaTem = new Set(agenda.flatMap((e) => [norm(e.url), norm(e.fonte_url)]));
const chave = (s) => String(s).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const titulos = new Set(agenda.map((e) => chave(e.titulo)));
const GRATIS = /gratuit|gr[áa]tis|entrada franca|aberto ao p[úu]blico|acesso livre|entrada livre|sem custo/i;
const PUBLICO = /^(pms-|secult|sdr-|car-|secom|funceb|ipac|tca|cms-)/;
const selo = (t) => (GRATIS.test(t || "") ? "🆓 " : "");
const titulo = (c) => (c.texto || "").split("\n").map((x) => x.trim()).find((x) => x.length > 8) || "";

const IMPRENSA = /^imp-/;
const publico = [], imprensa = [], gratisOutros = [], outros = [];
const pags = await readdir("coleta/paginas").catch(() => []);
for (const f of pags.sort()) {
  const p = JSON.parse(await readFile(`coleta/paginas/${f}`, "utf8"));
  const novos = (p.filhos || []).filter((c) => !jaTem.has(norm(c.url)));
  if (!novos.length) continue;
  const linhas = novos.slice(0, 40).map((c) => `- [ ] ${selo(c.texto)}${titulo(c).slice(0, 90)} · ${c.url}`);
  if (PUBLICO.test(p.id)) publico.push(`\n### ${p.id} (${novos.length})\n`, ...linhas);
  else if (IMPRENSA.test(p.id)) imprensa.push(`\n### ${p.id} (${novos.length})\n`, ...linhas);
  else {
    const g = novos.filter((c) => GRATIS.test(c.texto || ""));
    if (g.length) gratisOutros.push(...g.map((c) => `- [ ] 🆓 ${titulo(c).slice(0, 90)} · ${p.id} · ${c.url}`));
    outros.push(`\n### ${p.id} (${novos.length})\n`, ...linhas);
  }
}

// Sympla: dados estruturados, filtra Salvador, presencial, futuro, não cancelado
let sympla = [], symplaGratis = [], bileto = [];
try {
  const s = JSON.parse(await readFile("coleta/sympla.json", "utf8"));
  const ok = s.eventos.filter((e) => !e.erro && !e.cancelado && !e.online && /salvador/i.test(e.cidade || "")
    && (e.fim || e.inicio || "").slice(0, 10) >= hoje && !jaTem.has(norm(e.url)) && !titulos.has(chave(e.nome)));
  ok.sort((a, b) => a.inicio.localeCompare(b.inicio));
  const linha = (e) => `- [ ] ${selo(e.descricao)}${e.inicio.slice(0, 16).replace("T", " ")} · **${e.nome}** · ${e.local || "?"}${e.bairro ? ", " + e.bairro : ""} · ${e.url}`;
  symplaGratis = ok.filter((e) => GRATIS.test(e.descricao || "")).map(linha);
  sympla = ok.filter((e) => !GRATIS.test(e.descricao || "")).map(linha);
  bileto = s.bileto.filter((b) => !jaTem.has(norm(b.url))).map((b) => `- [ ] ${b.txt || "(sem título)"} · ${b.url}`);
} catch (e) { sympla = [`Sympla: sem dados (${e.message})`]; }

let fora = [];
try { fora = JSON.parse(await readFile("coleta/resumo.json", "utf8")).resumo.filter((r) => !r.ok).map((r) => r.id); } catch {}

const topo = `Coleta automática de ${hoje}. Estes são **candidatos**: só entram no site depois de conferidos na página oficial do evento (data, local, preço e link). 🆓 = a página fala em entrada gratuita.\n\n`
  + (fora.length ? `Fontes que não responderam ao robô: ${fora.join(", ")}.\n\n` : "");
const secoes = [
  `## 1. Programação pública e gratuita (governo, prefeitura, feiras, largos)\n`, ...(publico.length ? publico : ["Nada novo."]),
  `\n## 1b. Agendas da imprensa e guias (matérias de "o que fazer" com vários eventos)\n`, ...(imprensa.length ? imprensa : ["Nada novo."]),
  `\n## 2. Indício de entrada gratuita em outras fontes (${gratisOutros.length + symplaGratis.length})\n`, ...symplaGratis, ...gratisOutros,
  `\n## 3. Sympla (${sympla.length})\n`, ...sympla,
  ...(bileto.length ? [`\n## 4. Sympla Bileto (${bileto.length} links sem dados estruturados)\n`, ...bileto] : []),
  `\n## 5. Demais fontes\n`, ...outros,
];
const completo = topo + secoes.join("\n");
await writeFile("coleta/candidatos-completo.md", completo);
const LIM = 62000;
const corpo = completo.length <= LIM ? completo
  : completo.slice(0, LIM).replace(/\n[^\n]*$/, "") + `\n\n… lista cortada pelo limite da issue. A lista inteira está em coleta/candidatos-completo.md, na branch "coleta".`;
await writeFile("coleta/candidatos.md", corpo);
console.log(corpo.slice(0, 400));
