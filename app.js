// ================= Utilidades =================
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const corta = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n) + "…" : s; };
const linhas = s => String(s || "").split("\n").map(x => x.trim()).filter(Boolean);
const clamp = (v, a, b) => Math.max(Number(a), Math.min(Number(b), v));

function setPath(obj, caminho, valor) {
  const k = caminho.split(".");
  let x = obj;
  for (let i = 0; i < k.length - 1; i++) {
    if (x[k[i]] == null) x[k[i]] = {};
    x = x[k[i]];
  }
  x[k[k.length - 1]] = valor;
}

const MAX_VALOR = 20; // atributos e habilidades vão de 1 a 20 (máximo absoluto)
const valAtr = (p, a) => p.atributos?.[a.id] ?? 8; // (escala 1 a 20; 8 = pessoa comum)
const valHab = (p, h) => p.habilidades?.[h.id] ?? 0;
const valRas = (p, r) => p.rastreadores?.[r.id] ?? r.inicial;
const nomesGrupo = m => m.personagens.map(p => p.nome || "Sem nome").join(", ");
const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// O nome aparece no texto? (texto já normalizado; aceita só o primeiro nome, com 3+ letras)
function citado(fNorm, nome) {
  const n = norm(nome);
  const tem = s => s.length >= 3 && new RegExp("(^|[^a-z0-9])" + escRe(s) + "($|[^a-z0-9])").test(fNorm);
  return !!n && (tem(n) || tem(n.split(" ")[0]));
}

// NPCs antigos não tinham ficha: cria os campos que faltam
function garantirFicha(n) {
  n.atributos = n.atributos || {};
  n.habilidades = n.habilidades || {};
  n.rastreadores = n.rastreadores || {};
  return n;
}

// Lê um texto tipo "Força 3, Luta 2, Vida 8" e aplica na ficha
function aplicarStats(m, obj, texto) {
  garantirFicha(obj);
  const t = norm(texto).replace(/\*/g, "");
  const pega = nome => {
    const mm = t.match(new RegExp("(?:^|[^a-z0-9])" + escRe(norm(nome)) + "\\s*[:=]?\\s*\\(?\\+?(-?\\d+)"));
    return mm ? parseInt(mm[1], 10) : null;
  };
  // (se a IA ainda escrever no jeito antigo, de 1 a 100, converte para a escala de 1 a 20)
  const escala = v => (v > MAX_VALOR ? Math.round(v / 5) : v);
  m.atributos.forEach(a => { const v = pega(a.nome); if (v != null) obj.atributos[a.id] = clamp(escala(v), 1, MAX_VALOR); });
  m.habilidades.forEach(h => { const v = pega(h.nome); if (v != null) obj.habilidades[h.id] = clamp(escala(v), 0, MAX_VALOR); });
  const vida = atrCon(m) ? rasVida(m) : null;
  m.rastreadores.forEach(r => {
    if (vida && r.id === vida.id) return; // a Vida vem da Constituição
    const v = pega(r.nome);
    if (v != null) obj.rastreadores[r.id] = clamp(v, r.min, r.max);
  });
  if (vida) encherVida(m, obj);
}

// Formato que a IA usa para escrever a ficha de um NPC
const formatoStats = m => `ATRIBUTOS: ${m.atributos.map(a => a.nome + " N").join(", ")} (N de 1 a 20; 8 = pessoa comum, 12 = bom, 15 ou mais = excepcional, 20 = o máximo possível)
HABILIDADES: só as que ele treinou, ex.: ${m.habilidades.slice(0, 2).map(h => h.nome + " N").join(", ")} (N de 1 a 20, mesma escala dos atributos; 8 = treinado, 12 = experiente, 15+ = mestre). Opções: ${m.habilidades.map(h => h.nome).join(", ")}
${(() => {
  const vida = atrCon(m) ? rasVida(m) : null;
  const rs = m.rastreadores.filter(r => !vida || r.id !== vida.id);
  return rs.length ? `RASTREADORES: ${rs.map(r => `${r.nome} N`).join(", ")} (${rs.map(r => `${r.nome} de ${r.min} a ${r.max}`).join("; ")})` : "";
})()}${atrCon(m) ? `\n(A ${rasVida(m) ? rasVida(m).nome : "Vida"} é calculada pela ${atrCon(m).nome}: não escreva.)` : ""}`;

// Ficha resumida em texto (para a IA)
const statsTexto = (m, n) => `${m.atributos.map(a => `${a.nome} ${valAtr(n, a)}`).join(", ")}; habilidades: ${
  m.habilidades.filter(h => valHab(n, h) > 0).map(h => `${h.nome} ${valHab(n, h)}`).join(", ") || "nenhuma"}; ${
  m.rastreadores.map(r => `${r.nome} ${valRas(n, r)}/${maxRas(m, n, r)}`).join(", ")}`;

// Campos dos rastreadores numa ficha (antes da aventura). A Vida não é editável: vem da Constituição.
function camposRas(m, ficha, b) {
  const vida = atrCon(m) ? rasVida(m) : null;
  return `<div class="nums">${m.rastreadores.map(r => vida && r.id === vida.id
    ? `<label class="num">${esc(r.nome)}<input type="number" value="${vidaMax(m, ficha)}" disabled data-vida="${ficha.id}"></label>`
    : num(r.nome, `${b}.rastreadores.${r.id}`, valRas(ficha, r), r.min, r.max)).join("")}</div>
    ${vida ? `<p class="sub">❤️ ${esc(vida.nome)} máxima = ${cfgCriacao(m).vidaBase} + ${esc(atrCon(m).nome)}${cfgCriacao(m).conPorVida > 1 ? " ÷ " + cfgCriacao(m).conPorVida : ""}.</p>` : ""}`;
}

// Lê respostas da IA no formato "CHAVE: valor"
function lerCampos(texto, chaves) {
  const r = {};
  const ks = chaves.map(norm);
  let atual = null;
  for (const l of texto.split("\n")) {
    const mm = l.match(/^\s*[*#\-]*\s*([^:]{2,30}):\s*(.*)$/);
    const k = mm && norm(mm[1].replace(/\*/g, ""));
    if (k && ks.includes(k)) { atual = k; r[k] = mm[2].replace(/\*+/g, "").trim(); }
    else if (atual && l.trim()) r[atual] += (r[atual] ? "\n" : "") + l.trim();
  }
  return r;
}

// ================= Estado da tela =================
const E = { tela: "mundos", mundoId: null, aba: "basico", trabalhando: false, rascunho: "", teste: "auto", dific: "12" };
const app = $("#app");
// (na sala online, o convidado vê o mundo que o anfitrião mandou)
const mundo = () => (E.convidado ? E.convidado.mundo : Dados.mundos.find(m => m.id === E.mundoId));
let tSalvar = null;
const salvarDepois = () => { clearTimeout(tSalvar); tSalvar = setTimeout(() => Dados.salvar(), 400); };

// ================= Componentes =================
function campo(rotulo, caminho, valor, o = {}) {
  const ia = o.ia ? `<button class="ia" data-a="sugerir" data-campo="${o.ia}" title="Pedir ajuda à IA">✨ IA</button>` : "";
  const ctrl = o.linhas
    ? `<textarea data-c="${caminho}" rows="${o.linhas}" placeholder="${esc(o.dica || "")}">${esc(valor)}</textarea>`
    : `<input data-c="${caminho}" value="${esc(valor)}" placeholder="${esc(o.dica || "")}">`;
  return `<div class="campo"><div class="rot"><label>${esc(rotulo)}</label>${ia}</div>${ctrl}</div>`;
}
function num(rotulo, caminho, valor, min, max) {
  return `<label class="num">${esc(rotulo)}<input type="number" data-c="${caminho}" value="${esc(valor)}" min="${min}" max="${max}"></label>`;
}
// 📊 Cartão de atributo/habilidade: nome, número grande, − / + e barrinha até 20
// (attr = "data-c" ou "data-cv"; sem caminho = só mostra, travado)
const nivelStat = v => (v >= 15 ? "s-top" : v >= 10 ? "s-bom" : v >= 6 ? "s-comum" : "s-fraco");
function stat(rotulo, caminho, valor, min, max, o = {}) {
  const v = Number(valor) || 0, attr = o.attr || "data-c";
  const sub = o.sub ? `<small>${esc(o.sub)}</small>` : "";
  const meio = caminho
    ? `<div class="stat-ctrl"><button type="button" class="passo" data-passo="-1" tabindex="-1" aria-label="menos">−</button>
        <input type="number" ${attr}="${caminho}" value="${esc(v)}" min="${min}" max="${max}">
        <button type="button" class="passo" data-passo="1" tabindex="-1" aria-label="mais">+</button></div>`
    : `<div class="stat-ctrl"><b class="stat-val">${esc(v)}</b></div>`;
  return `<div class="stat ${nivelStat(v)} ${caminho ? "" : "fixo"}" style="--v:${clamp(v / MAX_VALOR, 0, 1)}">
    <div class="stat-nome">${esc(rotulo)}${sub}</div>${meio}<div class="stat-barra"><i></i></div></div>`;
}
const siglaAtr = (m, h) => { const a = m.atributos.find(x => x.id === h.atributoId); return a ? a.nome.slice(0, 3) : ""; };
function criarComIa(tipo, dica) {
  return `<div class="card criar"><input id="ideia-${tipo}" placeholder="${esc(dica)}"><button class="ia" data-a="criarIa" data-tipo="${tipo}">✨ Criar com IA</button></div>`;
}
const botaoEditarImg = attrs => `<button class="editar-img" data-a="editarImg" ${attrs} title="Ver e editar o prompt desta imagem">✏️</button>`
  + `<button class="apagar-img" data-a="apagarImg" ${attrs} title="Excluir esta imagem">🗑️</button>`;

function retratoHtml(obj, lista, i) {
  return `<div class="retrato">${obj.retrato
      ? `<div class="img-wrap"><img src="${esc(obj.retrato)}" alt="Retrato">${botaoEditarImg(`data-lista="${lista}" data-i="${i}"`)}</div>`
      : `<div class="sem-retrato">sem retrato</div>`}
    <button data-a="retrato" data-lista="${lista}" data-i="${i}">🎨 Gerar retrato</button>
    <button class="aba" data-a="enviarFoto" data-lista="${lista}" data-i="${i}" title="Usar uma foto ou desenho do seu computador ou celular">📷 Enviar foto</button>
    ${ehFoto(obj.retrato) ? `<button class="ia" data-a="descreverFoto" data-lista="${lista}" data-i="${i}" title="A IA olha a imagem e escreve o campo Aparência">👁️ Descrever com IA</button>` : ""}</div>`;
}

// ================= 📷 Fotos enviadas pela pessoa =================
const ehFoto = u => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(u || ""));
const FOTO_LETRAS_SALA = 110000; // tamanho máximo de uma foto que passa pela sala online
const blobDe = async url => (await fetch(url)).blob();
// Abre a janela de escolher arquivo e devolve a foto já diminuída
function escolherFoto(lado, maxLetras, usar) {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = "image/*";
  inp.style.display = "none";
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    inp.remove();
    if (!f) return;
    let url = "";
    try { url = await Api.reduzirImagem(f, lado, maxLetras); } catch {}
    if (!ehFoto(url)) { alert("Não consegui abrir esse arquivo. Use uma imagem JPG, PNG ou WEBP."); return; }
    usar(url);
  };
  document.body.append(inp);
  inp.click();
}
// 👁️ O Gemini olha a foto e escreve a aparência
async function aparenciaDaFoto(m, foto) {
  const t = await Api.verFoto(foto, `Esta imagem é o retrato de um personagem de RPG. Descreva a APARÊNCIA dele em português do Brasil, em 2 a 3 frases bem visuais.
- Diga só o que dá para ver: gênero e idade aproximada (ou tipo de criatura), tom de pele, cabelo (cor e corte), olhos, corpo, marcas (cicatriz, tatuagem, barba, óculos, chifres...), roupa com cores e materiais, acessórios e armas.
- Não tente dizer quem é a pessoa. Não fale do fundo, da pose, da luz, nem que é uma foto ou desenho. Não invente personalidade nem história.
- Se não houver nenhuma pessoa ou criatura na imagem, responda só: NADA
Responda SOMENTE com a descrição, sem título e sem aspas.`);
  const limpo = t.replace(/^\s*(aparência|descrição)\s*:\s*/i, "").replace(/^["'*]+|["'*]+$/g, "").trim();
  if (/^nada\.?$/i.test(limpo)) throw new Error("não encontrei nenhum personagem nessa imagem.");
  return corta(limpo, 600);
}
const SEM_GEMINI = "Para a IA enxergar a foto, é preciso ter a chave grátis do Gemini.\n\nClique em ⚙️ (no topo) → no botão ao lado de \"Texto:\", cole a chave e salve.";
const lixeira = (lista, i) => `<button class="perigo" data-a="remover" data-lista="${lista}" data-i="${i}" title="Remover">🗑️</button>`;

// ================= Telas =================
function render() {
  const m = mundo();
  if (E.tela === "salaConvidado" && !E.convidado) E.tela = "mundos";
  if (!m && E.tela !== "criarMundo" && E.tela !== "salaConvidado") E.tela = "mundos";
  const telas = { mundos: telaMundos, editor: telaEditor, personagens: telaPersonagens, jogo: telaJogo, criarMundo: telaCriarMundo, salaConvidado: telaConvidado };
  // Guarda o cursor da caixa de ação (a tela pode ser redesenhada enquanto a pessoa digita)
  const ae = document.activeElement;
  const foco = ae && (ae.id === "acao" || (ae.dataset && ae.dataset.cv))
    ? { sel: ae.id === "acao" ? "#acao" : `[data-cv="${ae.dataset.cv}"]`, s: ae.selectionStart, e: ae.selectionEnd } : null;
  app.innerHTML = (!["mundos", "criarMundo", "salaConvidado"].includes(E.tela) ? navMundo(m) : "") + telas[E.tela](m);
  const alvoFoco = foco && document.querySelector(foco.sel);
  if (alvoFoco) { alvoFoco.focus(); try { alvoFoco.setSelectionRange(foco.s, foco.e); } catch {} }
  const log = $("#log");
  if (log) log.scrollTop = log.scrollHeight;
  publicarSala(); // 🌐 anfitrião: manda a tela nova para os convidados
  if (E.tela === "jogo") setTimeout(atualizarArredores, 0);
  encaixarPainelImg();
  // 💥 Efeito de golpe no cartão de quem acabou de perder vida
  if (E.fxDano && E.fxDano.length) {
    const lista = E.fxDano.splice(0);
    lista.forEach(x => Efeitos.danoFicha(document.querySelector(`[data-ficha="${x.id}"]`), x.n));
  }
  // 💀 Efeito de morte no cartão
  if (E.fxMorte && E.fxMorte.length && (E.tela === "jogo" || E.tela === "salaConvidado")) {
    const lista = E.fxMorte.splice(0);
    lista.forEach(id => Efeitos.morte(document.querySelector(`[data-ficha="${id}"]`)));
  }
}

// 🎨 A barra de progresso das imagens fica no meio do chat (abaixo do ⏳) quando está na tela de jogo;
// nas outras telas, no canto. O mesmo elemento é só "mudado de lugar", para a barra não recomeçar.
function encaixarPainelImg() {
  const painel = document.querySelector("#painelImg") || E.painelImg, vaga = document.querySelector("#vagaImg");
  if (!painel) return;
  E.painelImg = painel; // guarda, porque o redesenho da tela tira ele da página
  if (vaga) { vaga.append(painel); painel.classList.add("no-chat"); }
  else { if (painel.parentNode !== document.body) document.body.append(painel); painel.classList.remove("no-chat"); }
}

function navMundo(m) {
  const b = (t, r) => `<button class="aba ${E.tela === t ? "ativa" : ""}" data-a="ir" data-t="${t}">${r}</button>`;
  return `<nav class="nav"><button class="aba" data-a="ir" data-t="mundos">← Meus mundos</button>
    <strong class="titulo-mundo">${esc(m.nome || "Sem nome")}</strong>
    ${b("editor", "🌍 Mundo")}${b("personagens", "🧙 Personagens")}${b("jogo", "🎲 Jogar")}</nav>`;
}

// 🏰 Capa do mundo (ou um "lugar vazio" com o botão de gerar)
function capaHtml(m, grande) {
  const gerando = E.gerandoCapa === m.id;
  const botao = `<button class="ia gerar-capa" data-a="gerarCapa" data-id="${m.id}" ${gerando || E.trabalhando ? "disabled" : ""}>${gerando ? "⏳ desenhando a capa..." : m.capa ? "🎨 Nova capa" : "🎨 Gerar capa com IA"}</button>`;
  return `<div class="capa ${grande ? "grande" : ""} ${m.capa ? "" : "vazia"}">
    ${m.capa ? `<img src="${esc(m.capa)}" alt="Capa de ${esc(m.nome)}">${botaoEditarImg(`data-capa="${m.id}"`)}` : `<div class="capa-vazia">🏰</div>`}
    <div class="capa-titulo"><h3>${esc(m.nome || "Sem nome")}</h3>${m.genero ? `<span class="chip-genero">${esc(m.genero)}</span>` : ""}</div>
    ${botao}</div>`;
}

function telaMundos() {
  const lista = Dados.mundos.map(m => `<div class="card mundo">
    ${capaHtml(m)}
    <div class="mundo-corpo">
      <span class="tag-modo ${ehArena(m) ? "arena" : ""}">${ehArena(m) ? "⚔️ Mundo de combate" : "🗺️ Jornada"}</span>
      <div class="sub">🧙 ${m.personagens.length} personagem(ns) · 💬 ${m.sessao.mensagens.length} mensagens · 🗺️ ${(m.locais || []).length} locais · 👥 ${m.npcs.length} NPCs</div>
      <p>${esc(corta(m.descricao, 160)) || `<span class="sub">Sem descrição ainda.</span>`}</p>
    </div>
    <div class="acoes">
      <button data-a="abrirMundo" data-id="${m.id}" data-t="jogo">🎲 Jogar</button>
      <button class="aba" data-a="abrirMundo" data-id="${m.id}" data-t="editor">✏️ Editar</button>
      <span class="espaco"></span>
      <button class="perigo" data-a="apagarMundo" data-id="${m.id}" title="Apagar mundo">🗑️</button>
    </div></div>`).join("");
  return `<div class="topo-mundos"><h2>🌌 Meus mundos</h2><div>
      <button class="aba" data-a="exportarMundos" title="Salva todos os seus mundos num arquivo (para guardar ou levar para outro computador/site)">📤 Exportar</button>
      <button class="aba" data-a="importarMundos" title="Carrega mundos de um arquivo exportado">📥 Importar</button>
      <button class="aba" data-a="entrarSala" title="Entrar na sala online de um amigo (modo duelo)">🌐 Entrar numa sala</button>
      <button data-a="novoMundo">➕ Criar novo mundo</button></div></div>
    ${lista ? `<div class="grade-mundos">${lista}</div>` : `<div class="card vazio-mundos"><p>Você ainda não criou nenhum mundo.</p><p class="sub">Clique em ➕ Criar novo mundo para começar.</p></div>`}`;
}

// ---------- Editor do mundo ----------
function telaEditor(m) {
  const arena = ehArena(m);
  if (arena) garantirLocalArena(m);
  // Na arena: um lugar só (a própria arena) e os NPCs são os lutadores
  const abas = arena
    ? [["basico", "📜 Básico"], ["locais", "🏟️ A arena"], ["npcs", "🤖 Lutadores"], ["regras", "⚙️ Regras"], ["lore", "📚 Lorebook"], ["itens", "🗝️ Itens"]]
    : [["basico", "📜 Básico"], ["lore", "📚 Lorebook"], ["locais", "🗺️ Locais"], ["npcs", "👥 NPCs"], ["regras", "⚙️ Regras"], ["itens", "🗝️ Itens"]];
  const topo = `<div class="subabas">${abas.map(([k, r]) => `<button class="aba ${E.aba === k ? "ativa" : ""}" data-a="aba" data-t="${k}">${r}</button>`).join("")}</div>`;
  const conteudo = { basico: abaBasico, lore: abaLore, locais: arena ? abaArena : abaLocais, npcs: abaNpcs, regras: abaRegras, itens: abaItens }[E.aba](m);
  return topo + conteudo;
}

// 🏟️ Arena: o mundo de combate tem UM lugar só (ex.: um coliseu)
function garantirLocalArena(m) {
  if (!ehArena(m)) return null;
  m.locais = m.locais || [];
  if (!m.locais.length) m.locais.push({ id: Dados.novoId(), nome: m.nome && m.nome !== "Nova arena" ? m.nome : "Arena", descricao: m.descricao || "", detalhes: "" });
  if (m.locais.length > 1) m.locais = [m.locais[0]];
  return m.locais[0];
}
function abaArena(m) {
  const l = garantirLocalArena(m);
  return `<div class="card">
    <p class="sub">O mundo de combate acontece num lugar só. Descreva bem a arena: o mestre usa isso em todas as narrações das lutas.</p>
    ${campo("Nome da arena", "locais.0.nome", l.nome, { dica: "Ex.: Coliseu de Ferro, Templo da Lua Vermelha" })}
    ${campo("Como ela é (chão, paredes, obstáculos, luz, sons, público)", "locais.0.descricao", l.descricao, { linhas: 4, dica: "Ex.: Areia vermelha, colunas quebradas no meio, tochas nas paredes, arquibancadas lotadas gritando..." })}
    ${campo("Perigos e regras especiais do cenário (só o mestre sabe)", "locais.0.detalhes", l.detalhes, { linhas: 3, dica: "Ex.: o chão perto da borda desmorona; a cada 3 rodadas portões soltam um leão faminto..." })}
  </div>`;
}

function abaBasico(m) {
  return `<div class="card"><h4>🏰 Capa do mundo</h4>${capaHtml(m, true)}
    <p class="sub">A IA desenha a capa usando o nome, a descrição e o estilo das imagens do mundo. Preencha esses campos antes para ela ficar melhor.</p></div>
    <div class="card">
    ${campo("Nome do mundo", "nome", m.nome, { ia: "nome", dica: "Ex.: Reinos de Valdoria" })}
    ${campo("Estilo / gênero", "genero", m.genero, { ia: "genero", dica: "Ex.: fantasia sombria, terror cósmico, faroeste..." })}
    ${campo("Descrição", "descricao", m.descricao, { linhas: 4, ia: "descricao", dica: "Como é este mundo?" })}
    ${campo("História", "historia", m.historia, { linhas: 5, ia: "historia", dica: "O passado do mundo: eras, guerras, lendas..." })}
    ${campo("Contexto atual", "contexto", m.contexto, { linhas: 4, ia: "contexto", dica: "O que está acontecendo agora? Qual o tom da aventura?" })}
    ${campo("Estilo das imagens (de preferência em inglês)", "estiloImagem", m.estiloImagem, { ia: "estiloImagem", dica: "Ex.: dark fantasy oil painting, anime, pixel art" })}
    <p class="sub">Os botões ✨ IA usam o que você já escreveu para sugerir. Se o campo já tiver texto, a IA melhora e completa.</p></div>`;
}

function abaLore(m) {
  const itens = m.lore.map((l, i) => `<div class="card">
    <div class="linha">${campo("Título", `lore.${i}.titulo`, l.titulo)}${lixeira("lore", i)}</div>
    ${campo("Palavras-chave (separadas por vírgula; use * para enviar sempre)", `lore.${i}.chaves`, l.chaves, { dica: "torre negra, torre, magos" })}
    ${campo("Texto", `lore.${i}.texto`, l.texto, { linhas: 4 })}</div>`).join("");
  return `<p class="sub">Cada ficha só é enviada para a IA quando uma das palavras-chave aparece na cena. Assim cabe muito mais coisa no mundo.</p>
    ${criarComIa("lore", "Ideia para a ficha (opcional). Ex.: a guilda dos ladrões")}
    <button data-a="adicionar" data-lista="lore">➕ Ficha em branco</button>${itens}`;
}

function abaLocais(m) {
  const itens = m.locais.map((l, i) => {
    const aqui = m.personagens.filter(p => p.localId === l.id).map(p => p.nome).filter(Boolean);
    return `<div class="card">
    ${l.auto ? `<span class="tag-ia">🤖 criado pela IA durante a aventura</span>` : ""}
    ${aqui.length ? `<span class="tag-ia">📍 aqui agora: ${esc(aqui.join(", "))}</span>` : ""}
    <div class="linha">${campo("Nome do local", `locais.${i}.nome`, l.nome, { dica: "Ex.: Taverna do Corvo Manco" })}${lixeira("locais", i)}</div>
    ${campo("Descrição (como é, o que se vê, sons, cheiros)", `locais.${i}.descricao`, l.descricao, { linhas: 3 })}
    ${campo("Detalhes (quem costuma estar lá, perigos, segredos; só o mestre sabe)", `locais.${i}.detalhes`, l.detalhes, { linhas: 2 })}</div>`;
  }).join("");
  return `<p class="sub">Lugares importantes do mundo. Cada personagem tem um 📍 local: ele muda sozinho quando o personagem vai para outro lugar.
    Se o grupo for para um lugar que não está aqui (ex.: uma floresta qualquer), o mestre cria o local e ele fica salvo nesta lista.</p>
    ${criarComIa("locais", "Ideia de local (opcional). Ex.: um porto de contrabandistas")}
    <button data-a="adicionar" data-lista="locais">➕ Local em branco</button>${itens}`;
}

function abaNpcs(m) {
  const comecou = m.sessao.mensagens.length > 0;
  const itens = m.npcs.map((n, i) => {
    const b = `npcs.${i}`;
    return `<div class="card npc">${retratoHtml(n, "npcs", i)}
    <div class="dados">
      ${n.auto ? `<span class="tag-ia">🤖 criado pela IA durante a aventura</span>` : ""}
      ${ehArena(m) ? `<label class="check lutador-check"><input type="checkbox" data-c="${b}.lutador" ${n.lutador ? "checked" : ""}> ⚔️ <b>Lutador</b>: entra no duelo (os pontos são igualados aos dos jogadores quando o duelo começa)</label>` : ""}
      <div class="linha">${campo("Nome", `${b}.nome`, n.nome)}${lixeira("npcs", i)}</div>
      ${campo("Papel na história", `${b}.papel`, n.papel, { dica: "Ex.: ferreiro da vila, vilão principal" })}
      ${campo("Aparência", `${b}.aparencia`, n.aparencia, { linhas: 2 })}
      ${campo("Personalidade e jeito de falar", `${b}.personalidade`, n.personalidade, { linhas: 2 })}
      ${campo("Segredos / notas (só o mestre sabe)", `${b}.notas`, n.notas, { linhas: 2 })}
      <details class="stats" ${E.npcAberto === n.id ? "open" : ""}><summary>📊 Ficha do NPC ${n.revelado ? "(revelada)" : "(oculta dos jogadores)"}</summary>
        <button class="ia" data-a="statsNpc" data-i="${i}">✨ Sugerir ficha com IA</button>
        <h4>Atributos (1 a 20 · 8 = pessoa comum)</h4><div class="stats-grade">${m.atributos.map(a => stat(a.nome, `${b}.atributos.${a.id}`, valAtr(n, a), 1, MAX_VALOR)).join("")}</div>
        <h4>Habilidades (0 a 20 · 8 = treinado)</h4><div class="stats-grade">${m.habilidades.map(h => stat(h.nome, `${b}.habilidades.${h.id}`, valHab(n, h), 0, MAX_VALOR, { sub: siglaAtr(m, h) })).join("")}</div>
        <h4>Rastreadores</h4>${comecou
          ? `<div class="nums">${m.rastreadores.map(r => `<label class="num">${esc(r.nome)}<input type="number" value="${esc(valRas(n, r))}" disabled></label>`).join("")}</div>
             <p class="sub">🔒 A aventura já começou: os rastreadores mudam sozinhos conforme a história.</p>`
          : camposRas(m, n, b)}
        <label class="check"><input type="checkbox" data-c="${b}.revelado" ${n.revelado ? "checked" : ""}> 👁️ Mostrar a ficha para os jogadores</label>
      </details>
    </div></div>`;
  }).join("");
  return criarComIa("npcs", "Ideia de NPC (opcional). Ex.: uma bruxa que vende segredos")
    + `<button data-a="adicionar" data-lista="npcs">➕ NPC em branco</button>` + itens;
}

function abaRegras(m) {
  const atr = m.atributos.map((a, i) => `<div class="linha">${campo("Atributo", `atributos.${i}.nome`, a.nome)}${campo("Descrição", `atributos.${i}.descricao`, a.descricao)}${lixeira("atributos", i)}</div>`).join("");
  const hab = m.habilidades.map((h, i) => `<div class="linha">${campo("Habilidade", `habilidades.${i}.nome`, h.nome)}
    <div class="campo"><div class="rot"><label>Usa o atributo</label></div><select data-c="habilidades.${i}.atributoId">
      ${m.atributos.map(a => `<option value="${a.id}" ${a.id === h.atributoId ? "selected" : ""}>${esc(a.nome)}</option>`).join("")}</select></div>
    ${campo("Descrição", `habilidades.${i}.descricao`, h.descricao)}${lixeira("habilidades", i)}</div>`).join("");
  const ras = m.rastreadores.map((r, i) => `<div class="linha">${campo("Rastreador", `rastreadores.${i}.nome`, r.nome)}
    ${num("Mínimo", `rastreadores.${i}.min`, r.min, -9999, 9999)}${num("Máximo", `rastreadores.${i}.max`, r.max, -9999, 9999)}${num("Inicial", `rastreadores.${i}.inicial`, r.inicial, -9999, 9999)}${lixeira("rastreadores", i)}</div>`).join("");
  const c = cfgCombate(m);
  const opRef = (campo, atual) => `<select data-c="combate.${campo}">
    <optgroup label="Habilidades">${m.habilidades.map(h => `<option value="h:${h.id}" ${atual === "h:" + h.id ? "selected" : ""}>${esc(h.nome)}</option>`).join("")}</optgroup>
    <optgroup label="Atributos">${m.atributos.map(a => `<option value="a:${a.id}" ${atual === "a:" + a.id ? "selected" : ""}>${esc(a.nome)}</option>`).join("")}</optgroup></select>`;
  const vida = rasVida(m);
  const combate = `<div class="card"><h3>⚔️ Combate e níveis</h3>
    <p class="sub">Quando alguém é atacado e o ataque acerta (NORMAL ou melhor), ele pode reagir: 🛡️ <b>Defender</b> (precisa de resultado igual ou melhor que o do ataque; toma metade do dano),
    💨 <b>Esquivar</b> (precisa de resultado melhor que o do ataque; não toma dano) ou ⚔️ <b>Contra-atacar</b> (precisa de EXTREMO; não toma dano e acerta o atacante).
    Se o ataque for EXTREMO, não dá para reagir. Dano: NORMAL ×1, BOM ×1,5, EXTREMO ×2.</p>
    <div class="linha">
      <div class="campo"><div class="rot"><label>Rastreador de vida (recebe o dano)</label></div><select data-c="combate.vida">
        ${m.rastreadores.map(r => `<option value="${r.id}" ${vida && vida.id === r.id ? "selected" : ""}>${esc(r.nome)}</option>`).join("")}</select></div>
      <div class="campo"><div class="rot"><label>🛡️ Defender usa</label></div>${opRef("defender", refReacao(m, "defender"))}</div>
      <div class="campo"><div class="rot"><label>💨 Esquivar usa</label></div>${opRef("esquivar", refReacao(m, "esquivar"))}</div>
      <div class="campo"><div class="rot"><label>⚔️ Contra-atacar usa</label></div>${opRef("contra", refReacao(m, "contra"))}</div>
    </div>
    <p class="sub">Os personagens ganham XP ao vencer inimigos, superar desafios e descobrir coisas importantes. Para subir do nível N para o N+1 precisa de N × (XP por nível).</p>
    <div class="nums">${num("XP por nível", "combate.xpNivel", c.xpNivel, 10, 1000)}${num("Pontos por nível", "combate.pontosNivel", c.pontosNivel, 1, 20)}</div>
    <p class="sub">Cada ponto de nível aumenta 1 atributo em +1. Nenhum atributo ou habilidade passa de ${MAX_VALOR}.</p></div>`;
  return `<div class="card"><p><b>Como funcionam os testes (d20):</b> o mestre escolhe <b>um</b> atributo <b>ou</b> uma habilidade (esse é o <b>valor</b>, sem somar) e o jogo rola <b>1d20</b>: quanto <b>maior</b> o número, melhor.
    O valor (de 1 a 20) decide as faixas: cada ponto a mais deixa tudo 1 número mais fácil no d20.</p>
    <p class="sub">Com valor 10: 💀 <b>FRACASSO EXTREMO</b> até 5 · ❌ <b>FRACASSO</b> 6 a 9 · ✅ <b>NORMAL</b> 10+ · 💪 <b>BOM</b> 15+ · 🌟 <b>EXTREMO</b> 18+.
    Com valor 14 tudo desce 4 (Normal 6+, Bom 11+, Extremo 14+). Tirar 1 é sempre fracasso extremo; tirar 20 é sempre extremo.</p>
    <p class="sub"><b>Dificuldade</b> (o mestre escolhe) = o resultado mínimo que precisa sair: <b>Normal</b> → precisa de ✅ NORMAL · <b>Difícil</b> → precisa de 💪 BOM ·
    <b>Muito difícil</b> → precisa de 🌟 EXTREMO. Se não alcançar, vira ❌ FRACASSO.</p>
    <button class="ia" data-a="sugerirRegras">✨ Sugerir regras para este mundo (substitui as atuais)</button></div>${cardCriacao(m)}${combate}
    <div class="card"><h3>Atributos</h3><p class="sub">De 1 a 20. Os personagens começam com ${cfgCriacao(m).atrBase} em cada atributo e distribuem os pontos de criação; depois sobem com os níveis.</p>${atr}<button data-a="adicionar" data-lista="atributos">➕ Atributo</button></div>
    <div class="card"><h3>Habilidades</h3><p class="sub">Valor próprio, de 0 a 20 (8 = treinado, 12 = experiente, 15+ = mestre). O teste usa a habilidade <b>ou</b> o atributo, sem somar. Sem treino, a habilidade vale metade do atributo ligado a ela.</p>${hab}<button data-a="adicionar" data-lista="habilidades">➕ Habilidade</button></div>
    <div class="card"><h3>Rastreadores</h3><p class="sub">Valores que mudam durante o jogo: vida, fome, sanidade, ouro...
      ${atrCon(m) && rasVida(m) ? ` O máximo e o inicial de <b>${esc(rasVida(m).nome)}</b> são ignorados: ela é calculada pela ${esc(atrCon(m).nome)} (veja "Criação de personagem").` : ""}</p>${ras}<button data-a="adicionar" data-lista="rastreadores">➕ Rastreador</button></div>`;
}

// 🧙 Limites para criar personagens de nível 1
function cardCriacao(m) {
  const c = cfgCriacao(m), con = atrCon(m), vida = rasVida(m);
  const vm = x => c.vidaBase + Math.floor(x / c.conPorVida);
  const exemplo = con && vida
    ? `Com ${con.nome} 4: ${vm(4)} de ${vida.nome} · 8: ${vm(8)} · 12: ${vm(12)} · 16: ${vm(16)} · 20: ${vm(20)}.`
    : "⚠️ Este mundo não tem um atributo de Constituição: a Vida usa o máximo do rastreador.";
  return `<div class="card"><h3>🧙 Criação de personagem (nível 1)</h3>
    <p class="sub">Atributos e habilidades vão de 1 a ${MAX_VALOR}. Todo personagem começa com os atributos em <b>${c.atrBase}</b> e as habilidades em 0, e distribui estes pontos
    <b>como quiser</b>: pode colocar tudo numa coisa só (até ${MAX_VALOR}). Os padrões (${CRIACAO_PADRAO.pontosAtr} e ${CRIACAO_PADRAO.pontosHab}) deixam um personagem um pouco acima de uma pessoa comum (8). Os NPCs não seguem esse limite.</p>
    <div class="nums">
      ${num("Atributo inicial", "criacao.atrBase", c.atrBase, 1, MAX_VALOR)}${num("Pontos de atributo", "criacao.pontosAtr", c.pontosAtr, 0, 100)}
      ${num("Pontos de habilidade", "criacao.pontosHab", c.pontosHab, 0, 100)}
    </div>
    <h4>❤️ Vida</h4>
    <p class="sub">Vida máxima = base + ${con ? esc(con.nome) : "Constituição"}${c.conPorVida > 1 ? " ÷ " + c.conPorVida : ""}. Ao subir a ${con ? esc(con.nome) : "Constituição"} com pontos de nível, a Vida máxima também sobe.</p>
    <div class="nums">${num("Vida base", "criacao.vidaBase", c.vidaBase, 0, 100)}${num(`${con ? con.nome : "Constituição"} por 1 de vida`, "criacao.conPorVida", c.conPorVida, 1, 10)}</div>
    <p class="sub">${esc(exemplo)}</p></div>`;
}

function abaItens(m) {
  const itens = m.itens.map((it, i) => `<div class="card"><div class="linha">${campo("Nome", `itens.${i}.nome`, it.nome)}${lixeira("itens", i)}</div>
    ${campo("Descrição e poderes", `itens.${i}.descricao`, it.descricao, { linhas: 3 })}</div>`).join("");
  return `<p class="sub">Itens importantes do mundo (artefatos, relíquias, chaves da história). O mestre fica sabendo deles quando são citados.</p>
    ${criarComIa("itens", "Ideia de item (opcional). Ex.: uma espada que sussurra")}
    <button data-a="adicionar" data-lista="itens">➕ Item em branco</button>${itens}`;
}

// ---------- Personagens ----------
// 📍 Locais
const localDe = (m, p) => (m.locais || []).find(l => l.id === (p && p.localId));
function acharLocal(m, nome) {
  const n = norm(nome).replace(/^(a|o|as|os|na|no|em)\s+/, "");
  if (!n) return null;
  const ls = (m.locais || []).filter(l => l.nome);
  return ls.find(l => norm(l.nome) === n)
    || ls.find(l => { const ln = norm(l.nome); return ln.length >= 4 && (n.includes(ln) || ln.includes(n)); });
}
// O grupo está separado em lugares diferentes?
const grupoSeparado = m => new Set(m.personagens.map(p => p.localId || "?")).size > 1;
function selLocal(m, caminho, atual) {
  return `<select data-c="${caminho}"><option value="">(o mestre decide)</option>
    ${(m.locais || []).map(l => `<option value="${l.id}" ${l.id === atual ? "selected" : ""}>${esc(l.nome || "Sem nome")}</option>`).join("")}</select>`;
}

// A ficha ainda pode ser montada? (antes da aventura, ou personagem novo que ainda não entrou nela)
// (na arena: dá para mexer sempre que não tiver um duelo acontecendo)
const emCriacao = (m, p) => m.modo === "combate"
  ? !(m.sessao.duelo && !m.sessao.duelo.fim && m.sessao.mensagens.length)
  : !m.sessao.mensagens.length || !!p.novoNaAventura;
// Problemas com os pontos de criação de um personagem
function problemaPontos(m, p) {
  const cr = cfgCriacao(m);
  if (gastosAtr(m, p) > cr.pontosAtr || gastosHab(m, p) > cr.pontosHab
    || m.atributos.some(a => valAtr(p, a) > cr.atrMaxCriacao) || m.habilidades.some(h => valHab(p, h) > cr.habMaxCriacao)) return "passou";
  if (gastosAtr(m, p) < cr.pontosAtr || gastosHab(m, p) < cr.pontosHab) return "sobrando";
  return null;
}

const textoPontos = n => n > 0 ? `🟡 faltam ${n} ponto(s)` : n === 0 ? "✅ todos os pontos usados" : `🔴 passou ${-n} ponto(s) do limite`;

function telaPersonagens(m) {
  const cr = cfgCriacao(m);
  const cards = m.personagens.map((p, i) => {
    const b = `personagens.${i}`;
    // Ficha criada durante a aventura antes desta regra existir: ainda zerada, então libera
    if (m.sessao.mensagens.length && !p.novoNaAventura && !p.atributosIniciais && !p.nivel && gastosAtr(m, p) === 0 && gastosHab(m, p) === 0) {
      p.novoNaAventura = true;
      salvarDepois();
    }
    return `<div class="card npc">
      <div>${retratoHtml(p, "personagens", i)}<button class="ia" data-a="sugerirPersonagem" data-i="${i}">✨ Completar com IA</button></div>
      <div class="dados">
        <div class="linha">${campo("Nome", `${b}.nome`, p.nome)}${lixeira("personagens", i)}</div>
        ${campo("Conceito", `${b}.conceito`, p.conceito, { dica: "Ex.: ladra arrependida que procura o irmão" })}
        ${campo("Aparência", `${b}.aparencia`, p.aparencia, { linhas: 2 })}
        ${campo("História e personalidade", `${b}.historia`, p.historia, { linhas: 3 })}
        ${p.novoNaAventura ? `<div class="aviso-novo">🆕 Personagem novo: distribua os pontos e clique em <b>✅ Entrar na aventura</b>. Depois disso a ficha fica travada como a dos outros.</div>` : ""}
        ${!emCriacao(m, p)
          ? `<h4>Atributos · ⭐ Nível ${p.nivel || 1}</h4>
             <div class="stats-grade">${m.atributos.map(a => stat(a.nome, "", valAtr(p, a))).join("")}</div>
             <h4>Habilidades</h4>
             <div class="stats-grade">${m.habilidades.map(h => stat(h.nome, "", valHab(p, h), 0, 0, { sub: siglaAtr(m, h) })).join("")}</div>
             <p class="sub">🔒 Durante a aventura, os atributos só sobem com os pontos ganhos ao subir de nível (na tela do jogo).</p>`
          : `<h4>Atributos (começam em ${cr.atrBase}, até ${cr.atrMaxCriacao}) · <span class="pts" id="pts-atr-${p.id}">${textoPontos(cr.pontosAtr - gastosAtr(m, p))}</span></h4>
             <div class="stats-grade">${m.atributos.map(a => stat(a.nome, `${b}.atributos.${a.id}`, valAtr(p, a), cr.atrBase, cr.atrMaxCriacao)).join("")}</div>
             <h4>Habilidades (0 a ${cr.habMaxCriacao}) · <span class="pts" id="pts-hab-${p.id}">${textoPontos(cr.pontosHab - gastosHab(m, p))}</span></h4>
             <div class="stats-grade">${m.habilidades.map(h => stat(h.nome, `${b}.habilidades.${h.id}`, valHab(p, h), 0, cr.habMaxCriacao, { sub: siglaAtr(m, h) })).join("")}</div>`}
        <h4>Rastreadores</h4>${!emCriacao(m, p)
          ? `<div class="nums">${m.rastreadores.map(r => `<label class="num">${esc(r.nome)}<input type="number" value="${esc(valRas(p, r))}" disabled></label>`).join("")}</div>
             <p class="sub">🔒 A aventura já começou: os rastreadores mudam sozinhos conforme a história. Para editar, recomece a aventura.</p>`
          : camposRas(m, p, b)}
        ${campo("Inventário (um item por linha)", `${b}.inventario`, p.inventario, { linhas: 3 })}
        ${ehArena(m) ? "" : `<h4>📍 Local</h4>${emCriacao(m, p)
          ? `<div class="campo"><div class="rot"><label>Onde começa a aventura</label></div>${selLocal(m, `${b}.localInicial`, p.localInicial)}</div>
             <p class="sub">Crie locais na aba 🌍 Mundo → 🗺️ Locais. Se deixar "o mestre decide", ele escolhe na cena de abertura.</p>`
          : `<p>${localDe(m, p) ? esc(localDe(m, p).nome) : "lugar ainda não definido"} <span class="sub">(muda sozinho conforme a história)</span></p>`}`}
        ${p.novoNaAventura ? `<button data-a="entrarAventura" data-i="${i}">✅ Entrar na aventura</button>` : ""}
      </div></div>`;
  }).join("");
  return `<p class="sub">Crie um personagem para cada jogador. Eles jogam revezando no mesmo computador.</p>
    <button data-a="adicionar" data-lista="personagens">➕ Novo personagem</button>${cards}`;
}

// ---------- Jogo ----------
const miniRetrato = obj => obj.retrato
  ? `<img class="mini-retrato" src="${esc(obj.retrato)}" alt="">`
  : `<span class="mini-retrato vazio">${esc((obj.nome || "?").trim().charAt(0).toUpperCase())}</span>`;

// Descobre de quem é uma marcação [[Nome]]: NPC da lista, mestre ou figurante
function resolverFalante(m, nome) {
  const n = norm(nome);
  if (!n || n === "mestre" || n === "narrador" || n === "narracao") return { mestre: true };
  const acha = lista => lista.find(x => norm(x.nome) === n)
    || lista.find(x => x.nome && norm(x.nome.split(" ")[0]) === n.split(" ")[0] && n.split(" ")[0].length >= 3);
  const npc = acha(m.npcs);
  if (npc) return { npc };
  const pc = acha(m.personagens);
  if (pc) return { pc };
  return { figurante: nome.trim() };
}

// Separa a narração em trechos: do mestre e de cada NPC importante
function dividirFalas(m, texto) {
  const partes = [];
  const re = /\[\[([^\[\]]{1,40})\]\]/g;
  let ultimo = 0, atual = { mestre: true }, mm;
  const empurrar = (quem, t) => {
    t = t.trim();
    if (!t) return;
    if (quem.figurante) { t = `${quem.figurante}: ${t}`; quem = { mestre: true }; }
    const ant = partes[partes.length - 1];
    if (ant && ((ant.npc && ant.npc === quem.npc) || (ant.pc && ant.pc === quem.pc) || (ant.mestre && quem.mestre))) ant.texto += "\n\n" + t;
    else partes.push({ ...quem, texto: t });
  };
  while ((mm = re.exec(texto))) {
    empurrar(atual, texto.slice(ultimo, mm.index));
    atual = resolverFalante(m, mm[1]);
    ultimo = re.lastIndex;
  }
  empurrar(atual, texto.slice(ultimo));
  return partes.length ? partes : [{ mestre: true, texto }];
}

// 🗑️ de cada caixinha (msgId vazio = sem botão, ex.: enquanto o texto ainda está chegando)
const botaoApagar = (msgId, seg) => msgId
  ? `<button class="apagar-msg" data-a="apagarMsg" data-msg="${msgId}" ${seg != null ? `data-seg="${seg}"` : ""} title="Apagar esta mensagem">🗑️</button>`
  : "";

function htmlSegmentos(m, texto, msgId) {
  return dividirFalas(m, texto).map((s, i) => s.npc
    ? `<div class="msg fala">${botaoApagar(msgId, i)}<div class="falante">${miniRetrato(s.npc)}<b>${esc(s.npc.nome)}</b></div><div class="texto">${esc(s.texto)}</div></div>`
    : s.pc
    ? `<div class="msg jogador">${botaoApagar(msgId, i)}<div class="falante">${miniRetrato(s.pc)}<b>${esc(s.pc.nome)}</b><span class="tag-ia" title="Fala ou reação interpretada pela IA">🤖 IA</span></div><div class="texto">${esc(s.texto)}</div></div>`
    : `<div class="msg narrador">${botaoApagar(msgId, i)}<div class="autor">🎭 Mestre</div><div class="texto">${esc(s.texto)}</div></div>`).join("");
}

const textoSemFalas = t => String(t || "").replace(/\[\[([^\[\]]{1,40})\]\]\s*/g, (_, n) => (norm(n) === "mestre" ? "" : n.trim() + ": "));

// 🎲 Caixinha bonita da rolagem de dados
function classeResultado(d) {
  // Rolagens antigas usavam SUCESSO / FALHA / CRÍTICO
  const n = d.nivel ?? { "SUCESSO CRÍTICO": 4, "FALHA CRÍTICA": 0, "SUCESSO": 2 }[d.res] ?? 1;
  return ["desastre", "falha", "sucesso", "bom", "critico"][n];
}
function htmlDado(x) {
  const d = x.dado, rolando = E.rolando === x.id;
  const icone = { critico: "🌟", desastre: "💀", sucesso: "✅", bom: "💪", falha: "❌" }[classeResultado(d)];
  // 🎲 Sistema atual: d20 com faixas pelo valor e dificuldade = resultado mínimo ("d20v").
  // (rolagens do d100 e do d20 antigo continuam aparecendo)
  // Versão enxuta (atual): quem testa, o valor usado, a barrinha com o dado e o resultado.
  // As faixas completas ficam no "balãozinho" ao passar o mouse na barra.
  if (d.sistema === "d20v") {
    const f = d.faixas, pct = n => (n / 20) * 100;
    const ICONES = ["💀", "❌", "✅", "💪", "🌟"];
    const dica = `No d20: 💀 até ${f.desastre} · ❌ até ${f.normal - 1} · ✅ ${f.normal}+ · 💪 ${f.bom}+ · 🌟 ${f.extremo}+ (1 é sempre 💀, 20 é sempre 🌟)${d.origem ? ` · ${d.origem}` : ""}`;
    const barra = `<div class="faixas-d100" title="${esc(dica)}">
      <i class="fx-desastre" style="width:${pct(f.desastre)}%"></i><i class="fx-falha" style="width:${pct(Math.max(0, f.normal - 1 - f.desastre))}%"></i><i class="fx-normal" style="width:${pct(Math.max(0, f.bom - f.normal))}%"></i><i class="fx-bom" style="width:${pct(Math.max(0, f.extremo - f.bom))}%"></i><i class="fx-extremo" style="width:${pct(Math.max(1, 21 - f.extremo))}%"></i>
      ${rolando ? "" : `<b class="marca" style="left:${pct(clamp(d.d20, 1, 20) - 0.5)}%"></b>`}</div>`;
    const pede = d.precisa > 2 ? ` <span class="tag-dif">${esc(d.nomeDc)}: precisa de ${ICONES[d.precisa]}</span>` : "";
    const resultado = d.bruto != null && d.bruto !== d.nivel
      ? `${icone} ${esc(d.res)} <span class="sub">(tirou ${ICONES[d.bruto]} ${esc(NIVEIS[d.bruto])})</span>`
      : `${icone} ${esc(d.res)}`;
    return `<div class="msg dado rolagem d20v enxuto ${classeResultado(d)} ${rolando ? "rolando" : ""}" id="m-${x.id}" data-lados="20">${botaoApagar(x.id)}
    <div class="d20-area"><div class="d20"><b>${rolando ? "?" : d.d20}</b></div></div>
    <div class="dado-info">
      <div class="dado-titulo"><b>${esc(d.quem)}</b> · ${esc(d.nome)} <span class="valor-teste" title="${esc(d.origem || "valor usado no teste")}">${d.total}</span>${pede}</div>
      ${barra}
      <div class="dado-res">${resultado}</div>
    </div></div>`;
  }
  if (d.sistema === "d100") {
    const f = d.faixas, lados = d.sistema === "d100" ? 100 : 20, pct = n => (n / lados) * 100;
    const ICONES = ["💀", "❌", "✅", "💪", "🌟"];
    const chips = d.partes.map((p, i) => `${i ? `<span class="op">${p.v < 0 ? "−" : "+"}</span>` : ""}<span class="chip"><small>${esc(p.rot)}</small><b>${Math.abs(p.v)}</b></span>`).join("");
    const barra = `<div class="faixas-d100" title="Faixas do d${lados}">
      <i class="fx-desastre" style="width:${pct(f.desastre)}%"></i><i class="fx-falha" style="width:${pct(Math.max(0, f.normal - 1 - f.desastre))}%"></i><i class="fx-normal" style="width:${pct(Math.max(0, f.bom - f.normal))}%"></i><i class="fx-bom" style="width:${pct(Math.max(0, f.extremo - f.bom))}%"></i><i class="fx-extremo" style="width:${pct(Math.max(1, lados + 1 - f.extremo))}%"></i>
      ${rolando ? "" : `<b class="marca" style="left:${pct(clamp(d.d20, 1, lados) - 0.5)}%"></b>`}</div>`;
    const pede = d.precisa != null ? `<div class="sub dif-pede">Dificuldade <b>${esc(d.nomeDc)}</b>: precisa de ${ICONES[d.precisa]} <b>${NIVEIS[d.precisa]}</b> ou melhor</div>` : "";
    const resultado = d.bruto != null && d.bruto !== d.nivel
      ? `${ICONES[d.bruto]} tirou ${esc(NIVEIS[d.bruto])}, mas precisava de ${esc(NIVEIS[d.precisa])} → ${icone} ${esc(d.res)}`
      : `${icone} ${esc(d.res)}`;
    return `<div class="msg dado rolagem ${lados === 100 ? "d100" : "d20v"} ${classeResultado(d)} ${rolando ? "rolando" : ""}" id="m-${x.id}" data-lados="${lados}">${botaoApagar(x.id)}
    <div class="d20-area"><div class="d20"><b>${rolando ? "?" : d.d20}</b></div><small class="tipo-dado">d${lados}</small></div>
    <div class="dado-info">
      <div class="dado-titulo"><b>${esc(d.quem)}</b>${d.acao ? ` · ${esc(d.acao)} ·` : ""} testa <b>${esc(d.nome)}</b></div>
      <div class="dado-conta">${chips}<span class="op">=</span><span class="chip total"><small>Valor</small><b>${d.total}</b></span></div>
      ${barra}
      <div class="sub faixas">No d${lados}: 💀 até ${f.desastre} · ❌ até ${f.normal - 1} · ✅ ${f.normal}+ · 💪 ${f.bom}+ · 🌟 ${f.extremo}+ <span class="sub">(1 é sempre 💀, ${lados} é sempre 🌟)</span></div>
      ${pede}
      <div class="dado-res">${resultado}</div>
    </div></div>`;
  }
  const faixas = d.faixas
    ? `<div class="sub faixas">Precisava tirar no d20: Normal ${d.faixas.normal}+ · Bom ${d.faixas.bom}+ · Extremo ${d.faixas.extremo}+ (1 é sempre fracasso extremo, 20 é sempre extremo)</div>`
    : "";
  const chips = d.partes.map((p, i) => `${i ? '<span class="op">+</span>' : ""}<span class="chip"><small>${esc(p.rot)}</small><b>${p.v}</b></span>`).join("");
  return `<div class="msg dado rolagem ${classeResultado(d)} ${rolando ? "rolando" : ""}" id="m-${x.id}">${botaoApagar(x.id)}
    <div class="d20-area"><div class="d20"><b>${rolando ? "?" : d.d20}</b></div></div>
    <div class="dado-info">
      <div class="dado-titulo"><b>${esc(d.quem)}</b>${d.acao ? ` · ${esc(d.acao)} ·` : ""} testa <b>${esc(d.nome)}</b></div>
      <div class="dado-conta">${chips}<span class="op">=</span><span class="chip total"><small>Total</small><b>${d.total}</b></span>
        <span class="op">vs</span><span class="chip"><small>${esc(String(d.nomeDc))}</small><b>${d.dc}</b></span></div>
      ${faixas}
      <div class="dado-res">${icone} ${esc(d.res)}</div>
    </div></div>`;
}
// Faz o número do dado "girar" e depois revela o resultado
function animarDado(msg) {
  return new Promise(resolve => {
    const el = document.querySelector(`#m-${msg.id}`);
    const num = el && el.querySelector(".d20 b");
    if (!num) { E.rolando = null; return resolve(); }
    const log = $("#log");
    if (log) log.scrollTop = log.scrollHeight;
    const t0 = Date.now(), dur = 1300;
    const passo = () => {
      const t = Date.now() - t0;
      if (t >= dur) {
        num.textContent = msg.dado.d20;
        el.classList.remove("rolando");
        el.classList.add("revelado");
        // mostra onde o dado caiu na barrinha das faixas
        const fx = el.querySelector(".faixas-d100");
        const lados = msg.dado.sistema === "d100" ? 100 : 20;
        if (fx && !fx.querySelector(".marca")) fx.insertAdjacentHTML("beforeend", `<b class="marca" style="left:${((clamp(msg.dado.d20, 1, lados) - 0.5) / lados) * 100}%"></b>`);
        E.rolando = null;
        Efeitos.dado(el, ["desastre", "falha", "sucesso", "bom", "critico"].indexOf(classeResultado(msg.dado)));
        return setTimeout(resolve, 700); // um tempinho para ver o resultado
      }
      num.textContent = 1 + Math.floor(Math.random() * (msg.dado.sistema === "d100" ? 100 : 20));
      setTimeout(passo, 40 + (t / dur) * 140); // vai desacelerando
    };
    passo();
  });
}

function htmlMensagem(x) {
  const m = mundo();
  if (x.tipo === "narrador") {
    return `<div class="grupo-narr" id="m-${x.id}"><div class="segs">${htmlSegmentos(m, x.texto, x.texto === "…" ? null : x.id)}</div>
      ${x.imagem ? `<div class="img-wrap"><img src="${esc(x.imagem)}" alt="Ilustração da cena">${botaoEditarImg(`data-msg="${x.id}"`)}</div>` : ""}</div>`;
  }
  if (x.tipo === "jogador") {
    const p = m.personagens.find(y => y.id === x.autorId) || m.personagens.find(y => y.nome === x.autor);
    return `<div class="msg jogador" id="m-${x.id}">${botaoApagar(x.id)}<div class="falante">${p ? miniRetrato(p) : "🗡️"}<b>${esc(p ? p.nome : x.autor)}</b></div>
      <div class="texto">${esc(x.texto)}</div></div>`;
  }
  if (x.tipo === "dado" && x.dado) return htmlDado(x);
  const autor = { dado: "🎲 Dado", sistema: "📋 Mudanças" }[x.tipo];
  return `<div class="msg ${x.tipo}" id="m-${x.id}">${botaoApagar(x.id)}<div class="autor">${autor}</div><div class="texto">${esc(x.texto)}</div></div>`;
}

// ❤️ Animação quando um rastreador muda (ex.: a vida desce depois de um golpe).
// Guarda o último valor mostrado; se mudou, anima por DUR_ANIM ms. Como a tela é redesenhada várias vezes,
// a animação continua de onde estava (animation-delay negativo) em vez de recomeçar.
const DUR_ANIM = 1400;
function verMudancasRas(m, ficha) {
  E.rasVistos = E.rasVistos || {};
  E.rasAnim = E.rasAnim || {};
  E.fxDano = E.fxDano || [];
  const vida = rasVida(m);
  m.rastreadores.forEach(r => {
    const k = ficha.id + "|" + r.id, v = valRas(ficha, r), antes = E.rasVistos[k];
    E.rasVistos[k] = v;
    if (antes == null || antes === v || (E.tela !== "jogo" && E.tela !== "salaConvidado")) return;
    E.rasAnim[k] = { de: antes, delta: v - antes, t0: Date.now() };
    if (vida && r.id === vida.id && v < antes) E.fxDano.push({ id: ficha.id, n: antes - v });
  });
}
function animRas(k) {
  const a = E.rasAnim && E.rasAnim[k];
  if (!a) return null;
  const t = Date.now() - a.t0;
  if (t > DUR_ANIM) { delete E.rasAnim[k]; return null; }
  return { ...a, atraso: `animation-delay:${-t}ms;` };
}
// Classe do cartão de quem acabou de tomar dano (treme e pisca vermelho)
function classeDano(m, ficha) {
  verMudancasRas(m, ficha);
  const vida = rasVida(m), a = vida && animRas(ficha.id + "|" + vida.id);
  return a && a.delta < 0 ? `tomou-dano" style="${a.atraso}` : "";
}
function barrasRas(m, p, soVida) {
  const vida = rasVida(m);
  return m.rastreadores.filter(r => !soVida || (vida && r.id === vida.id)).map(r => {
    const v = valRas(p, r);
    const mx = maxRas(m, p, r);
    const temBarra = mx - r.min > 0 && mx - r.min <= 100;
    const porc = x => clamp(Math.round(((x - r.min) / (mx - r.min)) * 100), 0, 100);
    const pct = temBarra ? porc(v) : 0;
    const a = animRas(p.id + "|" + r.id);
    const flutua = a ? `<em class="flutua ${a.delta < 0 ? "neg" : "pos"}" style="${a.atraso}">${a.delta > 0 ? "+" : ""}${a.delta}</em>` : "";
    const rastro = a && temBarra && a.delta < 0 ? `<s class="rastro" style="--de:${porc(a.de)}%;--ate:${pct}%;${a.atraso}"></s>` : "";
    const barra = a && temBarra && a.delta > 0
      ? `<i class="cresce" style="--de:${porc(a.de)}%;--ate:${pct}%;width:${pct}%;${a.atraso}"></i>`
      : `<i style="width:${pct}%"></i>`;
    return `<div class="ras ${a ? (a.delta < 0 ? "caiu" : "subiu") : ""}"><span>${esc(r.nome)}</span>${flutua}<b>${v}${temBarra ? ` / ${mx}` : ""}</b></div>
      ${temBarra ? `<div class="barra">${rastro}${barra}</div>` : ""}`;
  }).join("");
}

// 👀 Onde o personagem está e o que acontece ao redor dele
const chaveArredores = (m, p) => {
  const ms = m.sessao.mensagens;
  return `${p.localId || ""}|${ms.length ? ms[ms.length - 1].id : ""}`;
};
function caixaArredores(m, p) {
  if (!p) return "";
  if (p.morto) return `<div class="arredores">💀 <b>${esc(p.nome)}</b> morreu. Escolha outro personagem em "Quem age".</div>`;
  const l = localDe(m, p);
  const a = p.arredores && p.arredores.chave === chaveArredores(m, p) ? p.arredores : null;
  const ao = a && a.texto ? esc(a.texto)
    : E.olhando === p.id ? `<span class="sub">⏳ olhando ao redor...</span>`
    : p.arredores && p.arredores.texto ? `<span class="sub">${esc(p.arredores.texto)}</span>` : "";
  return `<div class="arredores">
    <div>📍 <b>${l ? esc(l.nome) : "Local indefinido"}</b>${l && l.descricao ? ` — <span class="sub">${esc(corta(l.descricao, 170))}</span>` : ""}</div>
    ${ao ? `<div>👀 ${ao}</div>` : ""}</div>`;
}
// Pede para a IA (sem travar o jogo) um resumo curto do que o personagem ativo vê agora
function atualizarArredores() {
  const m = mundo();
  if (!m || E.tela !== "jogo" || E.trabalhando || E.olhando || !m.sessao.mensagens.length) return;
  const p = m.personagens[m.sessao.ativo];
  if (!p || p.novoNaAventura || p.morto || ehArena(m)) return;
  const chave = chaveArredores(m, p);
  if (p.arredores && p.arredores.chave === chave) return;
  const l = localDe(m, p);
  E.olhando = p.id;
  // Só troca a caixinha (sem redesenhar a tela, para não atrapalhar quem está digitando)
  const trocarCaixa = () => {
    const el = $(".arredores");
    if (el && E.tela === "jogo" && mundo() === m) el.outerHTML = caixaArredores(m, m.personagens[m.sessao.ativo]);
  };
  trocarCaixa();
  const instr = `${montarContexto(m, textoRecente(m) + "\n" + (l ? l.nome : ""), 3000)}

HISTÓRICO RECENTE:
${historico(m, 2500)}

${p.nome} está em: ${l ? `${l.nome} — ${corta(l.descricao, 300)}` : "(lugar não definido; deduza pelo histórico)"}

Em 1 ou 2 frases curtas, em português do Brasil, diga o que ${p.nome} vê e o que está acontecendo ao redor dele AGORA, neste lugar (quem está perto, o clima, o perigo ou a oportunidade do momento). Não decida nenhuma ação dele e não invente acontecimentos novos importantes. Responda só com as frases.`;
  Api.texto(instr)
    .then(t => { p.arredores = { chave, texto: linhas(t).join(" ").replace(/^["“]|["”]$/g, "") }; })
    .catch(e => { if (!e.cancelado) p.arredores = { chave, texto: "" }; })
    .finally(() => {
      E.olhando = null;
      Dados.salvar();
      trocarCaixa();
      setTimeout(atualizarArredores, 0); // se trocaram de personagem enquanto isso, olha o novo
    });
}

// ⭐ Nível, XP e pontos para distribuir
function blocoNivel(m, p, i) {
  const c = cfgCombate(m), nv = p.nivel || 1, xp = p.xp || 0, prox = nv * c.xpNivel;
  const pct = Math.min(100, Math.round((xp / prox) * 100));
  const pontos = p.pontos > 0
    ? `<div class="pontos">⭐ ${p.pontos} ponto(s) para distribuir:<div>${m.atributos.map(a => {
        const v = valAtr(p, a);
        return `<button class="mini" data-a="subirAtr" data-i="${i}" data-atr="${a.id}" ${v >= c.atrMax ? "disabled" : ""} title="Gastar 1 ponto (+1)">+1 ${esc(a.nome)} (${v})</button>`;
      }).join("")}</div></div>`
    : "";
  return `<div class="ras"><span>⭐ Nível ${nv}</span><b class="sub">${xp} / ${prox} XP</b></div>
    <div class="barra xp"><i style="width:${pct}%"></i></div>${pontos}`;
}

// ⚔️ Painel para o jogador escolher a reação ao ataque
function painelReacao(m, a, dis) {
  const nAtk = NIVEIS[a.nivelAtk];
  const op = (r, regra) => `<button data-a="reagir" data-r="${r}" ${dis}>${REACOES[r].icone} ${REACOES[r].nome}
    <small>teste de ${esc(nomeRef(m, refReacao(m, r)))} · ${regra}</small></button>`;
  const proximo = a.nivelAtk + 1 <= 4 ? NIVEIS[a.nivelAtk + 1] : "";
  return `<div class="reacao">
    <h3>⚔️ ${esc(a.atacante)} ataca ${esc(a.alvoNome)}!</h3>
    <p>O ataque teve resultado <b>${nAtk}</b> (dano ${a.dano}${a.nivelAtk === 3 ? " × 1,5" : ""}). Como ${esc(a.alvoNome)} reage?</p>
    <div class="opcoes-reacao">
      ${op("defender", `precisa de ${nAtk} ou melhor · toma metade do dano`)}
      ${op("esquivar", `precisa de ${proximo} ou melhor · não toma dano`)}
      ${a.nivelAtk < 4 ? op("contra", "precisa de EXTREMO · não toma dano e acerta o atacante") : ""}
      <button class="aba" data-a="reagir" data-r="nada" ${dis}>😣 Não reagir <small>toma o dano inteiro</small></button>
    </div></div>`;
}

// NPCs que já apareceram na aventura
function npcsNaHistoria(m) {
  const f = norm(m.sessao.mensagens.filter(x => x.tipo === "narrador" || x.tipo === "jogador").map(x => x.texto).join("\n"));
  return m.npcs.filter(n => n.nome && citado(f, n.nome));
}

function cardNpcs(m) {
  const lista = npcsNaHistoria(m);
  if (!lista.length) return "";
  // Começa fechada; abre quando o jogador clicar (e lembra enquanto o jogo estiver aberto)
  return `<details class="card npcs-cena" ${E.npcsAbertos ? "open" : ""}><summary><b>👥 NPCs da história (${lista.length})</b></summary>${lista.map(n => {
    const i = m.npcs.indexOf(n);
    const cls = n.revelado ? classeDano(m, n) : "";
    return `<div data-ficha="${n.id}" class="npc-mini ${n.morto ? "morto" : ""} ${cls}">
      <div class="falante">${miniRetrato(n)}<div class="npc-mini-nome"><b>${n.morto ? "💀 " : ""}${esc(n.nome)}</b><div class="sub">${esc(corta(n.papel, 60))}</div></div>
        <button class="mini aba" data-a="revelarNpc" data-i="${i}" title="${n.revelado ? "Esconder a ficha" : "Revelar a ficha para os jogadores"}">${n.revelado ? "🙈" : "👁️"}</button></div>
      ${n.revelado
        ? barrasRas(m, n) + `<div class="sub">${esc(m.atributos.map(a => `${a.nome} ${valAtr(n, a)}`).join(" · "))}</div>`
        : `<div class="sub oculta">📊 ficha oculta</div>`}
    </div>`;
  }).join("")}</details>`;
}

// ⚔️ Coluna da direita: inimigos que o personagem selecionado está enfrentando
// Quanto tempo a ficha de um inimigo derrotado ainda fica na tela (para ver o efeito de morte) antes de fechar
const FECHA_INIMIGO = 2600;
function ladoInimigos(m, p) {
  // Derrotados somem: só ficam um instante, fechando
  const lista = inimigosDe(m, p).filter(x => !x.morto || Date.now() - (x.mortoEm || 0) < FECHA_INIMIGO);
  if (!lista.length) return "";
  const vivos = lista.filter(x => !x.morto).length;
  lista.filter(x => x.morto).forEach(x => {
    // tira o cartão da tela quando o tempo acabar (sem redesenhar a tela toda)
    setTimeout(() => {
      const el = document.querySelector(`.card.inimigo[data-ficha="${x.id}"]`);
      if (!el) return;
      const lado = el.closest(".lado-inimigos");
      el.remove();
      if (lado && !lado.querySelector(".card.inimigo")) {
        lado.closest(".jogo")?.classList.remove("com-inimigos");
        lado.remove();
      }
    }, Math.max(0, FECHA_INIMIGO - (Date.now() - x.mortoEm)));
  });
  const cards = [...lista.filter(x => !x.morto), ...lista.filter(x => x.morto)].map(x => `<div data-ficha="${x.id}" class="card inimigo ${x.morto ? `morto fechando" style="animation-delay:${-(Date.now() - x.mortoEm)}ms` : classeDano(m, x)}">
    <div class="ini-topo"><span class="ini-icone">${x.morto ? "💀" : "⚔️"}</span>
      <div><b>${esc(x.nome)}</b><div class="sub">${esc(x.tipo)} · <span class="forca-${esc(norm(x.forca).replace(/[^a-z]/g, ""))}">${esc(x.forca)}</span></div></div></div>
    ${x.morto ? `<div class="sub">derrotado</div>` : barrasRas(m, x, true) + `<div class="sub ini-atr">${esc(m.atributos.map(a => `${a.nome.slice(0, 3)} ${valAtr(x, a)}`).join(" · "))}</div>`}
    ${x.descricao && !x.morto ? `<div class="sub ini-desc">${esc(x.descricao)}</div>` : ""}
  </div>`).join("");
  return `<aside class="lado-inimigos"><h4>⚔️ Inimigos <span class="sub">(${vivos} de pé)</span></h4>${cards}</aside>`;
}

// ⚔️ Arena: coluna da direita com os lutadores NPC (ficam até o fim, mortos aparecem com 💀)
function ladoLutadores(m) {
  const lista = m.npcs.filter(n => n.lutador);
  if (!lista.length) return "";
  const cards = lista.map(x => `<div data-ficha="${x.id}" class="card inimigo lutador ${x.morto ? "morto" : classeDano(m, x)} ${m.sessao.duelo && m.sessao.duelo.atual === x.id ? "vez" : ""}">
    <div class="ini-topo">${x.retrato ? `<img class="mini-retrato" src="${esc(x.retrato)}" alt="">` : `<span class="ini-icone">${x.morto ? "💀" : "🤖"}</span>`}
      <div><b>${x.morto ? "💀 " : ""}${esc(x.nome)}</b><div class="sub">${esc(corta(x.papel, 50))}</div></div></div>
    ${x.morto ? `<div class="sub">derrotado</div>` : barrasRas(m, x, true) + `<div class="sub ini-atr">${esc(m.atributos.map(a => `${a.nome.slice(0, 3)} ${valAtr(x, a)}`).join(" · "))}</div>`}
  </div>`).join("");
  return `<aside class="lado-inimigos"><h4>🤖 Lutadores NPC</h4>${cards}</aside>`;
}
// ⚔️ Arena: os controles embaixo do chat (começar, vez de quem, reação, vitória)
function controlesArena(m, dis) {
  const s = m.sessao, d = s.duelo, ataque = s.ataques && s.ataques[0];
  const pcs = m.personagens.filter(p => p.nome.trim()), npcs = m.npcs.filter(n => n.lutador && n.nome);
  const sala = caixaSala(m); // 🌐 (só aparece para o anfitrião)
  const listaLutadores = [...pcs.map(p => `${p.donoId ? "🌐" : "🧙"} ${esc(p.nome)}${p.donoId ? ` <span class="sub">(${esc(nomeDono(p, m))})</span>` : ""}`), ...npcs.map(n => `🤖 ${esc(n.nome)}`)].join(" · ");
  if (!d || !s.mensagens.length || (!d.ordem.length)) {
    // 🌐 Com sala online: sala de espera (todos montam o lutador e marcam "pronto")
    if (E.convidado || (E.sala && E.sala.mundoId === m.id)) return sala + painelEspera(m, dis);
    return `${sala}<div class="arena-inicio"><h3>⚔️ Arena pronta</h3>
      <p>Lutadores: ${listaLutadores || `<span class="sub">ninguém ainda</span>`}</p>
      <p class="sub">Cada lutador joga no seu turno, na ordem da iniciativa (d20 + agilidade). O último de pé vence. Todos têm os mesmos pontos de atributos e habilidades. Para colocar NPCs na luta, marque "⚔️ Lutador" na aba 🌍 Mundo → 🤖 Lutadores.</p>
      <button class="grande" data-a="comecarDuelo" ${dis}>⚔️ Começar o duelo</button></div>`;
  }
  const ordem = `<div class="ordem-duelo"><span class="sub">Rodada ${d.rodada} ·</span>${d.ordem.map(o => {
    const f = fichaLutador(m, o.id);
    return f ? `<span class="lutador-chip ${f.id === d.atual ? "vez" : ""} ${f.morto ? "morto" : ""}">${miniRetrato(f)}${f.morto ? "💀 " : ""}${esc(f.nome)}</span>` : "";
  }).join(`<i class="seta">›</i>`)}</div>`;
  if (d.fim) {
    return `${sala}${ordem}<div class="vitoria">🏆 <b>${esc(d.fim)}</b> ${d.fim === "ninguém" ? "— empate!" : "venceu o duelo!"}</div>
      ${E.convidado ? `<p class="sub">⏳ Esperando o anfitrião: revanche ou voltar para a sala de espera.</p>`
      : `<div class="acoes-principais">${E.sala && E.sala.mundoId === m.id ? `<button class="grande" data-a="voltarEspera" ${dis}>🏠 Voltar para a sala de espera</button>` : ""}
      <button class="${E.sala ? "aba" : "grande"}" data-a="revanche" ${dis}>🔁 Revanche${E.sala ? " (mesmos lutadores)" : ""}</button>
      <span class="espaco"></span><button class="aba" data-a="ilustrar" ${dis}>🖼️ Ilustrar</button></div>`}`;
  }
  if (ataque && ataque.nivelAtk != null) {
    const alvo = m.personagens.find(p => p.id === ataque.alvoId);
    return sala + ordem + (controlaPc(alvo) ? painelReacao(m, ataque, dis)
      : `<p class="esperando">⏳ <b>${esc(ataque.atacante)}</b> ataca <b>${esc(ataque.alvoNome)}</b>! Esperando ${esc(nomeDono(alvo, m))} escolher a reação...</p>`);
  }
  const vez = fichaLutador(m, d.atual);
  if (!vez || !m.personagens.includes(vez) || vez.morto || (ataque && ataque.nivelAtk == null)) {
    return sala + ordem + (E.trabalhando || E.convidado ? `<p class="sub">⏳ ${vez ? `vez de ${esc(vez.nome)}` : "o duelo continua"}...</p>`
      : `<button data-a="seguirCombate" ${dis}>▶ Continuar o duelo</button>`);
  }
  if (!controlaPc(vez)) {
    return `${sala}${ordem}<p class="esperando">⏳ Vez de <b>${esc(vez.nome)}</b>. Esperando ${esc(nomeDono(vez, m))} jogar...</p>`;
  }
  return `${sala}${ordem}<div class="vez-de">🎯 ${E.convidado ? "Sua vez! " : ""}Vez de <b>${esc(vez.nome)}</b> — o que ${esc(vez.nome)} faz?</div>
    <textarea id="acao" rows="3" placeholder="Ex.: Avanço contra ${esc((vivosDuelo(m).find(x => x !== vez) || {}).nome || "o rival")} e golpeio com a espada! (Enter envia)">${esc(E.rascunho)}</textarea>
    <div class="acoes-principais">
      <button data-a="agir" ${dis}>➤ Enviar ação</button>
      ${E.convidado ? "" : `<button class="ia" data-a="sugerirAcao" ${dis}>✨ Sugerir ação</button>
      <span class="espaco"></span>
      <button class="aba" data-a="ilustrar" ${dis}>🖼️ Ilustrar</button>`}
    </div>`;
}

function telaJogo(m) {
  // 🏠 Anfitrião com sala aberta e sem duelo acontecendo: a tela é o lobby
  if (!E.convidado && ehArena(m) && E.sala && E.sala.mundoId === m.id && !m.sessao.duelo) {
    return `<div class="card">${caixaSala(m)}${painelEspera(m, E.trabalhando ? "disabled" : "")}</div>`;
  }
  if (!m.personagens.length && !(ehArena(m) && m.npcs.filter(n => n.lutador).length >= 2)) {
    return `<div class="card"><p>Crie pelo menos um personagem antes de jogar.</p><button data-a="ir" data-t="personagens">🧙 Criar personagem</button></div>`;
  }
  const s = m.sessao;
  if (s.ativo >= m.personagens.length) s.ativo = 0;
  const dis = E.trabalhando ? "disabled" : "";

  const grupo = m.personagens.map((p, i) => `<div data-ficha="${p.id}" class="card ficha ${i === s.ativo ? "ativa" : ""} ${p.morto ? "morto" : ""} ${classeDano(m, p)}">
    ${p.morto ? `<div class="faixa-morto">💀 MORTO</div>` : ""}
    <div class="ficha-topo">${p.retrato ? `<img src="${esc(p.retrato)}" alt="">` : ""}<div><b>${esc(p.nome || "Sem nome")}</b><div class="sub">${esc(p.conceito)}</div></div></div>
    ${ehArena(m) ? `<div class="sub ini-atr">${esc(m.atributos.map(a => `${a.nome.slice(0, 3)} ${valAtr(p, a)}`).join(" · "))}</div>`
      : `<div class="local-ficha">📍 ${localDe(m, p) ? esc(localDe(m, p).nome) : `<span class="sub">local indefinido</span>`}</div>
    ${blocoNivel(m, p, i)}`}
    ${barrasRas(m, p, ehArena(m))}
    <div class="sub">🎒 ${esc(linhas(p.inventario).join(", ") || "inventário vazio")}</div></div>`).join("") + (ehArena(m) ? "" : cardNpcs(m));

  const sel = v => (E.teste === v ? "selected" : "");
  const opTeste = `<option value="auto" ${sel("auto")}>🤖 O mestre decide</option><option value="nenhum" ${sel("nenhum")}>Sem teste</option>
    <optgroup label="Habilidades">${m.habilidades.map(h => `<option value="h:${h.id}" ${sel("h:" + h.id)}>${esc(h.nome)}</option>`).join("")}</optgroup>
    <optgroup label="Atributos">${m.atributos.map(a => `<option value="a:${a.id}" ${sel("a:" + a.id)}>${esc(a.nome)}</option>`).join("")}</optgroup>`;
  const ativo = m.personagens[s.ativo];
  const ataque = s.ataques && s.ataques[0];
  const combateParado = (ataque && ataque.nivelAtk == null) || (!ataque && s.resultadosCombate && s.resultadosCombate.length);

  const controles = ehArena(m) ? controlesArena(m, dis)
    : s.mensagens.length === 0
    ? `<button class="grande" data-a="comecar" ${dis}>▶ Começar a aventura</button>`
    : ataque && ataque.nivelAtk != null ? painelReacao(m, ataque, dis)
    : combateParado ? `<p>⚔️ O combate ficou no meio.</p><button data-a="seguirCombate" ${dis}>▶ Continuar o combate</button>`
    : `${m.personagens.length > 1 ? `<div class="quem-age"><span class="sub">Quem age:</span>${m.personagens.map((p, i) =>
          `<button class="chip-pc ${i === s.ativo ? "ativo" : ""} ${p.morto ? "morto" : ""}" data-a="escolherAtivo" data-i="${i}" ${p.morto ? `title="${esc(p.nome)} morreu"` : ""}>${miniRetrato(p)}<span>${p.morto ? "💀 " : ""}${esc(p.nome || "Sem nome")}</span></button>`).join("")}</div>` : ""}
      ${caixaArredores(m, ativo)}
      <textarea id="acao" rows="3" placeholder="O que ${esc(ativo.nome || "o personagem")} faz ou fala? (Enter envia, Shift+Enter pula linha)">${esc(E.rascunho)}</textarea>
      <div class="acoes-principais">
        <button data-a="agir" ${dis}>➤ Enviar ação</button>
        <button class="ia" data-a="sugerirAcao" ${dis} title="A IA escreve uma ação ou fala com a personalidade do personagem (você pode editar antes de enviar)">✨ Sugerir ação</button>
        <span class="espaco"></span>
        <button class="aba" data-a="ilustrar" ${dis} title="A IA desenha a cena atual">🖼️ Ilustrar</button>
        <button class="aba" data-a="desfazer" ${dis} title="Desfazer a última jogada">↩ Desfazer</button>
      </div>
      <details class="opcoes" ${E.opcoesAbertas ? "open" : ""}>
        <summary>⚙️ Opções${E.teste !== "auto" ? ` <span class="tag-ia">🎲 teste: ${esc(E.teste === "nenhum" ? "sem teste" : nomeRef(m, E.teste))}</span>` : ""}</summary>
        <div class="grupos-opcoes">
          <div class="grupo-op"><h4>🎲 Teste da próxima ação</h4>
            <select id="teste">${opTeste}</select>
            <p class="sub">A dificuldade é sempre o mestre que decide.</p></div>
          <div class="grupo-op"><h4>🤖 O que a IA pode fazer</h4>
            ${m.personagens.length > 1 ? `<label class="check"><input type="checkbox" id="iaGrupo" ${m.iaGrupo !== false ? "checked" : ""}> Interpretar reações do resto do grupo</label>` : ""}
            <label class="check"><input type="checkbox" id="npcAuto" ${m.npcAuto !== false ? "checked" : ""}> Criar NPCs novos importantes</label></div>
          ${Efeitos.disponivel() ? `<div class="grupo-op"><h4>💥 Visual</h4>
            <label class="check"><input type="checkbox" id="efeitosFx" ${Efeitos.ligado() ? "checked" : ""}> Efeitos de anime (dado, golpes, nível)</label></div>` : ""}
          <div class="grupo-op"><h4>🛠️ Aventura</h4>
            <button class="perigo" data-a="recomecar" ${dis}>🔄 Recomeçar do zero</button></div>
        </div>
      </details>`;

  const lado = ehArena(m) ? ladoLutadores(m) : ladoInimigos(m, m.personagens[s.ativo]);
  const lay = lerLayout();
  return `<div class="jogo ${lado ? "com-inimigos" : ""}"><aside>${grupo}</aside><section>
    <div id="log" class="log" ${lay.log ? `style="max-height:${lay.log}px"` : ""}>${s.mensagens.map(htmlMensagem).join("") || `<p class="sub">A aventura ainda não começou.</p>`}</div>
    <div class="linha"><div id="status-jogo" class="sub">${E.trabalhando ? "⏳ " + esc(E.trabalhando) + "..." : ""}</div>
      ${E.trabalhando ? `<button class="perigo mini" data-a="cancelarIa">⛔ Cancelar</button>` : ""}</div>
    <div id="vagaImg"></div>
    <div class="puxador" title="Arraste para cima ou para baixo para mudar o tamanho · duplo clique volta ao normal"><span></span></div>
    <div class="card controles ${lay.ctrl ? "ajustada" : ""}" ${lay.ctrl ? `style="height:${lay.ctrl}px"` : ""}>${controles}</div></section>${lado}</div>`;
}

// ================= IA: montagem dos pedidos =================
function resumoMundo(m, excluir) {
  const L = [];
  const add = (k, r, n) => { if (k !== excluir && m[k]) L.push(`${r}: ${corta(m[k], n)}`); };
  add("nome", "Nome", 100); add("genero", "Gênero", 200); add("descricao", "Descrição", 900);
  add("historia", "História", 900); add("contexto", "Contexto atual", 700);
  if (m.npcs.length) L.push("NPCs: " + m.npcs.map(n => `${n.nome} (${n.papel})`).join("; "));
  if (m.locais && m.locais.length) L.push("Locais: " + m.locais.map(l => l.nome).filter(Boolean).join("; "));
  if (m.lore.length) L.push("Lorebook: " + m.lore.map(l => l.titulo).filter(Boolean).join("; "));
  if (m.itens.length) L.push("Itens importantes: " + m.itens.map(i => i.nome).filter(Boolean).join("; "));
  return L.join("\n") || "(nada ainda: invente livremente)";
}

function fichaPersonagem(m, p) {
  if (p.morto) return `- ${p.nome || "Sem nome"}: 💀 MORTO. Não age, não fala e não reage mais (o corpo pode ser citado).`;
  const habs = m.habilidades.filter(h => valHab(p, h) > 0).map(h => `${h.nome} +${valHab(p, h)}`).join(", ") || "nenhuma treinada";
  return `- ${p.nome || "Sem nome"} (nível ${p.nivel || 1}): ${p.conceito}. Aparência: ${corta(p.aparencia, 200)}. Personalidade e história: ${corta(p.historia, 450)}
  Atributos: ${m.atributos.map(a => `${a.nome} ${valAtr(p, a)}`).join(", ")}. Habilidades: ${habs}.
  ${m.rastreadores.map(r => `${r.nome}: ${valRas(p, r)}/${maxRas(m, p, r)}`).join(", ")}. Inventário: ${linhas(p.inventario).join(", ") || "vazio"}.`;
}

// Monta o "resumo do mundo" que vai para a IA, só com o que importa agora (cabe no limite da IA).
function montarContexto(m, foco, limite) {
  const f = norm(foco);
  const cita = s => { const n = norm(s); return n.length >= 3 && f.includes(n); };
  const pedacos = [];
  pedacos.push(`MUNDO: ${m.nome || "Sem nome"}${m.genero ? " (" + m.genero + ")" : ""}\n${corta(m.descricao, 800)}`);
  if (m.contexto) pedacos.push(`CONTEXTO ATUAL:\n${corta(m.contexto, 700)}`);
  if (m.personagens.length) pedacos.push(`PERSONAGENS DOS JOGADORES:\n${m.personagens.map(p => fichaPersonagem(m, p)).join("\n")}`);
  // 📍 Onde cada um está (descrição completa dos locais ocupados; os outros só se forem citados)
  const ocupados = (m.locais || []).filter(l => ehArena(m) || m.personagens.some(p => p.localId === l.id)); // arena: o único lugar sempre vai
  const citados = (m.locais || []).filter(l => !ocupados.includes(l) && l.nome && cita(l.nome)).slice(0, 3);
  if (ocupados.length || citados.length) {
    pedacos.push(`LOCAIS:\n${[
      ...ocupados.map(l => `- ${l.nome} (aqui estão: ${m.personagens.filter(p => p.localId === l.id).map(p => p.nome).join(", ")}): ${corta(l.descricao, 400)}${l.detalhes ? ` Detalhes (só o mestre sabe): ${corta(l.detalhes, 250)}` : ""}`),
      ...citados.map(l => `- ${l.nome}: ${corta(l.descricao, 250)}`),
    ].join("\n")}`);
  }
  const semLocal = m.personagens.filter(p => !localDe(m, p) && p.nome);
  if (semLocal.length && ocupados.length) pedacos.push(`Ainda sem local definido: ${semLocal.map(p => p.nome).join(", ")}.`);
  const lore = m.lore.filter(l => {
    const ch = String(l.chaves || "").split(",").map(x => x.trim());
    return ch.includes("*") || ch.some(c => cita(c)) || cita(l.titulo);
  }).slice(0, 6);
  if (lore.length) pedacos.push(`LOREBOOK (relevante agora):\n${lore.map(l => `- ${l.titulo}: ${corta(l.texto, 600)}`).join("\n")}`);
  if (m.npcs.length) {
    pedacos.push(`NPCs IMPORTANTES:\n${m.npcs.map(n => {
      const detalhar = cita(n.nome) || cita((n.nome || "").split(" ")[0]);
      if (n.morto) return `- ${n.nome} (${n.papel}): 💀 MORTO.`;
      return detalhar
        ? `- ${n.nome} (${n.papel}). Aparência: ${corta(n.aparencia, 250)}. Personalidade: ${corta(n.personalidade, 300)}.${n.notas ? " Segredos (só o mestre sabe): " + corta(n.notas, 250) : ""}
  Ficha (os jogadores não veem): ${statsTexto(m, n)}`
        : `- ${n.nome} (${n.papel})`;
    }).join("\n")}`);
  }
  // ⚔️ Inimigos genéricos da aventura (vão logo depois dos jogadores: são importantes na luta)
  const ini = m.sessao && m.sessao.inimigos ? m.sessao.inimigos : [];
  if (ini.length) {
    const v = rasVida(m);
    pedacos.splice(Math.min(pedacos.length, 3), 0, `INIMIGOS NA CENA (use EXATAMENTE estes nomes, inclusive nas marcações de ATAQUE):\n${ini.map(x => {
      const onde = (m.locais || []).find(l => l.id === x.localId);
      if (x.morto) return `- ${x.nome}: 💀 MORTO (não age mais)`;
      const vv = v ? valRas(x, v) : null, mx = v ? maxRas(m, x, v) : null;
      const estado = v ? (vv <= mx * 0.3 ? "muito ferido" : vv < mx ? "ferido" : "inteiro") : "";
      return `- ${x.nome} (${x.tipo}, ${x.forca}${onde ? `, em ${onde.nome}` : ""}): ${estado}${x.descricao ? `. ${x.descricao}` : ""}`;
    }).join("\n")}`);
  }
  const itens = m.itens.filter(i => cita(i.nome));
  if (itens.length) pedacos.push(`ITENS IMPORTANTES:\n${itens.map(i => `- ${i.nome}: ${corta(i.descricao, 300)}`).join("\n")}`);
  if (m.historia) pedacos.push(`HISTÓRIA DO MUNDO:\n${corta(m.historia, 700)}`);

  let out = "";
  for (const p of pedacos) {
    if ((out + p).length > limite) continue;
    out += (out ? "\n\n" : "") + p;
  }
  return out;
}

function historico(m, limite) {
  const out = [];
  let tam = 0;
  const ms = m.sessao.mensagens;
  const separado = grupoSeparado(m);
  for (let i = ms.length - 1; i >= 0; i--) {
    const x = ms[i];
    if (x.texto === "…") continue;
    const onde = x.localId && separado ? ` [em ${(m.locais.find(l => l.id === x.localId) || {}).nome || "?"}]` : "";
    const l = x.tipo === "narrador" ? `MESTRE${onde}: ${x.texto}`
      : x.tipo === "jogador" ? `${x.autor} (jogador)${onde}: ${x.texto}`
      : x.tipo === "dado" ? `DADO: ${x.texto.replace(/\n/g, " ")}`
      : `MUDANÇAS: ${x.texto.replace(/\n/g, "; ")}`;
    if (tam + l.length > limite) break;
    out.unshift(l);
    tam += l.length;
  }
  return out.join("\n\n");
}

const textoRecente = m => m.sessao.mensagens.slice(-4).map(x => x.texto).join("\n");

async function promptIngles(descricao, estilo) {
  const t = await Api.texto(`Convert the description below into ONE prompt for an AI image generator, in English. Max 50 words, comma-separated visual details only (subject, appearance, clothing, setting, lighting). No names, no full sentences, no quotes.${estilo ? `\nEnd the prompt with this art style: ${estilo}` : ""}

Description: ${descricao}

Reply with ONLY the prompt.`);
  const l = linhas(t).find(x => !/^(prompt|here)/i.test(x)) || t;
  return l.replace(/^["']|["']$/g, "").slice(0, 600);
}

// 🎨 O estilo das imagens do mundo é colocado pelo próprio jogo (não pela IA de texto):
// no COMEÇO (onde os geradores de imagem dão mais peso) e repetido no fim.
function comEstilo(m, conteudo) {
  const estilo = String(m.estiloImagem || "digital painting, detailed").trim().replace(/[.,;\s]+$/, "");
  const c = String(conteudo || "").trim().replace(/[.,;\s]+$/, "");
  return `${estilo}. ${c}. Art style: ${estilo}`;
}
// Prompt detalhado para retratos de NPCs e personagens
async function promptRetrato(m, obj) {
  const info = [
    obj.papel && `Role: ${obj.papel}`,
    obj.conceito && `Concept: ${obj.conceito}`,
    obj.aparencia && `Appearance: ${obj.aparencia}`,
    obj.personalidade && `Personality: ${corta(obj.personalidade, 300)}`,
    obj.historia && `Background: ${corta(obj.historia, 300)}`,
  ].filter(Boolean).join("\n");
  const mundoInfo = `${m.genero || ""}. ${corta(m.descricao, 300)}`.trim();
  const t = await Api.texto(`You write prompts for an AI image generator. Write ONE detailed prompt, in English, for a character portrait.

WORLD (use it for era, clothing and background): ${mundoInfo}

CHARACTER:
${info}

Rules:
- Comma-separated visual details, 50 to 75 words, the most important details first.
- Cover, in this order: gender and approximate age, ethnicity/skin tone, face and facial features, hair (color, length, style), eyes, body build, clothing (materials, colors, era-appropriate), accessories or weapons, facial expression that matches the personality, pose, "upper body portrait", background that fits the world, lighting.
- If the description does not say something, invent a detail that fits the character and the world. Never contradict the description.
- No names, no full sentences, no quotes.
- Do NOT write any art style, medium or rendering words (no "photorealistic", "realistic", "digital painting", "oil painting", "anime", "8k", "highly detailed" and so on): the art style of this world is added separately. Describe only WHAT is in the picture.

Reply with ONLY the prompt.`);
  const l = linhas(t).find(x => !/^(prompt|here)/i.test(x)) || t;
  return comEstilo(m, l.replace(/^["']|["']$/g, "").slice(0, 800));
}

// Prompt para a capa do mundo (como a capa de um livro de RPG, sem letras)
async function promptCapa(m) {
  const locais = (m.locais || []).slice(0, 4).map(l => `${l.nome}: ${corta(l.descricao, 120)}`).join("\n");
  const t = await Api.texto(`You write prompts for an AI image generator. Write ONE detailed prompt, in English, for the COVER ART of a tabletop RPG world (like the cover of an RPG sourcebook).

WORLD NAME (do not write it in the image): ${m.nome}
GENRE: ${m.genero || ""}
DESCRIPTION: ${corta(m.descricao, 600)}
CURRENT SITUATION: ${corta(m.contexto, 400)}
${locais ? `NOTABLE PLACES:\n${locais}\n` : ""}
Rules:
- Comma-separated visual details, 60 to 90 words, the most important first.
- An epic, iconic establishing shot that captures the soul of this world: a striking landscape or city, with one or two small figures or a symbolic element that hints at the main conflict.
- Cover: the main subject, the setting in detail (architecture, landscape, technology, vegetation, sky), atmosphere and mood, lighting and colors, "epic wide shot, cinematic composition, key art".
- If something is not described, invent details that fit the world.
- No names, no full sentences, no quotes, no text, no letters, no logo.
- Do NOT write any art style, medium or rendering words (no "photorealistic", "realistic", "digital painting", "oil painting", "anime", "8k", "highly detailed" and so on): the art style of this world is added separately. Describe only WHAT is in the picture.

Reply with ONLY the prompt.`);
  const l = linhas(t).find(x => !/^(prompt|here)/i.test(x)) || t;
  return comEstilo(m, l.replace(/^["']|["']$/g, "").slice(0, 800));
}
async function fazerCapa(m) {
  const prompt = await promptCapa(m);
  const url = await Api.imagem(prompt, { formato: "Landscape", rotulo: `🏰 Capa: ${m.nome || "mundo"}` });
  m.capa = url;
  m.capaPrompt = prompt;
  Dados.salvar();
}

// 🧍 Aparência FIXA de cada personagem, em inglês, para sair parecido em todas as cenas.
// Vem do prompt do retrato (o que gerou a imagem que o jogador conhece) + a aparência escrita.
// Fica guardada na ficha (x.visual) e só é refeita quando a aparência ou o retrato mudam.
const hashTexto = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };
function semEstilo(m, prompt) {
  const estilo = String(m.estiloImagem || "").trim().replace(/[.,;\s]+$/, "");
  let p = String(prompt || "").replace(/\.?\s*Art style:[\s\S]*$/i, "");
  if (estilo && p.startsWith(estilo)) p = p.slice(estilo.length).replace(/^[.,;\s]+/, "");
  return p;
}
async function visualDe(m, x) {
  const fonte = [
    x.retratoPrompt && `PORTRAIT PROMPT (most important, the player knows this look): ${semEstilo(m, x.retratoPrompt)}`,
    x.aparencia && `Appearance: ${x.aparencia}`,
    x.tipo && `Creature/enemy type: ${x.tipo}`,
    x.descricao && `Description: ${x.descricao}`,
    (x.conceito || x.papel) && `Role: ${x.conceito || x.papel}`,
  ].filter(Boolean).join("\n");
  if (!fonte) return "";
  const chave = hashTexto(fonte);
  if (x.visual && x.visual.chave === chave && x.visual.texto) return x.visual.texto;
  const t = await Api.texto(`Summarize how this character LOOKS, as a tag list for an AI image generator, in English.
- 20 to 35 words, comma-separated, most recognizable features first.
- Include: gender and approximate age (or creature type), skin tone, hair color and style, eye color, body build, distinctive marks (scars, tattoos, ears, horns, fur color), outfit with colors and materials, main weapon or item.
- Only facts from the text below (keep the exact colors). No names, no background, no pose, no lighting, no art style.

${corta(fonte, 1200)}

Reply with ONLY the tags.`);
  const texto = (linhas(t).find(l => !/^(tags|here|sure)/i.test(l)) || t).replace(/^["']|["']$/g, "").replace(/[.\s]+$/, "").slice(0, 300);
  x.visual = { chave, texto };
  return texto;
}

// Troca [A], [B]... pela aparência fixa de cada um. Se a IA esqueceu algum, ele entra no fim.
// (curto = só os traços mais marcantes, para a aparência não "engolir" a ação)
// A aparência entra na 1ª vez que a pessoa aparece; nas outras, só um apelido curto (ex.: "the red-haired woman").
const tagsVisual = v => String(v || "").split(",").map(s => s.trim()).filter(Boolean);
function trocarFiguras(texto, figuras, curto) {
  let t = texto;
  figuras.forEach(f => {
    const re = new RegExp("\\[\\s*" + f.letra + "\\s*\\]", "g");
    const tags = tagsVisual(f.visual);
    const desc = tags.length ? `(${(curto ? tags.slice(0, 6) : tags).join(", ")})` : f.nomeEn;
    const apelido = tags.length ? tags.slice(0, 2).join(" ") : f.nomeEn;
    let primeira = true;
    if (re.test(t)) t = t.replace(re, () => { const r = primeira ? desc : apelido; primeira = false; return r; });
    else t += `, ${desc}`;
  });
  return t.replace(/\[[A-Z]\]/g, "").replace(/\s{2,}/g, " ");
}
const listaFiguras = figuras => figuras.map(f => `[${f.letra}] = ${f.nome}${f.inimigo ? " (enemy)" : ""}${f.visual ? ` — looks: ${f.visual}` : ""}`).join("\n");

// Prompt detalhado para ilustrar uma cena (cenário + ação do momento)
// figuras: [{ letra, nome, visual, inimigo }] — quem aparece (a aparência é colocada pelo jogo, não pela IA)
async function promptCena(m, cena, acao, figuras, combate) {
  const mundoInfo = `${m.genero || ""}. ${corta(m.descricao, 300)}`.trim();
  if (combate) return promptBatalha(m, cena, acao, figuras, combate, mundoInfo);
  const t = await Api.texto(`You write prompts for an AI image generator. Write ONE prompt, in English, that illustrates the KEY MOMENT of this RPG scene.

WORLD (use it for era, architecture, technology, clothing): ${mundoInfo}
${acao ? `\nWHAT THE PLAYER JUST DID: ${corta(acao, 300)}\n` : ""}
SCENE (narration):
${corta(cena, 1000)}
${figuras.length ? `\nCHARACTERS (refer to them ONLY with their tag, like [A]; their looks will be inserted automatically, so do NOT describe hair, clothes or face):\n${listaFiguras(figuras)}\n` : ""}
Rules:
- Comma-separated, 40 to 70 words (not counting the tags), the most important first.
- Show EXACTLY what the narration describes right now; do not invent other events.
- Start with the action: who does what (e.g. "[A] kneeling beside a campfire, handing a map to [B]"), with each character's pose, expression and position in the frame (left, right, foreground).
- Then the SETTING (place, architecture or landscape, key objects, weather, time of day), lighting and colors, camera framing (e.g. "medium wide shot, cinematic composition").
- No names, no full sentences, no quotes, no text or letters in the image.
- Do NOT write any art style, medium or rendering words (no "photorealistic", "digital painting", "anime", "8k" and so on): the art style is added separately.

Reply with ONLY the prompt.`);
  const l = linhas(t).find(x => !/^(prompt|here)/i.test(x)) || t;
  return comEstilo(m, trocarFiguras(l.replace(/^["']|["']$/g, ""), figuras).slice(0, 1200));
}

// ⚔️ Prompt de BATALHA: um golpe congelado, os lutadores bem posicionados (esquerda × direita), arma e impacto claros
async function promptBatalha(m, cena, acao, figuras, combate, mundoInfo) {
  const t = await Api.texto(`You write prompts for an AI image generator. Write ONE prompt, in English, for an ACTION SHOT of the fight in this RPG scene.

WORLD (era, weapons, armor, technology): ${mundoInfo}
${combate.local ? `PLACE: ${corta(combate.local, 250)}\n` : ""}${acao ? `WHAT THE PLAYER JUST DID: ${corta(acao, 300)}\n` : ""}${combate.rolagens.length ? `DICE RESULTS (they decide if the blow lands, is blocked, dodged or misses):\n${combate.rolagens.join("\n")}\n` : ""}
SCENE (narration):
${corta(cena, 1000)}
${figuras.length ? `\nFIGHTERS (refer to them ONLY with their tag, like [A]; their looks will be inserted automatically, so do NOT describe hair, clothes or face):\n${listaFiguras(figuras)}\n` : ""}
Rules:
- Comma-separated, 40 to 70 words (not counting the tags), the most important first.
- The prompt MUST BEGIN with the attacker's tag and the attack of THIS TURN (e.g. "[A] slashing a curved sword at [B]..."). Use each tag once if possible.
- Spend most of the words on the action of this turn (the blow, the reaction, the impact). The setting gets only a few words at the end.
- EVERYONE IS IN MOTION: use strong action verbs (lunging, slashing, leaping, dodging, crashing, recoiling). Never write "standing", "posing", "facing the viewer" or "portrait".
- Show EXACTLY the moment the narration describes (same attacker, same target, same weapon, same outcome). Do not invent a different fight.
- Freeze ONE instant: e.g. "[A] swinging a longsword down at [B], [B] raising a round shield to block, sparks flying". Put the attacker on the left and the target on the right, facing each other.
- Pose and expression for each (lunging, staggering, gritted teeth, fierce eyes) and the weapon IN THEIR HANDS.
- Impact details: sparks, motion trail of the weapon, dust, flying cloth, magic energy; a little blood only if someone was wounded.
- Then the battleground in a few words, lighting, and camera: "dynamic angle, wide action shot, full body, cinematic composition".
- No names, no full sentences, no quotes, no text or letters, no UI.
- Do NOT write any art style, medium or rendering words: the art style is added separately.

Reply with ONLY the prompt.`);
  const l = linhas(t).find(x => !/^(prompt|here)/i.test(x)) || t;
  // ⚔️ Ordem que o gerador entende como LUTA: 1) "cena de luta" + o golpe (com apelidos curtos),
  // 2) a aparência de cada lutador, 3) o estilo, curto, no fim.
  const semPose = tagsVisual => tagsVisual.filter(s => !/portrait|upper body|close-?up|looking at|standing|posing|pose|headshot|background|lighting/i.test(s));
  let acaoP = l.replace(/^["']|["']$/g, "");
  const aparencias = [];
  figuras.forEach(f => {
    const tags = semPose(tagsVisual(f.visual));
    const apelido = tags.length ? `the ${tags.slice(0, 2).join(" ")}` : f.nomeEn;
    const re = new RegExp("\\[\\s*" + f.letra + "\\s*\\]", "g");
    acaoP = acaoP.replace(re, apelido);
    if (tags.length) aparencias.push(`${apelido}: ${tags.slice(0, 7).join(", ")}`);
  });
  acaoP = acaoP.replace(/\[[A-Z]\]/g, "").replace(/\s{2,}/g, " ").replace(/[.,;\s]+$/, "").slice(0, 700);
  const estilo = String(m.estiloImagem || "").trim().split(",").map(s => s.trim()).filter(Boolean).slice(0, 3).join(", ");
  return `epic fight scene, mid-combat, ${acaoP}, dynamic action shot, motion blur, full body, correct anatomy, weapons held in hands`
    + `${aparencias.length ? `. ${aparencias.join(". ")}` : ""}${estilo ? `. Style: ${estilo}` : ""}`;
}

// A cena é de LUTA? Só quando esta jogada teve ataque/reação nos dados, ou num duelo da arena.
function infoCombate(m, p, rolagensMsgs, acaoTexto) {
  const atk = rolagensMsgs.filter(x => /⚔️|🛡️|💨|ataca|defend|esquiv|contra-ata/i.test(`${x.texto || ""} ${(x.dado && x.dado.acao) || ""}`));
  const duelo = ehArena(m) && m.sessao.duelo && !m.sessao.duelo.fim;
  // a ação escrita pelo jogador é claramente um ataque?
  const atacou = /\b(ataco|ataca|golpeio|golpeia|acerto|corto|cravo|esfaqueio|apunhalo|atiro|disparo|soco|chuto|chuta|investo|avanco contra|arremesso|lanco .* (contra|em)|desfiro|brando|ergo .* contra|parto para cima)/.test(norm(acaoTexto || ""));
  if (!atk.length && !duelo && !atacou) return null;
  const l = p && localDe(m, p);
  return {
    local: l ? `${l.nome}: ${l.descricao || ""}` : "",
    rolagens: rolagensMsgs.map(x => x.dado).filter(Boolean).slice(-4)
      .map(d => `${d.quem}: ${d.nome}${d.acao ? ` (${d.acao})` : ""} → ${d.res}`),
  };
}

// Quem aparece na imagem: personagens e NPCs citados na narração (+ inimigos citados, se for luta). No máximo 3.
async function figurasDaCena(m, texto, quem, combate) {
  const f = norm(texto);
  const citado = nome => { const n = norm(nome || ""), p1 = norm(String(nome || "").split(" ")[0]); return !!n && (f.includes(n) || (p1.length >= 3 && f.includes(p1))); };
  let lista = [...m.personagens, ...m.npcs].filter(x => !x.morto || citado(x.nome)).filter(x => citado(x.nome));
  if (quem && !lista.includes(quem) && combate) lista.unshift(quem);
  if (quem && lista.includes(quem)) lista = [quem, ...lista.filter(x => x !== quem)]; // quem agiu primeiro
  if (combate && quem) {
    const vistos = new Set();
    inimigosDe(m, quem).filter(x => citado(x.nome) || citado(x.tipo)).forEach(x => {
      if (vistos.has(norm(x.tipo))) return; // um de cada tipo basta
      vistos.add(norm(x.tipo));
      lista.push(x);
    });
  }
  lista = lista.slice(0, 3);
  const figs = [];
  for (const x of lista) {
    let visual = "";
    try { visual = await visualDe(m, x); } catch {}
    figs.push({ letra: "ABC"[figs.length], nome: x.nome || x.tipo || "?", visual, inimigo: !!x.inimigo, nomeEn: x.tipo || "a figure" });
  }
  return figs;
}

// Marcações que o mestre escreve no fim: [Nome: Vida -2] [Nome: +item Corda] [Nome: -item Tocha]
const RE_MARC = /\[([^\]\[:]{1,40}):\s*([^\]\[]{1,60})\]/g;
const tirarMarcacoes = t => t.replace(RE_MARC, "").replace(/\n{3,}/g, "\n\n").trim();

function acharPersonagem(m, nome) {
  const n = norm(nome);
  return m.personagens.find(p => norm(p.nome) === n)
    || m.personagens.find(p => p.nome && (norm(p.nome).split(" ")[0] === n.split(" ")[0]));
}

function aplicarMarcacoes(m, t) {
  const mud = [];
  for (const mm of t.matchAll(RE_MARC)) {
    const p = acharPersonagem(m, mm[1]);
    if (!p) continue;
    const c = mm[2].trim();
    const it = c.match(/^([+-])\s*item\s+(.+)$/i);
    if (it) {
      const inv = linhas(p.inventario);
      const nomeItem = it[2].trim();
      if (it[1] === "+") { inv.push(nomeItem); mud.push(`🎒 ${p.nome} recebeu: ${nomeItem}`); }
      else {
        const alvo = norm(nomeItem);
        const idx = inv.findIndex(x => norm(x).includes(alvo) || alvo.includes(norm(x)));
        if (idx >= 0) { mud.push(`🎒 ${p.nome} perdeu: ${inv[idx]}`); inv.splice(idx, 1); }
      }
      p.inventario = inv.join("\n");
      continue;
    }
    const rs = c.match(/^(.+?)\s*([+-]\s*\d+)$/);
    if (rs) {
      const r = m.rastreadores.find(x => norm(x.nome) === norm(rs[1]));
      if (!r) continue;
      const antes = valRas(p, r);
      const depois = clamp(antes + parseInt(rs[2].replace(/\s/g, ""), 10), r.min, r.max);
      p.rastreadores[r.id] = depois;
      mud.push(`📊 ${p.nome}: ${r.nome} ${antes} → ${depois}`);
    }
  }
  return { texto: tirarMarcacoes(t), mudancas: mud };
}

function addMsg(m, msg) {
  const x = { id: Dados.novoId(), ...msg };
  m.sessao.mensagens.push(x);
  Dados.salvar();
  return x;
}

async function narrar(m, evento, extras = {}, ator = null, opcoes = {}) {
  // Quem pode ganhar caixinha própria: NPCs da lista e (se ligado) os outros personagens dos jogadores
  const npcsNomeados = m.npcs.filter(n => n.nome).map(n => n.nome);
  // Só reage quem está no mesmo lugar de quem age
  const outros = ator && m.iaGrupo !== false
    ? m.personagens.filter(p => p.id !== ator.id && p.nome && !p.morto && (!ator.localId || !p.localId || p.localId === ator.localId)) : [];
  const localAtor = ator ? localDe(m, ator) : null;
  const longe = ator && localAtor ? m.personagens.filter(p => p.id !== ator.id && p.localId && p.localId !== ator.localId) : [];
  const regraLocais = `- LOCAIS: ${localAtor ? `a cena acontece em ${localAtor.nome}, onde ${ator.nome} está.` : "a cena acontece onde o grupo está."}${longe.length
    ? ` ${longe.map(p => `${p.nome} está em ${(localDe(m, p) || {}).nome}`).join("; ")}: quem está em outro lugar NÃO vê, NÃO ouve e NÃO participa desta cena.` : ""}
- Quando alguém for para outro lugar, deixe claro na narração para onde foi e, ao chegar, descreva o lugar novo (como ele é e o que está acontecendo lá).
`;
  const marcaveis = [...npcsNomeados, ...outros.map(p => p.nome)];
  const exemploNome = npcsNomeados[0] || (outros[0] && outros[0].nome);

  const regraJogadores = outros.length
    ? `- NUNCA decida ações, falas ou sentimentos de ${ator.nome}: quem joga com ${ator.nome} é o jogador.
- Os outros personagens do grupo (${outros.map(p => p.nome).join(", ")}) PODEM reagir ao que ${ator.nome} fez ou disse, SE estiverem no mesmo lugar e fizer sentido: uma fala curta, uma expressão ou um pequeno gesto, fiel à personalidade e à história de cada um (veja as fichas). Nem todos precisam reagir. NUNCA decida ações importantes por eles (atacar, fugir, ir embora, usar ou entregar itens, gastar dinheiro): isso é escolha dos jogadores.`
    : `- NUNCA decida ações, falas ou sentimentos dos personagens dos jogadores (${nomesGrupo(m)}).`;

  const auto = m.npcAuto !== false;
  const regraMarcacao = marcaveis.length || auto
    ? `- Quando ${marcaveis.length ? `um destes falar ou agir: ${marcaveis.join(", ")}${auto ? " (ou um personagem novo importante)" : ""}` : "um personagem com nome falar ou agir"}, escreva numa linha própria a marcação [[Nome]] e depois o que ele faz e fala. Para voltar à narração, escreva [[Mestre]] numa linha própria. ${auto
      ? "Figurantes sem importância (multidão, gente que só passa) ficam na narração normal, SEM marcação."
      : "Figurantes (pessoas sem nome ou fora da lista) ficam na narração normal, SEM marcação."} Exemplo:
A porta range e o salão fica em silêncio.
[[${exemploNome || "Bruna"}]]
Ergue os olhos devagar. — Vocês de novo? O que querem desta vez?
[[Mestre]]
Do fundo da sala, um bêbado ri alto.
`
    : "";

  const vida = rasVida(m);
  const maxDano = vida ? Math.max(2, Math.round(escalaVida(m) * 0.4)) : 4;
  const regraCombate = ehArena(m) ? `- DUELO POR TURNOS: isto é uma luta na arena e cada lutador age só no SEU turno. Narre APENAS a ação e o resultado do evento acima. Os outros lutadores NÃO agem, NÃO atacam e NÃO decidem nada agora: no máximo reagem com uma expressão ou um grito. NÃO escreva marcações <<ATAQUE>>.
- Respeite exatamente os resultados de dados e de combate do evento. Ninguém foge da arena e ninguém é salvo por terceiros.
- Descreva a luta com impacto: golpes, cansaço, ferimentos, a arena reagindo (poeira, público, estrutura).
` : vida ? `- COMBATE: quando um NPC ou inimigo ATACAR um personagem dos jogadores (${nomesGrupo(m)}), narre só até o golpe estar vindo e PARE ali: não diga se acertou, nem o dano, nem como o personagem reage (as regras do jogo e o jogador resolvem isso). No fim da resposta, escreva uma linha assim para cada ataque (no máximo 3):
<<ATAQUE: Nome do atacante -> Nome do personagem atacado | habilidade usada | dano N>>
(N = dano se acertar em cheio, de 1 a ${maxDano}: soco 1, faca 2, espada ou flecha ${Math.max(2, Math.round(maxDano * 0.6))}, arma pesada ${maxDano}.)
- Quando o evento trouxer a RESOLUÇÃO DO COMBATE, siga exatamente aqueles resultados.
- Inimigos genéricos (lobos, bandidos, guardas sem nome...) são numerados: chame-os pelo nome da lista de INIMIGOS (ex.: Lobo 2). Quem está MORTO não age mais.
` : "";
  const instr = `${montarContexto(m, evento + "\n" + textoRecente(m), 6500)}

HISTÓRICO RECENTE:
${historico(m, 4000) || "(início da aventura)"}

${evento}

Você é o MESTRE DE JOGO deste RPG. Regras da sua resposta:
- Português do Brasil, de 1 a 3 parágrafos curtos.
- Respeite o resultado do teste: FRACASSO EXTREMO = dá muito errado, com uma consequência séria; FRACASSO = não consegue ou tem um custo; NORMAL = consegue; BOM = consegue bem, com alguma vantagem; EXTREMO = sucesso espetacular, além do esperado.
${regraCombate}${regraLocais}- Dê voz aos NPCs, com falas próprias, quando fizer sentido.
${regraJogadores}
- Termine com a situação em aberto, esperando o que os jogadores vão fazer.
${regraMarcacao}${auto ? `- Quando aparecer um personagem secundário NOVO que seja importante na cena (conversa com o grupo, ajuda, atrapalha ou enfrenta os jogadores, ex.: o atendente que serve o grupo no bar), dê a ele um nome que combine com o mundo e uma aparência e um jeito coerentes com o lugar.\n` : ""}- Deixe CLARO na narração quando alguém dos jogadores ou um NPC sofre dano, é curado, ganha ou gasta dinheiro, ou quando um jogador ganha, perde ou usa um item (as fichas são atualizadas a partir do que você narrar). Rastreadores deste jogo: ${m.rastreadores.map(r => r.nome).join(", ") || "nenhum"}.
- Respeite o estado atual das fichas, dos jogadores e dos NPCs (ex.: com pouca vida o personagem está muito ferido; sem dinheiro ele não consegue pagar; um NPC forte e treinado em luta é um adversário perigoso). Nunca revele os números da ficha de um NPC.
- Não escreva números de pontos nem placares; só narre.

NARRAÇÃO:`;
  const msg = addMsg(m, { tipo: "narrador", texto: "…", ...extras });
  render();
  let t;
  try {
    t = await Api.texto(instr, {
      onChunk: txt => {
        const el = document.querySelector(`#m-${msg.id} .segs`);
        if (!el) return;
        const limpo = tirarMarcacoes(txt.replace(RE_ATAQUE, "")).replace(/\[\[[^\]]*$/, "").replace(/<<(?:[^<>]|>(?!>))*>?$/, ""); // esconde marcação ainda incompleta
        el.innerHTML = htmlSegmentos(m, limpo || "…");
        const log = $("#log");
        log.scrollTop = log.scrollHeight;
      },
    });
  } catch (e) {
    m.sessao.mensagens = m.sessao.mensagens.filter(x => x !== msg);
    throw e;
  }
  // Ataques contra os jogadores vão para a fila (o jogador escolhe a reação depois)
  const ataques = lerAtaques(m, t);
  msg.texto = tirarMarcacoes(t.replace(RE_ATAQUE, "")) || "(o mestre ficou em silêncio; tente de novo)";
  if (ataques.length) m.sessao.ataques = [...(m.sessao.ataques || []), ...ataques];
  Dados.salvar();

  // Segundo passo: o "contador" lê a narração e atualiza as fichas
  E.trabalhando = "atualizando as fichas";
  render();
  let novos = [], viagens = [];
  try {
    const r = await contabilizar(m, msg.texto, { ...opcoes, vindo: ataques });
    novos = r.novos;
    viagens = r.viagens || [];
    if (r.mud.length) addMsg(m, { tipo: "sistema", texto: r.mud.join("\n") });
    if (ehArena(m)) { viagens = []; r.grupos = []; novos = []; } // na arena não tem viagem, inimigo novo nem NPC novo
    // ⚔️ Inimigos genéricos que apareceram (ficam no lugar da cena)
    const ativo = m.personagens[m.sessao.ativo];
    const lugar = extras.localId || (ator && ator.localId) || (ativo && ativo.localId) || "";
    const criadosIni = (r.grupos || []).slice(0, 3).flatMap(g => criarInimigos(m, g.tipo, g.qtd, g.forca, g.descricao, lugar));
    if (criadosIni.length) {
      addMsg(m, { tipo: "sistema", texto: `⚔️ Inimigos: ${criadosIni.map(x => x.nome).join(", ")}` });
      Efeitos.aviso(`⚔️ ${criadosIni.length} inimigo(s)!`);
    }
  } catch (e) {
    if (e.cancelado) return;
    addMsg(m, { tipo: "sistema", texto: "⚠️ Não consegui atualizar as fichas nesta jogada (" + e.message + ")." });
  }

  // 📍 Quem mudou de lugar (lugares que não existem no mundo são criados e salvos)
  const criados = {};
  for (const v of viagens.slice(0, 4)) {
    let l = acharLocal(m, v.lugar) || criados[norm(v.lugar)];
    if (!l) {
      E.trabalhando = `criando o local ${v.lugar}`;
      render();
      try {
        l = await criarLocalAuto(m, v.lugar, msg.texto);
        criados[norm(v.lugar)] = l;
        addMsg(m, { tipo: "sistema", texto: `🗺️ Novo local no mundo: ${l.nome}` });
        Efeitos.aviso(`🗺️ Novo local: ${l.nome}`);
      } catch (e) {
        if (e.cancelado) return;
        continue;
      }
    }
    if (v.pc.localId !== l.id) {
      v.pc.localId = l.id;
      addMsg(m, { tipo: "sistema", texto: `📍 ${v.pc.nome} agora está em: ${l.nome}` });
    }
  }
  if (viagens.length) { limparInimigos(m); Dados.salvar(); }

  // Terceiro passo (só quando aparece alguém novo e importante): cria o NPC com ficha
  if (m.npcAuto === false || ehArena(m)) return;
  // Nomes marcados com [[Nome]] que ainda não são NPCs também viram candidatos
  for (const mm of msg.texto.matchAll(/\[\[([^\[\]]{1,40})\]\]/g)) {
    const nome = mm[1].trim();
    if (resolverFalante(m, nome).figurante) novos.push({ nome, quem: "" });
  }
  const vistos = new Set();
  novos = novos.filter(c => {
    const k = norm(c.nome);
    if (!k || k.length < 2 || vistos.has(k) || !resolverFalante(m, c.nome).figurante || acharInimigo(m, c.nome, false)) return false;
    vistos.add(k);
    return true;
  }).slice(0, 2);
  for (const c of novos) {
    E.trabalhando = `criando o NPC ${c.nome}`;
    render();
    try {
      const n = await criarNpcAuto(m, c, msg.texto);
      addMsg(m, { tipo: "sistema", texto: `🆕 Novo NPC: ${n.nome}${n.papel ? " — " + n.papel : ""}` });
      Efeitos.aviso(`🆕 Novo NPC: ${n.nome}`);
      retratoAuto(m, n);
    } catch (e) {
      if (e.cancelado) return;
    }
  }
}

// Cria a ficha completa de um NPC que apareceu na aventura
async function criarNpcAuto(m, cand, narracao) {
  const instr = `Você está ajudando o mestre de um RPG. Um personagem secundário acabou de aparecer na aventura e vai virar um NPC com ficha.

O MUNDO:
${resumoMundo(m)}

CENA EM QUE ELE APARECEU:
${corta(textoSemFalas(narracao), 1500)}

NPC: ${cand.nome}${cand.quem ? ` (${cand.quem})` : ""}

Crie a ficha dele, coerente com o mundo, com o lugar e com a cena (não contradiga o que a cena mostrou). A aparência deve ser concreta e visual (idade, corpo, rosto, cabelo, roupas típicas deste mundo e da profissão dele). A ficha deve combinar com quem ele é (ex.: um atendente de bar é comum em luta, mas bom em perceber as pessoas; um guarda veterano luta bem). Português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
PAPEL: uma linha
APARÊNCIA: 2 frases
PERSONALIDADE: 1 a 2 frases, incluindo o jeito de falar
SEGREDOS: 1 frase (algo que só o mestre sabe)
${formatoStats(m)}`;
  const r = lerCampos(await Api.texto(instr), ["papel", "aparencia", "personalidade", "segredos", "atributos", "habilidades", "rastreadores"]);
  const n = {
    ...Dados.novoItem("npcs", m), nome: cand.nome.replace(/["*]/g, "").trim(),
    papel: r.papel || cand.quem || "", aparencia: r.aparencia || "", personalidade: r.personalidade || "", notas: r.segredos || "", auto: true,
  };
  aplicarStats(m, n, [r.atributos, r.habilidades, r.rastreadores].filter(Boolean).join("\n"));
  m.npcs.push(n);
  Dados.salvar();
  return n;
}

// Cria um local que apareceu na aventura e não estava no mundo
async function criarLocalAuto(m, nome, narracao) {
  const instr = `Você está ajudando o mestre de um RPG. Os personagens chegaram a um lugar que ainda não existia na lista de locais do mundo, e ele vai ser salvo.

O MUNDO:
${resumoMundo(m)}

CENA EM QUE O LUGAR APARECEU:
${corta(textoSemFalas(narracao), 1500)}

LOCAL: ${nome}

Descreva este local, coerente com o mundo e com a cena (não contradiga o que a cena mostrou). Português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
DESCRIÇÃO: 2 a 3 frases visuais (como é, o que se vê, sons, cheiros)
DETALHES: 1 a 2 frases: quem costuma estar lá, perigos e segredos`;
  const r = lerCampos(await Api.texto(instr), ["descricao", "detalhes"]);
  const l = { ...Dados.novoItem("locais", m), nome: nome.replace(/["*]/g, "").trim(), descricao: r.descricao || "", detalhes: r.detalhes || "", auto: true };
  m.locais.push(l);
  Dados.salvar();
  return l;
}

// Gera o retrato do NPC novo "por trás", sem travar o jogo
function retratoAuto(m, n) {
  if (!n.aparencia || n.fotoEnviada) return; // foto enviada pela pessoa nunca é trocada sozinha
  promptRetrato(m, n)
    .then(p => Api.imagem(p, { formato: "Portrait", rotulo: `🖼️ Retrato: ${n.nome}` }).then(url => {
      if (n.fotoEnviada) return; // a pessoa enviou uma foto enquanto a IA desenhava
      n.retrato = url;
      n.retratoPrompt = p;
      Dados.salvar();
      if (!E.trabalhando) render();
    }))
    .catch(() => {}); // sem retrato não tem problema: dá para gerar depois no editor
}

// Lê a narração e devolve o que mudou nos rastreadores e inventários (já aplicando nas fichas)
async function contabilizar(m, narracao, opcoes = {}) {
  const f = norm(textoSemFalas(narracao));
  const npcsCena = m.npcs.filter(n => n.nome && citado(f, n.nome)).slice(0, 6);
  const auto = m.npcAuto !== false;
  const estado = m.personagens.map(p =>
    `- ${p.nome || "Sem nome"}: ${m.rastreadores.map(r => `${r.nome} ${valRas(p, r)}`).join(", ")}; inventário: ${linhas(p.inventario).join(", ") || "vazio"}; local: ${localDe(m, p) ? localDe(m, p).nome : "AINDA NÃO DEFINIDO"}`).join("\n");
  const nomesLocais = (m.locais || []).map(l => l.nome).filter(Boolean);
  const vivos = inimigos(m).filter(x => !x.morto);
  const estadoNpcs = [...npcsCena.filter(n => !n.morto), ...vivos].map(n => `- ${n.nome}${n.inimigo ? ` (inimigo: ${n.tipo})` : ""}: ${m.rastreadores.map(r => `${r.nome} ${valRas(n, r)}`).join(", ")}`).join("\n");
  const conhecidos = [...m.personagens, ...m.npcs].map(x => x.nome).filter(Boolean);
  const instr = `Você é o contador de regras de um RPG. Leia a NARRAÇÃO e descubra o que mudou para os personagens.

PERSONAGENS DOS JOGADORES E ESTADO ATUAL:
${estado}
${estadoNpcs ? `\nNPCs NA CENA E ESTADO ATUAL:\n${estadoNpcs}\n` : ""}
RASTREADORES (mínimo a máximo): ${m.rastreadores.map(r => rasVida(m) && r.id === rasVida(m).id && atrCon(m)
    ? `${r.nome} (${r.min} a cerca de ${escalaVida(m)}, muda de pessoa para pessoa)` : `${r.nome} (${r.min} a ${r.max})`).join(", ") || "nenhum"}

NARRAÇÃO:
${corta(textoSemFalas(narracao), 3000)}

Regras:
- Só registre o que a narração diz claramente que ACONTECEU: dano sofrido, cura, dinheiro ganho ou gasto (jogadores e NPCs listados acima); item pego, recebido, perdido, gasto ou entregue (só jogadores). Ameaças, planos e possibilidades NÃO contam.
- Escolha números proporcionais ao máximo de cada rastreador (ex.: com Vida máxima 10: arranhão 1, golpe 2 a 3, ferimento grave 4 a 6). Se a narração disser um valor exato (ex.: 15 moedas), use esse valor.
- Use exatamente os nomes dos personagens e dos rastreadores acima.${opcoes.jaAplicado ? `
- IMPORTANTE: o dano dos ATAQUES desta cena JÁ foi aplicado pelas regras do jogo. NÃO registre de novo perda de ${rasVida(m) ? rasVida(m).nome : "vida"} causada por esses ataques.` : ""}
- Ataques que ainda estão vindo (marcados com <<ATAQUE ...>>) NÃO contam: ainda não aconteceram.${opcoes.vindo && opcoes.vindo.length ? `
- IMPORTANTE: estes ataques foram só ANUNCIADOS e o jogo vai resolver com dados depois (o alvo ainda pode se defender ou esquivar): ${opcoes.vindo.map(a => `${a.atacante} contra ${a.alvoNome}`).join("; ")}. NÃO registre nenhum dano deles agora.` : ""}
- LOCAL (só jogadores): quando a narração mostra que um jogador CHEGOU a outro lugar, registre o lugar novo. Se o local dele está "AINDA NÃO DEFINIDO", registre onde ele está agora. Se for um destes locais conhecidos, use exatamente o nome: ${nomesLocais.join(", ") || "nenhum"}. Se for um lugar novo, dê um nome curto que combine com o mundo (ex.: Floresta dos Sussurros). Só planejar ir, ou olhar de longe, NÃO conta.
- INIMIGO: quando a narração mostra inimigos GENÉRICOS, sem nome próprio, que vão lutar contra os jogadores ou os ameaçam agora (ex.: 3 lobos, 2 bandidos, um urso, guardas sem nome), registre o grupo com a quantidade e a força (fraco = animal pequeno ou capanga; médio = lobo, soldado; forte = urso, guerreiro veterano; chefe = monstro grande ou líder). NÃO registre de novo quem já está na lista: ${vivos.map(x => x.nome).join(", ") || "nenhum"}. Pessoas com nome próprio NÃO são inimigos genéricos.
- Dano em inimigos: use o nome exato (ex.: Lobo 2). Se a narração não diz qual, escolha o primeiro vivo daquele tipo.
- XP (só jogadores): dê XP quando um jogador VENCE um inimigo (10 a 30), supera um desafio ou perigo importante (10 a 25), resolve um problema ou descobre algo importante (5 a 15). Ações comuns, conversas simples e fracassos NÃO dão XP.${auto ? `
- NPC NOVO: se a narração apresenta um personagem secundário que conversa com o grupo, ajuda, atrapalha, enfrenta os jogadores ou claramente vai voltar a aparecer (ex.: o atendente do bar que serve o grupo, o guarda que barra a porta), e ele NÃO é um destes conhecidos: ${conhecidos.join(", ") || "nenhum"}, registre-o. Se a narração não diz o nome dele, invente um nome que combine com o mundo. NÃO registre multidões, figurantes que só passam nem animais comuns. No máximo 2.` : ""}

Responda uma coisa por linha, somente nestes formatos:
Nome | Nome do rastreador | +N ou -N
Nome do jogador | +item | nome do item
Nome do jogador | -item | nome do item
Nome do jogador | XP | +N
Nome do jogador | LOCAL | nome do lugar
INIMIGO | tipo no singular | quantidade | força (fraco, médio, forte ou chefe) | descrição curta${auto ? `
NOVO | Nome do NPC | quem ele é, em poucas palavras` : ""}
Se nada mudou, responda somente: NADA`;
  const t = await Api.texto(instr);
  const mud = [], novos = [], viagens = [], grupos = [];
  for (const l of linhas(t)) {
    const partes = l.replace(/^[-*•\s]+/, "").replace(/\*/g, "").split("|").map(x => x.trim());
    if (partes.length >= 3 && norm(partes[0]) === "inimigo") {
      grupos.push({ tipo: partes[1], qtd: partes[2], forca: partes[3] || "medio", descricao: partes.slice(4).join(" ") });
      continue;
    }
    if (auto && partes.length >= 2 && norm(partes[0]) === "novo") {
      novos.push({ nome: partes[1], quem: partes.slice(2).join(" ") });
      continue;
    }
    if (partes.length < 3) continue;
    const pc = acharPersonagem(m, partes[0]);
    const npc = pc ? null : npcsCena.find(n => norm(n.nome) === norm(partes[0]))
      || npcsCena.find(n => resolverFalante(m, partes[0]).npc === n)
      || acharInimigo(m, partes[0]);
    const p = pc || npc;
    if (!p || p.morto) continue; // 💀 quem morreu não muda mais
    const tipo = norm(partes[1]).replace(/\s/g, "");
    if (pc && tipo === "local") {
      const lugar = partes.slice(2).join(" ").replace(/["*]/g, "").trim();
      if (lugar && !/^(nada|nenhum|-)$/.test(norm(lugar))) viagens.push({ pc, lugar });
      continue;
    }
    if (pc && tipo === "xp") {
      const n = parseInt(partes[2].replace(/\s/g, ""), 10);
      if (Number.isFinite(n) && n > 0 && !ehArena(m)) mud.push(...ganharXp(m, pc, Math.min(n, 100))); // arena: sem XP (todos iguais)
      continue;
    }
    if (npc) {
      // NPC: só rastreadores. Se a ficha estiver oculta, não mostra os números.
      const r = m.rastreadores.find(x => norm(x.nome) === norm(partes[1]));
      const n = parseInt(partes[2].replace(/\s/g, ""), 10);
      if (!r || !Number.isFinite(n) || n === 0) continue;
      garantirFicha(npc);
      const antes = valRas(npc, r), depois = clamp(antes + n, r.min, maxRas(m, npc, r));
      if (depois === antes) continue;
      npc.rastreadores[r.id] = depois;
      mud.push(npc.revelado
        ? `${depois < antes ? "🔻" : "🔺"} ${npc.nome}: ${r.nome} ${antes} → ${depois}`
        : `${depois < antes ? "🔻" : "🔺"} ${npc.nome}: ${r.nome} ${depois < antes ? "diminuiu" : "aumentou"}`);
      continue;
    }
    if (tipo === "+item" || tipo === "-item") {
      const inv = linhas(p.inventario);
      const nomeItem = partes.slice(2).join(" ").trim();
      if (!nomeItem) continue;
      if (tipo === "+item") { inv.push(nomeItem); mud.push(`🎒 ${p.nome} recebeu: ${nomeItem}`); }
      else {
        const alvo = norm(nomeItem);
        const idx = inv.findIndex(x => norm(x).includes(alvo) || alvo.includes(norm(x)));
        if (idx < 0) continue;
        mud.push(`🎒 ${p.nome} perdeu: ${inv[idx]}`);
        inv.splice(idx, 1);
      }
      p.inventario = inv.join("\n");
      continue;
    }
    const r = m.rastreadores.find(x => norm(x.nome) === norm(partes[1]));
    const n = parseInt(partes[2].replace(/\s/g, ""), 10);
    if (!r || !Number.isFinite(n) || n === 0) continue;
    const antes = valRas(p, r);
    const depois = clamp(antes + n, r.min, maxRas(m, p, r));
    if (depois === antes) continue;
    p.rastreadores[r.id] = depois;
    mud.push(`${depois < antes ? "🔻" : "🔺"} ${p.nome}: ${r.nome} ${antes} → ${depois}`);
  }
  Dados.salvar();
  return { mud, novos, viagens, grupos };
}

// Guarda vida/ouro/itens (e os NPCs) antes de uma jogada, para o "Desfazer" poder voltar
const fotoFichas = m => ({
  pcs: m.personagens.map(p => ({ id: p.id, morto: !!p.morto, rastreadores: { ...p.rastreadores }, inventario: p.inventario,
    atributos: { ...p.atributos }, nivel: p.nivel || 1, xp: p.xp || 0, pontos: p.pontos || 0, localId: p.localId || "" })),
  npcs: m.npcs.map(n => ({ id: n.id, morto: !!n.morto, rastreadores: { ...(n.rastreadores || {}) } })),
  locais: (m.locais || []).map(l => l.id),
  inimigos: JSON.parse(JSON.stringify(m.sessao.inimigos || [])),
});
function restaurarFichas(m, foto) {
  const pcs = Array.isArray(foto) ? foto : foto.pcs || []; // jogadas antigas guardavam só a lista
  pcs.forEach(f => {
    const p = m.personagens.find(x => x.id === f.id);
    if (p) {
      p.rastreadores = { ...f.rastreadores };
      p.inventario = f.inventario;
      if (f.atributos) Object.assign(p, { atributos: { ...f.atributos }, nivel: f.nivel, xp: f.xp, pontos: f.pontos });
      if (f.localId !== undefined) p.localId = f.localId;
      if (f.morto !== undefined) p.morto = f.morto; // desfazer pode "desmorrer"
    }
  });
  if (!Array.isArray(foto) && foto.locais) {
    const ids = new Set(foto.locais);
    m.locais = m.locais.filter(l => !l.auto || ids.has(l.id)); // tira os locais que a IA criou depois
  }
  if (!Array.isArray(foto) && foto.npcs) {
    const ids = new Set(foto.npcs.map(x => x.id));
    m.npcs = m.npcs.filter(n => !n.auto || ids.has(n.id)); // tira os NPCs que a IA criou depois
    foto.npcs.forEach(f => {
      const n = m.npcs.find(x => x.id === f.id);
      if (n) { n.rastreadores = { ...f.rastreadores }; if (f.morto !== undefined) n.morto = f.morto; }
    });
  }
  if (!Array.isArray(foto) && foto.inimigos) m.sessao.inimigos = JSON.parse(JSON.stringify(foto.inimigos));
}

// A IA decide se precisa de teste, qual, a dificuldade e (se for ataque) o alvo, o dano e a reação do alvo.
// refFixo: o jogador já escolheu qual teste fazer; a IA só decide o resto.
async function decidirTeste(m, p, acao, refFixo) {
  const v = rasVida(m);
  const maxDano = v ? Math.max(2, Math.round(escalaVida(m) * 0.4)) : 4;
  const instr = `${montarContexto(m, acao + "\n" + textoRecente(m), 3500)}

HISTÓRICO RECENTE:
${historico(m, 1500)}

Você é o mestre de um RPG. ${p.nome} tenta fazer isto: "${acao}"

${refFixo
    ? `O jogador escolheu fazer um teste de ${nomeRef(m, refFixo)}. Decida a dificuldade.`
    : `Essa ação precisa de um teste de dados? Ações simples, conversas comuns e coisas sem risco NÃO precisam. Ações arriscadas, difíceis ou contra alguém precisam.`}
Habilidades: ${m.habilidades.map(h => h.nome).join(", ")}
Atributos: ${m.atributos.map(a => a.nome).join(", ")}
Dificuldades (pense no quanto a tarefa é difícil para uma pessoa comum e na força do adversário):
- Normal: a maioria dos testes; basta um resultado NORMAL no dado.
- Difícil: tarefa complicada ou adversário forte; precisa de um resultado BOM.
- Muito difícil: quase impossível ou adversário muito superior; precisa de um resultado EXTREMO.
(Coisas fáceis não precisam de teste.)

Se a ação for um ATAQUE contra alguém, a dificuldade é SEMPRE Normal (escreva Normal; a força do adversário já entra pela reação dele). Diga também: o alvo; o dano se acertar em cheio (de 1 a ${maxDano}: soco 1, faca 2, espada ou flecha ${Math.max(2, Math.round(maxDano * 0.6))}, arma pesada ${maxDano}); e como o alvo reage, de acordo com quem ele é e a situação (Defender, Esquivar, Contra-atacar ou Nenhuma; alguém pego de surpresa, preso ou indefeso não reage).

Responda com UMA linha só, num destes formatos:
${refFixo ? "" : "TESTE: nenhum\n"}TESTE: <habilidade ou atributo> | <dificuldade>
TESTE: <habilidade ou atributo> | <dificuldade> | ATAQUE: <nome do alvo> | DANO: <N> | REAÇÃO: <Defender, Esquivar, Contra-atacar ou Nenhuma>`;
  const t = await Api.texto(instr, { startWith: "TESTE:", stopSequences: ["\n"] });
  const linha = t.replace(/\*/g, "").replace(/^\s*TESTE:\s*/i, "").split("\n")[0];
  const partes = linha.split("|").map(x => x.trim());
  const nome = norm(partes[0]);
  if (!refFixo && (!nome || nome.startsWith("nenhum"))) return null;
  const ref = refFixo || refPorNome(m, partes[0]);
  if (!ref) return null;
  const d = norm(partes[1] || "");
  const dc = (d.includes("muito") || d.includes("extremo")) ? 20 : d.includes("dificil") ? 16 : 12; // (fácil/médio/normal = Normal)
  const campo = k => { const x = partes.find(s => norm(s).startsWith(k)); return x ? x.replace(/^[^:]*:\s*/, "").trim() : ""; };
  let alvo = campo("ataque");
  alvo = alvo && !/^(nenhum|ninguem|-)/.test(norm(alvo)) ? alvo : null;
  const reac = norm(campo("reac"));
  return {
    // ⚔️ Ataque não tem dificuldade da IA: é sempre Normal (quem decide o resultado é o dado e a reação do alvo)
    ref, dc: alvo ? 12 : dc,
    alvo,
    dano: parseInt(campo("dano"), 10),
    reacao: reac.startsWith("def") ? "defender" : reac.startsWith("esq") ? "esquivar" : reac.startsWith("contra") ? "contra" : null,
  };
}

// O jogador atacou alguém: resolve a reação do alvo e o dano
async function ataqueDoJogador(m, p, r, teste) {
  const alvo = quemE(m, teste.alvo);
  if (alvo.pc && alvo.ficha.id === p.id) return "";
  if (alvo.ficha && alvo.ficha.morto) return `${alvo.nome} já está morto.`;
  // Arena: jogador contra jogador → quem foi atacado escolhe a própria reação (vai para a fila)
  if (ehArena(m) && alvo.pc && r.nivel >= 2) {
    m.sessao.ataques = [...(m.sessao.ataques || []), { atacante: p.nome, alvoId: alvo.ficha.id, alvoNome: alvo.nome, ref: teste.ref, dano: danoBase(m, teste.dano), nivelAtk: r.nivel }];
    return `${p.nome} ataca ${alvo.nome} (resultado ${NIVEIS[r.nivel]}). ${alvo.nome} AINDA VAI REAGIR: narre só até o golpe estar chegando, sem dizer se acertou.`;
  }
  if (r.nivel < 2) {
    addMsg(m, { tipo: "sistema", texto: `💨 ${p.nome} errou o ataque contra ${alvo.nome}.` });
    return `${p.nome} ERROU o ataque contra ${alvo.nome}.`;
  }
  return resolverAtaque(m, {
    atk: { nome: p.nome, ficha: p, pc: true }, alvo,
    nivelAtk: r.nivel, dano: danoBase(m, teste.dano), reacao: teste.reacao,
  });
}

// Resolve os ataques contra os jogadores que estão na fila. Para quando precisa que o jogador escolha a reação.
async function continuarCombate(m) {
  const s = m.sessao;
  for (let voltas = 0; voltas < 4; voltas++) {
    s.ataques = s.ataques || [];
    s.resultadosCombate = s.resultadosCombate || [];
    while (s.ataques.length) {
      verificarMortes(m); // alguém pode ter morrido no golpe anterior (aí os ataques contra ele saem da fila)
      if (!s.ataques.length) break;
      const a = s.ataques[0];
      const alvoPc = m.personagens.find(x => x.id === a.alvoId);
      if (!alvoPc || alvoPc.morto || estaMorto(m, a.atacante)) { s.ataques.shift(); continue; } // mortos não atacam nem são atacados
      if (a.nivelAtk == null) {
        const atk = quemE(m, a.atacante);
        const r = await rolarMostrar(m, atk.ficha, a.ref, 12, `⚔️ ataca ${a.alvoNome}`, atk.nome);
        a.nivelAtk = r.nivel;
        Dados.salvar();
      }
      if (a.nivelAtk < 2) {
        addMsg(m, { tipo: "sistema", texto: `💨 ${a.atacante} errou o ataque contra ${a.alvoNome}.` });
        s.resultadosCombate.push(`${a.atacante} atacou ${a.alvoNome} mas ERROU (resultado ${NIVEIS[a.nivelAtk]}).`);
        s.ataques.shift();
        continue;
      }
      if (a.nivelAtk === 4) {
        const alvo = m.personagens.find(x => x.id === a.alvoId);
        s.resultadosCombate.push(await resolverAtaque(m, { atk: quemE(m, a.atacante), alvo: { nome: a.alvoNome, ficha: alvo, pc: true }, nivelAtk: 4, dano: a.dano }));
        s.ataques.shift();
        continue;
      }
      Dados.salvar();
      return; // espera o jogador escolher a reação (painel na tela)
    }
    if (!s.resultadosCombate.length) break;
    const res = s.resultadosCombate.slice();
    // 💀 Quem chegou a 0 de vida morre, e a morte entra na mesma narração
    const mortos = mortesParaNarrar(m);
    const regraMorte = textoMortes(mortos);
    s.resultadosCombate = [];
    Dados.salvar();
    await narrar(m, `RESOLUÇÃO DO COMBATE (já calculada pelas regras do jogo; o dano JÁ foi aplicado nas fichas):\n${res.join("\n")}${regraMorte ? "\n" + regraMorte : ""}\nNarre o que aconteceu, respeitando EXATAMENTE esses resultados (quem acertou, quem errou, quem defendeu, esquivou ou contra-atacou).`, {}, null, { jaAplicado: true });
    if (mortos.pcs.length) fimDeJogo(m);
  }
  // Mortes que vieram da narração comum (ex.: uma queda, veneno, um golpe narrado)
  const mortos = mortesParaNarrar(m);
  const txt = textoMortes(mortos);
  if (txt) {
    await narrar(m, `MORTE:\n${txt}`, {}, null, { jaAplicado: true });
    if (mortos.pcs.length) fimDeJogo(m);
  }
}

// ================= 💀 Morte =================
const REGRA_MORTE = "Narre a MORTE de forma marcante e dramática: os últimos momentos, as últimas palavras (curtas) se fizer sentido, e a reação de quem está por perto. A morte é DEFINITIVA: não salve, não cure e não traga de volta. Não decida o que os outros jogadores fazem depois.";

// Marca como morto quem chegou ao mínimo de Vida (jogadores, NPCs e inimigos).
// Devolve { pcs, outros } com quem acabou de morrer.
function verificarMortes(m) {
  const vida = rasVida(m);
  if (!vida) return { pcs: [], outros: [] };
  const caiu = x => !x.morto && x.rastreadores && valRas(x, vida) <= vida.min;
  const pcs = m.personagens.filter(p => !p.novoNaAventura && caiu(p));
  const outros = [...m.npcs.filter(n => n.nome && n.rastreadores && n.rastreadores[vida.id] != null && caiu(n)), ...inimigos(m).filter(caiu)];
  pcs.forEach(p => addMsg(m, { tipo: "sistema", texto: `💀 ${p.nome || "Sem nome"} morreu.` }));
  outros.forEach(x => addMsg(m, { tipo: "sistema", texto: `💀 ${x.nome} ${x.inimigo ? "foi derrotado" : "morreu"}.` }));
  [...pcs, ...outros].forEach(x => { x.morto = true; x.mortoEm = Date.now(); (E.fxMorte = E.fxMorte || []).push(x.id); });
  if (pcs.length || outros.length) {
    // Quem morreu não ataca e não é mais atacado
    m.sessao.ataques = (m.sessao.ataques || []).filter(a => !pcs.some(p => p.id === a.alvoId) && !estaMorto(m, a.atacante));
    // Guarda para o mestre narrar na próxima narração
    m.sessao.mortesNarrar = [...(m.sessao.mortesNarrar || []),
      ...pcs.map(p => ({ nome: p.nome, pc: true })), ...outros.map(x => ({ nome: x.nome }))];
    Dados.salvar();
  }
  return { pcs, outros };
}
// Mortes que ainda não foram narradas (e esvazia a lista)
function mortesParaNarrar(m) {
  verificarMortes(m);
  const l = m.sessao.mortesNarrar || [];
  m.sessao.mortesNarrar = [];
  return { pcs: l.filter(x => x.pc), outros: l.filter(x => !x.pc) };
}
// Texto para o mestre narrar as mortes
function textoMortes(r) {
  const L = [
    ...r.pcs.map(p => `💀 ${p.nome} (personagem de um jogador) chegou a 0 de Vida e MORREU.`),
    ...r.outros.map(x => `💀 ${x.nome} chegou a 0 de Vida e morreu (está fora da luta).`),
  ];
  if (!L.length) return "";
  return L.join("\n") + "\n" + (r.pcs.length ? REGRA_MORTE : "Narre a queda de quem morreu de forma rápida e impactante. A morte é definitiva.");
}
// Esse nome é de alguém que já morreu?
function estaMorto(m, nome) {
  const r = resolverFalante(m, nome || "");
  if (r.pc) return !!r.pc.morto;
  if (r.npc) return !!r.npc.morto;
  const x = inimigos(m).find(i => norm(i.nome) === norm(nome));
  return !!(x && x.morto);
}

// ================= ⚔️ Inimigos genéricos (lobos, bandidos...) =================
// Eles só existem na aventura atual (m.sessao.inimigos) e ficam no lugar onde apareceram.
const FORCAS = { // (escala 1 a 20)
  fraco: { nome: "fraco", atr: 5, hab: 5, con: 4 },
  medio: { nome: "médio", atr: 8, hab: 9, con: 8 },
  forte: { nome: "forte", atr: 11, hab: 12, con: 12 },
  chefe: { nome: "chefe", atr: 14, hab: 15, con: 16 },
};
const inimigos = m => (m.sessao.inimigos = m.sessao.inimigos || []);
// Acha um inimigo pelo nome ("Lobo 2") ou pelo tipo ("lobo" = o primeiro lobo vivo)
function acharInimigo(m, nome, soVivos = true) {
  const n = norm(String(nome || "").replace(/[\[\]*]/g, "")).replace(/^(o|a|os|as|um|uma)\s+/, "").trim();
  if (!n) return null;
  const lista = inimigos(m).filter(x => !soVivos || !x.morto);
  return lista.find(x => norm(x.nome) === n)
    || lista.find(x => norm(x.tipo) === n || norm(x.tipo) + "s" === n || norm(x.tipo) + "es" === n)
    || lista.find(x => n.startsWith(norm(x.tipo) + " ") && !/\d/.test(n));
}
function criarInimigos(m, tipo, qtd, forca, descricao, localId) {
  tipo = String(tipo || "").replace(/["*]/g, "").trim();
  if (!tipo) return [];
  tipo = tipo.charAt(0).toUpperCase() + tipo.slice(1);
  const f = FORCAS[norm(forca).replace(/[^a-z]/g, "")] || FORCAS.medio;
  const ja = inimigos(m).filter(x => norm(x.tipo) === norm(tipo)).length;
  const n = clamp(parseInt(qtd, 10) || 1, 1, 8);
  const novos = [];
  for (let i = 1; i <= n; i++) {
    const x = { id: Dados.novoId(), inimigo: true, revelado: true, tipo, forca: f.nome, descricao: corta(descricao || "", 160),
      nome: n === 1 && !ja ? tipo : `${tipo} ${ja + i}`, localId: localId || "",
      atributos: {}, habilidades: {}, rastreadores: {}, morto: false };
    m.atributos.forEach(a => (x.atributos[a.id] = a.id === (atrCon(m) || {}).id ? f.con : f.atr));
    m.habilidades.forEach(h => (x.habilidades[h.id] = f.hab));
    m.rastreadores.forEach(r => (x.rastreadores[r.id] = r.inicial));
    encherVida(m, x);
    inimigos(m).push(x);
    novos.push(x);
  }
  return novos;
}
// Inimigos que aparecem na tela: os do lugar onde o personagem selecionado está
function inimigosDe(m, p) {
  if (!p) return [];
  return inimigos(m).filter(x => !x.localId || !p.localId || x.localId === p.localId);
}
// Quando ninguém (vivo) está mais no lugar, os inimigos de lá saem da aventura
function limparInimigos(m) {
  m.sessao.inimigos = inimigos(m).filter(x => !x.localId || m.personagens.some(p => !p.morto && p.localId === x.localId));
}

// ================= ⚔️ Mundo de combate (duelos por turnos) =================
const ehArena = m => !!m && m.modo === "combate";
// Pontos iguais para todos os lutadores (mais pontos que na jornada: todo mundo já é um lutador pronto)
const ARENA_CRIACAO = { pontosAtr: 30, atrBase: 4, atrMaxCriacao: MAX_VALOR, pontosHab: 24, habMaxCriacao: MAX_VALOR, vidaBase: 10, conPorVida: 1 };

// Deixa a ficha exatamente no limite de pontos (corta onde passou, completa onde faltou)
function ajustarPontos(lista, mapa, min, max, total) {
  const gasto = () => lista.reduce((s, x) => s + (mapa[x.id] - min), 0);
  const maior = xs => xs.reduce((a, b) => (mapa[b.id] > mapa[a.id] ? b : a));
  for (let g = 0; g < 300 && gasto() > total; g++) mapa[maior(lista).id]--;
  for (let g = 0; g < 300 && gasto() < total; g++) {
    const livres = lista.filter(x => mapa[x.id] < max);
    if (!livres.length) break;
    mapa[maior(livres).id]++; // reforça o que o lutador já tem de melhor (mantém o estilo dele)
  }
}
function equilibrarFicha(m, f) {
  const cr = cfgCriacao(m);
  garantirFicha(f);
  m.atributos.forEach(a => (f.atributos[a.id] = clamp(Math.round(Number(f.atributos[a.id])) || cr.atrBase, cr.atrBase, cr.atrMaxCriacao)));
  m.habilidades.forEach(h => (f.habilidades[h.id] = clamp(Math.round(Number(f.habilidades[h.id])) || 0, 0, cr.habMaxCriacao)));
  if (m.atributos.length) ajustarPontos(m.atributos, f.atributos, cr.atrBase, cr.atrMaxCriacao, cr.pontosAtr);
  if (m.habilidades.length) ajustarPontos(m.habilidades, f.habilidades, 0, cr.habMaxCriacao, cr.pontosHab);
  encherVida(m, f);
}

const fichaLutador = (m, id) => m.personagens.find(p => p.id === id) || m.npcs.find(n => n.id === id);
function vivosDuelo(m) {
  const d = m.sessao.duelo;
  return d ? d.ordem.map(o => fichaLutador(m, o.id)).filter(f => f && !f.morto) : [];
}
// Iniciativa: d20 + Destreza ÷ 2 (ou o atributo de agilidade que existir)
function iniciativa(m, f) {
  const atr = m.atributos.find(a => /destre|agil|reflex|velocid/.test(norm(a.nome)));
  return 1 + Math.floor(Math.random() * 20) + (atr ? Math.floor(valAtr(f, atr) / 2) : 0);
}

// Acabou? (só sobrou um de pé)
async function checarVencedor(m) {
  const d = m.sessao.duelo;
  if (!d || d.fim) return !!(d && d.fim);
  const vivos = vivosDuelo(m);
  if (vivos.length > 1) return false;
  const v = vivos[0];
  d.fim = v ? v.nome : "ninguém";
  addMsg(m, { tipo: "sistema", texto: v ? `🏆 ${v.nome} é o último de pé e VENCEU o duelo!` : "💀 Ninguém ficou de pé: o duelo terminou empatado." });
  Dados.salvar();
  Efeitos.nivel();
  Efeitos.aviso(v ? `🏆 ${v.nome} venceu!` : "💀 Empate!");
  await narrar(m, v
    ? `FIM DO DUELO: ${v.nome} é o ÚLTIMO lutador de pé e VENCEU. Narre o momento da vitória de forma épica: a reação do público ou da arena, o estado do vencedor e a última imagem do combate.`
    : "FIM DO DUELO: todos os lutadores caíram. Narre o silêncio da arena depois de um empate trágico.", {}, null, { jaAplicado: true });
  return true;
}

// Passa a vez até chegar num personagem de jogador (que espera a ação dele) ou alguém vencer
async function proximoTurno(m) {
  const s = m.sessao, d = s.duelo;
  if (!d || d.fim) return;
  for (let guarda = 0; guarda < 40; guarda++) {
    if (await checarVencedor(m)) return;
    if (s.ataques && s.ataques.length) return; // alguém precisa escolher a reação
    if (d.vez >= d.ordem.length) {
      d.vez = 0;
      d.rodada++;
      addMsg(m, { tipo: "sistema", texto: `🔔 Rodada ${d.rodada}` });
    }
    const o = d.ordem[d.vez], f = fichaLutador(m, o.id);
    if (!f || f.morto) { d.vez++; continue; }
    d.atual = f.id;
    if (o.pc) { // vez de um jogador: espera ele escrever a ação
      s.ativo = m.personagens.indexOf(f);
      Dados.salvar();
      render();
      return;
    }
    d.vez++;
    await turnoNpc(m, f);
  }
}
// Depois de uma ação ou reação: resolve o combate pendente e segue a ordem dos turnos
async function seguirDuelo(m) {
  await continuarCombate(m);
  if (ehArena(m)) await proximoTurno(m);
}

// A IA decide e executa o turno de um lutador NPC
async function turnoNpc(m, n) {
  const s = m.sessao, vida = rasVida(m);
  const alvos = vivosDuelo(m).filter(x => x !== n);
  const maxDano = vida ? Math.max(2, Math.round(escalaVida(m) * 0.4)) : 4;
  const vidaDe = x => (vida ? ` (Vida ${valRas(x, vida)}/${maxRas(m, x, vida)})` : "");
  E.trabalhando = `vez de ${n.nome}`;
  render();
  const t = await Api.texto(`${montarContexto(m, textoRecente(m), 3000)}

HISTÓRICO RECENTE:
${historico(m, 1500)}

DUELO NA ARENA. É a VEZ de ${n.nome}${n.papel ? ` (${n.papel})` : ""}${vidaDe(n)}. Personalidade: ${corta(n.personalidade, 250)}
Ficha: ${statsTexto(m, n)}
Oponentes ainda de pé: ${alvos.map(a => a.nome + vidaDe(a)).join(", ")}
Habilidades do jogo: ${m.habilidades.map(h => h.nome).join(", ")}

Decida o que ${n.nome} faz neste turno, de acordo com o jeito dele e a situação (quase sempre é atacar um oponente; pode escolher o mais fraco, quem o feriu, ou um rival). Responda com UMA linha só:
AÇÃO: <o que faz, numa frase> | ALVO: <nome exato de um oponente> | HABILIDADE: <habilidade usada> | DANO: <número de 1 a ${maxDano}>`, { stopSequences: ["\n\n"] });
  const linha = linhas(t.replace(/\*/g, "")).find(l => /ALVO\s*:/i.test(l)) || t;
  const campo = k => { const mm = linha.match(new RegExp(k + "\\s*:\\s*([^|\\n]+)", "i")); return mm ? mm[1].trim() : ""; };
  const acao = campo("A[ÇC][ÃA]O") || "parte para o ataque";
  const nomeAlvo = campo("ALVO");
  const alvo = alvos.find(a => norm(a.nome) === norm(nomeAlvo)) || alvos.find(a => citado(norm(nomeAlvo), a.nome)) || alvos[Math.floor(Math.random() * alvos.length)];
  const ref = refPorNome(m, campo("HABILIDADE")) || refReacao(m, "contra");
  const dano = danoBase(m, parseInt(campo("DANO"), 10));
  addMsg(m, { tipo: "sistema", texto: `⚔️ Vez de ${n.nome}: ${acao}` });
  if (!alvo) return;
  if (m.personagens.includes(alvo)) {
    // Contra um jogador: entra na fila e o jogador escolhe a reação
    s.ataques = [...(s.ataques || []), { atacante: n.nome, alvoId: alvo.id, alvoNome: alvo.nome, ref, dano }];
    Dados.salvar();
    await continuarCombate(m);
    return;
  }
  // NPC contra NPC: tudo resolvido pelas regras, a reação é escolhida pela IA (sorteio com o jeito de lutador)
  const r = await rolarMostrar(m, n, ref, 12, `⚔️ ataca ${alvo.nome}`, n.nome);
  let res;
  if (r.nivel < 2) {
    addMsg(m, { tipo: "sistema", texto: `💨 ${n.nome} errou o ataque contra ${alvo.nome}.` });
    res = `${n.nome} atacou ${alvo.nome} mas ERROU (resultado ${NIVEIS[r.nivel]}).`;
  } else {
    const reacao = ["defender", "esquivar", "contra", "defender", null][Math.floor(Math.random() * 5)];
    res = await resolverAtaque(m, { atk: { nome: n.nome, ficha: n, npc: true }, alvo: { nome: alvo.nome, ficha: alvo, npc: true }, nivelAtk: r.nivel, dano, reacao });
  }
  const tm = textoMortes(mortesParaNarrar(m));
  await narrar(m, `TURNO DE ${n.nome.toUpperCase()}: ${acao}\nRESULTADO (já calculado pelas regras; o dano JÁ foi aplicado): ${res}${tm ? "\n" + tm : ""}`, {}, null, { jaAplicado: true });
}

// Se todo mundo morreu, avisa
function fimDeJogo(m) {
  if (ehArena(m)) return; // na arena quem decide o fim é o duelo (último de pé)
  if (m.personagens.length && m.personagens.every(p => p.morto || p.novoNaAventura)) {
    addMsg(m, { tipo: "sistema", texto: "☠️ FIM DE JOGO: todos os personagens morreram.\nVocê pode usar ↩ Desfazer para voltar uma jogada, 🔄 Recomeçar (em ⚙️ Opções), ou criar um personagem novo em 🧙 Personagens e entrar na aventura." });
    Dados.salvar();
  }
}

// ================= Regras: testes, combate e níveis =================
const NIVEIS = ["FRACASSO EXTREMO", "FRACASSO", "NORMAL", "BOM", "EXTREMO"];
// 🎲 Dificuldade = o resultado MÍNIMO que precisa sair no dado (ela não mexe no número do dado)
// Normal: precisa de ✅ NORMAL · Difícil: precisa de 💪 BOM · Muito difícil: precisa de 🌟 EXTREMO
const NOME_DC = { 8: "Normal", 12: "Normal", 16: "Difícil", 20: "Muito difícil" };
const DIF_NIVEL = { 8: 2, 12: 2, 16: 3, 20: 4 };

// Faixas do d20 a partir do valor (atributo OU habilidade, de 1 a 20). Cada ponto do valor desce as faixas em 1.
// Valor 10: 💀 até 5 · ❌ 6–9 · ✅ 10+ · 💪 15+ · 🌟 18+. Valor maior → as faixas descem (fica mais fácil).
function faixasD20(valor) {
  const normal = clamp(20 - Math.floor(valor), 2, 20);
  return { normal, bom: clamp(normal + 5, 2, 20), extremo: clamp(normal + 8, 2, 20), desastre: clamp(normal - 5, 1, 19) };
}

// Faixas do d100 (quanto MAIOR o número tirado, melhor). Com valor 50: Normal 50+, Bom 75+, Extremo 90+, até 25 = Fracasso extremo.
// Valor maior → todas as faixas descem (fica mais fácil).
function faixasD100(valor) {
  const normal = clamp(100 - valor, 2, 100);
  return { normal, bom: clamp(normal + 25, 2, 100), extremo: clamp(normal + 40, 2, 100), desastre: clamp(normal - 25, 1, 99) };
}
// Resultado: o maior número do dado (20, ou 100) é sempre extremo, 1 é sempre fracasso extremo
function nivelResultado(d, f, lados = 20) {
  if (d >= lados || d >= f.extremo) return 4;
  if (d <= 1 || d <= f.desastre) return 0;
  if (d >= f.bom) return 3;
  if (d >= f.normal) return 2;
  return 1;
}

// Configurações de combate e níveis do mundo (com valores padrão)
function cfgCombate(m) {
  const c = { xpNivel: 100, pontosNivel: 2, ...(m.combate || {}) };
  // Evita valores que quebram as contas (ex.: campo apagado = 0)
  c.xpNivel = Math.max(10, Number(c.xpNivel) || 100);
  c.pontosNivel = Math.max(1, Number(c.pontosNivel) || 2);
  c.atrMax = MAX_VALOR; // ninguém passa de 20
  return c;
}
// Regras de criação de personagem (nível 1), editáveis na aba Regras
// Atributos de 1 a 20: todos começam em "atrBase" e o jogador distribui "pontosAtr" como quiser
// (habilidades na mesma escala dos atributos: o teste usa uma OU outra, sem somar)
// Sem limite por atributo no nível 1: só o máximo absoluto (20)
const CRIACAO_PADRAO = { pontosAtr: 25, atrBase: 4, atrMaxCriacao: MAX_VALOR, pontosHab: 20, habMaxCriacao: MAX_VALOR, vidaBase: 6, conPorVida: 1 };
function cfgCriacao(m) {
  const c = { ...CRIACAO_PADRAO, ...(m.criacao || {}) };
  for (const k of Object.keys(c)) c[k] = Math.max(0, Math.round(Number(c[k]) || 0));
  c.atrBase = clamp(c.atrBase || 4, 1, MAX_VALOR);
  c.atrMaxCriacao = MAX_VALOR;
  c.habMaxCriacao = MAX_VALOR;
  c.conPorVida = Math.max(1, c.conPorVida || 1);
  return c;
}
const atrCon = m => m.atributos.find(a => a.id === "constituicao") || m.atributos.find(a => /constitu|vigor/.test(norm(a.nome)));
// Vida máxima = base + Constituição ÷ (Constituição por ponto de vida). Sem Constituição no mundo, vale o máximo do rastreador.
function vidaMax(m, ficha) {
  const con = atrCon(m), c = cfgCriacao(m), v = rasVida(m);
  if (!con) return v ? v.max : 10;
  return c.vidaBase + Math.floor(valAtr(ficha || {}, con) / c.conPorVida);
}
// Máximo de um rastreador para esta ficha (a Vida depende da Constituição)
function maxRas(m, ficha, r) {
  const v = rasVida(m);
  return v && r.id === v.id && atrCon(m) ? vidaMax(m, ficha) : r.max;
}
// Vida de um personagem "médio" de nível 1 (para a IA calcular o tamanho do dano)
function escalaVida(m) {
  const v = rasVida(m);
  if (!v) return 10;
  return atrCon(m) ? vidaMax(m, { atributos: { [atrCon(m).id]: 8 } }) : Math.max(1, v.max - v.min);
}
// Enche a Vida até o máximo (personagem novo ou começo da aventura)
function encherVida(m, ficha) {
  const v = rasVida(m);
  if (!v || !ficha) return;
  ficha.rastreadores = ficha.rastreadores || {};
  ficha.rastreadores[v.id] = maxRas(m, ficha, v);
}
// Pontos de criação já gastos (atributos acima da base, habilidades acima de 0)
const gastosAtr = (m, p) => { const b = cfgCriacao(m).atrBase; return m.atributos.reduce((s, a) => s + Math.max(0, valAtr(p, a) - b), 0); };
const gastosHab = (m, p) => m.habilidades.reduce((s, h) => s + Math.max(0, valHab(p, h)), 0);
// Não deixa passar do limite de pontos nem do máximo de nível 1
function limitarCriacao(m, p, tipo, id) {
  const c = cfgCriacao(m);
  const ehAtr = tipo === "atributos";
  const lista = ehAtr ? m.atributos : m.habilidades;
  const base = ehAtr ? c.atrBase : 0, maxIni = ehAtr ? c.atrMaxCriacao : c.habMaxCriacao, total = ehAtr ? c.pontosAtr : c.pontosHab;
  const valor = x => (ehAtr ? valAtr(p, x) : valHab(p, x));
  const outros = lista.filter(x => x.id !== id).reduce((s, x) => s + Math.max(0, valor(x) - base), 0);
  let v = clamp(Math.round(Number(p[tipo][id]) || base), base, maxIni);
  v = Math.min(v, base + Math.max(0, total - outros));
  p[tipo][id] = v;
  return v;
}

const refValida = (m, ref) => !!ref && (ref.startsWith("h:")
  ? m.habilidades.some(h => h.id === ref.slice(2))
  : m.atributos.some(a => a.id === ref.slice(2)));
function rasVida(m) {
  const c = cfgCombate(m);
  return m.rastreadores.find(r => r.id === c.vida)
    || m.rastreadores.find(r => /vida|hp|saude|pv|ferimento|energia/.test(norm(r.nome)))
    || m.rastreadores[0];
}
// Qual teste cada reação usa (o mundo pode escolher na aba Regras; senão o jogo adivinha pelo nome)
function refReacao(m, tipo) {
  const salvo = cfgCombate(m)[tipo];
  if (refValida(m, salvo)) return salvo;
  const pad = {
    defender: [/defe|bloq|aparar|escudo|luta|briga|combate|armas/, /forca|vigor|fisic|constit|resist/],
    esquivar: [/esquiv|acrob|reflex|agil|atlet|furtiv/, /destr|agil|refl|rapid/],
    contra: [/luta|briga|combate|armas|espada|ataque|marcial/, /forca|destr|vigor/],
  }[tipo] || [/luta/, /forca/];
  const h = m.habilidades.find(x => pad[0].test(norm(x.nome)));
  if (h) return "h:" + h.id;
  const a = m.atributos.find(x => pad[1].test(norm(x.nome)));
  if (a) return "a:" + a.id;
  return m.habilidades[0] ? "h:" + m.habilidades[0].id : m.atributos[0] ? "a:" + m.atributos[0].id : "";
}
const nomeRef = (m, ref) => {
  const x = ref.startsWith("h:") ? m.habilidades.find(h => h.id === ref.slice(2)) : m.atributos.find(a => a.id === ref.slice(2));
  return x ? x.nome : "?";
};
// Acha habilidade ou atributo pelo nome que a IA escreveu
function refPorNome(m, texto) {
  const nome = norm(texto);
  if (!nome) return null;
  const casa = x => { const n = norm(x.nome); return n && (n === nome || nome.includes(n) || n.includes(nome)); };
  const h = m.habilidades.find(x => norm(x.nome) === nome) || m.habilidades.find(casa);
  if (h) return "h:" + h.id;
  const a = m.atributos.find(casa);
  return a ? "a:" + a.id : null;
}

// 🎲 Rola 1d20. Valor = atributo + habilidade; quanto maior o valor, mais baixas ficam as faixas.
// A dificuldade diz o resultado mínimo que precisa sair (abaixo dele, vira FRACASSO).
// "ficha" pode ser personagem, NPC ou {} (figurante: pessoa comum, atributo 8)
function rolar(m, ficha, t, quem) {
  const d = 1 + Math.floor(Math.random() * 20);
  quem = quem || ficha.nome || "?";
  // O teste usa UM valor só: a habilidade OU o atributo (não soma).
  // Habilidade sem treino (ou mais fraca que isso) usa metade do atributo ligado a ela.
  let nome, valor, origem = "";
  if (t.ref.startsWith("h:")) {
    const h = m.habilidades.find(x => x.id === t.ref.slice(2));
    const a = h && m.atributos.find(x => x.id === h.atributoId);
    const hab = h ? valHab(ficha, h) : 0, meio = Math.floor((a ? valAtr(ficha, a) : 8) / 2);
    nome = h ? h.nome : "?";
    valor = Math.max(hab, meio);
    if (hab < meio) origem = `sem treino: metade de ${a ? a.nome : "atributo"}`;
  } else {
    const a = m.atributos.find(x => x.id === t.ref.slice(2));
    nome = a ? a.nome : "?";
    valor = a ? valAtr(ficha, a) : 8;
  }
  const partes = [{ rot: nome, v: valor }];
  const nomeDc = NOME_DC[t.dc] || "Normal";
  const precisa = DIF_NIVEL[t.dc] ?? 2;
  valor = Math.max(0, valor);
  const faixas = faixasD20(valor);
  const bruto = nivelResultado(d, faixas, 20);          // o que saiu no dado
  const nivel = bruto >= precisa ? bruto : Math.min(bruto, 1); // não alcançou o pedido pela dificuldade → fracasso
  const res = NIVEIS[nivel];
  const ficou = bruto !== nivel ? `tirou ${NIVEIS[bruto]}, mas a dificuldade ${nomeDc} pedia ${NIVEIS[precisa]} → ${res}` : res;
  return {
    nivel,
    dado: { sistema: "d20v", quem, nome, origem, d20: d, partes, total: valor, dc: t.dc, nomeDc, precisa, bruto, res, nivel, faixas },
    texto: `${quem}: teste de ${nome} (valor ${valor}), dificuldade ${nomeDc}\n🎲 d20: ${d} → ${ficou}`,
    paraIa: `teste de ${nome} (dificuldade ${nomeDc}, precisava de ${NIVEIS[precisa]}): ${bruto !== nivel ? `tirou ${NIVEIS[bruto]}, então o resultado final é ` : "resultado "}${res}`,
  };
}

// Rola, mostra a caixinha animada e devolve o resultado
async function rolarMostrar(m, ficha, ref, dc, acao, quem) {
  const r = rolar(m, ficha || {}, { ref, dc }, quem);
  if (acao) r.dado.acao = acao;
  const md = addMsg(m, { tipo: "dado", texto: (acao ? acao + " — " : "") + r.texto, dado: r.dado });
  E.rolando = md.id;
  render();
  await animarDado(md);
  Dados.salvar();
  return r;
}

// Dano base: o que a IA disse, limitado ao tamanho da Vida
function danoBase(m, n) {
  const faixa = escalaVida(m);
  const pad = Math.max(1, Math.round(faixa * 0.2));
  return clamp(Number.isFinite(n) && n > 0 ? n : pad, 1, faixa);
}

// Aplica dano no rastreador de vida; devolve "Vida 10 → 7" (ou "" se não tem ficha)
function aplicarDano(m, ficha, n) {
  const v = rasVida(m);
  if (!ficha || !v || !n) return "";
  ficha.rastreadores = ficha.rastreadores || {};
  const antes = valRas(ficha, v), depois = clamp(antes - n, v.min, maxRas(m, ficha, v));
  ficha.rastreadores[v.id] = depois;
  return `${v.nome} ${antes} → ${depois}${depois <= v.min ? " (caiu!)" : ""}`;
}

// Acha quem tem esse nome: personagem, NPC ou figurante (sem ficha)
function quemE(m, nome) {
  const r = resolverFalante(m, nome || "");
  if (r.pc) return { nome: r.pc.nome, ficha: r.pc, pc: true };
  if (r.npc) return { nome: r.npc.nome, ficha: garantirFicha(r.npc), npc: true };
  const ini = acharInimigo(m, nome);
  if (ini) return { nome: ini.nome, ficha: ini, npc: true, inimigo: true };
  return { nome: String(nome || "alguém").trim(), ficha: null };
}

const REACOES = {
  defender: { nome: "Defender", icone: "🛡️" },
  esquivar: { nome: "Esquivar", icone: "💨" },
  contra: { nome: "Contra-atacar", icone: "⚔️" },
};

// Resolve um ataque que ACERTOU (nível NORMAL ou melhor), com a reação de quem foi atacado.
// atk/alvo: { nome, ficha, pc?, npc? }. Devolve o texto para o mestre narrar.
async function resolverAtaque(m, { atk, alvo, nivelAtk, dano, reacao }) {
  const golpe = Math.max(1, Math.ceil(dano * [0, 0, 1, 1.5, 2][nivelAtk]));
  const nAtk = NIVEIS[nivelAtk];
  let sofre = golpe, devolve = 0, desc, icone = "💥";
  if (nivelAtk === 4) desc = "não pôde reagir: o ataque foi EXTREMO";
  else if (reacao && REACOES[reacao]) {
    const R = REACOES[reacao];
    const rr = await rolarMostrar(m, alvo.ficha, refReacao(m, reacao), 12, `${R.icone} ${R.nome} contra ataque ${nAtk}`, alvo.nome);
    const nr = rr.nivel, nR = NIVEIS[nr];
    if (reacao === "defender" && nr >= nivelAtk) { sofre = Math.ceil(golpe / 2); icone = "🛡️"; desc = `DEFENDEU (${nR}) e sofreu só metade do dano`; }
    else if (reacao === "esquivar" && nr > nivelAtk) { sofre = 0; icone = "💨"; desc = `ESQUIVOU (${nR}) e não sofreu dano`; }
    else if (reacao === "contra" && nr === 4) { sofre = 0; devolve = golpe; icone = "⚔️"; desc = `CONTRA-ATACOU com resultado EXTREMO: não sofreu dano e acertou ${atk.nome}`; }
    else desc = `tentou ${R.nome.toLowerCase()} (${nR}) mas NÃO conseguiu`;
  } else desc = "não reagiu";

  const mudAlvo = aplicarDano(m, alvo.ficha, sofre);
  const mudAtk = devolve ? aplicarDano(m, atk.ficha, devolve) : "";
  const mostra = (q, mud) => (mud && (q.pc || (q.ficha && q.ficha.revelado)) ? ` (${mud})` : "");
  const linhasMsg = [`⚔️ ${atk.nome} → ${alvo.nome}: ataque ${nAtk}`, `${icone} ${alvo.nome} ${desc}${sofre ? `: sofreu ${sofre} de dano${mostra(alvo, mudAlvo)}` : ""}`];
  if (devolve) linhasMsg.push(`⚔️ ${atk.nome} sofreu ${devolve} de dano do contra-ataque${mostra(atk, mudAtk)}`);
  addMsg(m, { tipo: "sistema", texto: linhasMsg.join("\n") });
  Dados.salvar();
  render();
  Efeitos.golpe(devolve ? "contra" : sofre === 0 ? "esquiva" : icone === "🛡️" ? "defesa" : "dano");
  return `${atk.nome} atacou ${alvo.nome} e acertou (resultado ${nAtk}). ${alvo.nome} ${desc}. Dano em ${alvo.nome}: ${sofre}${mudAlvo ? ` (${mudAlvo})` : ""}.`
    + (devolve ? ` ${atk.nome} levou ${devolve} de dano do contra-ataque${mudAtk ? ` (${mudAtk})` : ""}.` : "");
}

// XP e níveis
function ganharXp(m, p, n) {
  const c = cfgCombate(m), mud = [];
  p.nivel = p.nivel || 1;
  p.xp = (p.xp || 0) + n;
  p.pontos = p.pontos || 0;
  mud.push(`✨ ${p.nome} ganhou ${n} XP`);
  while (p.xp >= p.nivel * c.xpNivel) {
    p.xp -= p.nivel * c.xpNivel;
    p.nivel++;
    p.pontos += c.pontosNivel;
    mud.push(`⭐ ${p.nome} subiu para o NÍVEL ${p.nivel}! Ganhou ${c.pontosNivel} ponto(s) para aumentar atributos.`);
    Efeitos.nivel();
    Efeitos.aviso(`⭐ ${p.nome}: nível ${p.nivel}!`);
  }
  return mud;
}

// Ataques que o mestre marcou na narração: <<ATAQUE: Atacante -> Alvo | habilidade | dano N>>
// (aceita o ">" sozinho da seta "->"; só ">>" fecha a marcação)
const RE_ATAQUE = /<<\s*ATAQUE\s*:?\s*((?:[^<>]|>(?!>)){3,200})>>/gi;
function lerAtaques(m, texto) {
  const out = [];
  for (const mm of texto.matchAll(RE_ATAQUE)) {
    const partes = mm[1].split("|").map(x => x.trim());
    const quem = partes[0].split(/->|→|=>/).map(x => x.trim());
    if (quem.length < 2) continue;
    const alvo = acharPersonagem(m, quem[1]);
    if (!alvo || alvo.morto) continue; // só ataques contra os personagens dos jogadores (vivos)
    if (estaMorto(m, quem[0])) continue; // morto não ataca
    const resto = partes.slice(1);
    const parteDano = resto.find(x => /dano/i.test(x)) || "";
    const nDano = parseInt((parteDano.match(/-?\d+/) || [])[0], 10);
    const parteHab = resto.find(x => !/dano/i.test(x)) || "";
    out.push({
      atacante: quem[0].replace(/[\[\]*]/g, "").trim(),
      alvoId: alvo.id, alvoNome: alvo.nome,
      ref: refPorNome(m, parteHab) || refReacao(m, "contra"),
      dano: danoBase(m, nDano),
    });
  }
  return out.slice(0, 4);
}

// Como a IA cria cada tipo de coisa do mundo (lorebook, NPC, local, item)
function cfgCriar(m, tipo, ideia = "") {
  return {
    lore: {
      oque: "UMA ficha nova para o lorebook deste mundo (um lugar, facção, evento, criatura ou lenda)",
      varios: "fichas para o lorebook deste mundo (facções, eventos, criaturas, lendas, costumes)",
      formato: "TÍTULO: ...\nPALAVRAS-CHAVE: 3 a 5 palavras separadas por vírgula\nTEXTO: um parágrafo",
      chaves: ["titulo", "palavras-chave", "texto"],
      montar: r => ({ titulo: r.titulo || ideia || "Nova ficha", chaves: r["palavras-chave"] || "", texto: r.texto || "" }),
    },
    npcs: {
      oque: "UM NPC importante para este mundo",
      varios: "NPCs importantes para este mundo (aliados, rivais, um vilão, pessoas úteis)",
      formato: "NOME: ...\nPAPEL: uma linha\nAPARÊNCIA: 1 a 2 frases\nPERSONALIDADE: 1 a 2 frases, incluindo o jeito de falar\nSEGREDOS: 1 frase\n" + formatoStats(m),
      chaves: ["nome", "papel", "aparencia", "personalidade", "segredos", "atributos", "habilidades", "rastreadores"],
      montar: r => {
        const n = { ...Dados.novoItem("npcs", m), nome: r.nome || "Sem nome", papel: r.papel || "", aparencia: r.aparencia || "", personalidade: r.personalidade || "", notas: r.segredos || "" };
        aplicarStats(m, n, [r.atributos, r.habilidades, r.rastreadores].filter(Boolean).join("\n"));
        return n;
      },
    },
    locais: {
      oque: "UM local importante deste mundo (cidade, taverna, ruína, floresta, fortaleza...)",
      varios: "locais importantes deste mundo (lugares variados: povoado, lugar perigoso, lugar misterioso...)",
      formato: "NOME: ...\nDESCRIÇÃO: 2 a 3 frases visuais (como é, o que se vê, sons, cheiros)\nDETALHES: 1 a 2 frases: quem costuma estar lá, perigos e segredos",
      chaves: ["nome", "descricao", "detalhes"],
      montar: r => ({ nome: r.nome || ideia || "Novo local", descricao: r.descricao || "", detalhes: r.detalhes || "" }),
    },
    itens: {
      oque: "UM item importante (artefato, relíquia ou objeto da história) deste mundo",
      varios: "itens importantes (artefatos, relíquias ou objetos da história) deste mundo",
      formato: "NOME: ...\nDESCRIÇÃO: 2 a 3 frases, incluindo poderes ou importância",
      chaves: ["nome", "descricao"],
      montar: r => ({ nome: r.nome || "Novo item", descricao: r.descricao || "" }),
    },
  }[tipo];
}

// A IA cria atributos, habilidades e rastreadores para o mundo (substitui os atuais)
async function gerarRegras(m, pedido = "") {
  const instr = `Você está ajudando a criar as regras de um RPG de mesa para este mundo:
${resumoMundo(m)}
${pedido ? `\nPEDIDO DO JOGADOR: ${corta(pedido, 800)}\n` : ""}
Os testes funcionam assim: usa-se UM valor, um atributo (1 a 20) ou uma habilidade (0 a 20, mesma escala), e rola-se 1d20 (quanto maior, melhor; o valor decide as faixas).
Crie regras que combinem com o tema. Responda EXATAMENTE neste formato, um por linha, sem mais nada:
ATRIBUTO: Nome | descrição curta
HABILIDADE: Nome | Nome do atributo que ela usa | descrição curta
RASTREADOR: Nome | mínimo | máximo | valor inicial

Crie de 3 a 5 ATRIBUTOS (um deles OBRIGATORIAMENTE chamado Constituição, que representa o vigor e define a vida), de 6 a 10 HABILIDADES e de 2 a 4 RASTREADORES (o primeiro OBRIGATORIAMENTE chamado Vida; outros ex.: Sanidade, Fome, Ouro). Nomes em português.`;
  const t = await Api.texto(instr);
  const atr = [], hab = [], ras = [];
  for (const l of linhas(t)) {
    const mm = l.replace(/\*/g, "").match(/^(ATRIBUTO|HABILIDADE|RASTREADOR)\s*:\s*(.+)$/i);
    if (!mm) continue;
    const p = mm[2].split("|").map(x => x.trim());
    const tipo = norm(mm[1]);
    if (tipo === "atributo") atr.push({ id: Dados.novoId(), nome: p[0], descricao: p[1] || "" });
    if (tipo === "habilidade") hab.push({ id: Dados.novoId(), nome: p[0], _atr: p[1] || "", descricao: p[2] || "" });
    if (tipo === "rastreador") {
      const n = i => (Number.isFinite(parseInt(p[i], 10)) ? parseInt(p[i], 10) : null);
      const min = n(1) ?? 0, max = n(2) ?? 10;
      ras.push({ id: Dados.novoId(), nome: p[0], min, max, inicial: n(3) ?? max });
    }
  }
  if (!atr.length || !hab.length) throw new Error("A IA respondeu num formato inesperado. Tente de novo.");
  if (!atr.some(a => /constitu/.test(norm(a.nome)))) atr.push({ id: "constituicao", nome: "Constituição", descricao: "Vigor físico e resistência; cada ponto dá +3 de Vida" });
  hab.forEach(h => {
    const a = atr.find(x => norm(x.nome) === norm(h._atr)) || atr.find(x => norm(h._atr).includes(norm(x.nome))) || atr[0];
    h.atributoId = a.id;
    delete h._atr;
  });
  m.atributos = atr;
  m.habilidades = hab;
  if (ras.length) m.rastreadores = ras;
  m.combate = { ...(m.combate || {}), vida: undefined, defender: undefined, esquivar: undefined, contra: undefined }; // o jogo adivinha de novo
  // Ajusta as fichas dos personagens e NPCs que já existem
  m.personagens.forEach(p => {
    const novo = Dados.novoPersonagem(m);
    Object.assign(p, { atributos: novo.atributos, habilidades: novo.habilidades, rastreadores: novo.rastreadores });
  });
  m.npcs.forEach(n => {
    const novo = Dados.novoItem("npcs", m);
    Object.assign(n, { atributos: novo.atributos, habilidades: novo.habilidades, rastreadores: novo.rastreadores });
  });
}

// ================= ✨ Criar mundo com IA =================
const MAX_CRIAR = 20; // máximo de locais, NPCs, fichas e itens por criação
// Mostra o andamento no passo que está sendo feito
function passoAtual(info) {
  const p = E.criacaoIa && E.criacaoIa.passos.find(x => x.estado === "fazendo");
  if (p) { p.info = info; if (E.tela === "criarMundo") render(); }
}
// Separa uma resposta com vários itens (separados por --- ou pela repetição do primeiro campo)
function dividirBlocos(t, primeira) {
  const blocos = [];
  let atual = [];
  const fechar = () => { if (atual.some(x => x.trim())) blocos.push(atual.join("\n")); atual = []; };
  for (const bruta of String(t).split("\n")) {
    const l = bruta.replace(/^\s*\d+\s*[.)-]\s*/, ""); // tira "1." do começo
    if (/^\s*[-=_*]{3,}\s*$/.test(l)) { fechar(); continue; }
    const mm = l.match(/^\s*[*#\-]*\s*([^:]{2,30}):/);
    if (mm && norm(mm[1].replace(/\*/g, "")) === primeira && atual.some(x => /:/.test(x))) fechar();
    atual.push(l);
  }
  fechar();
  return blocos;
}

// Cria vários itens de uma vez (no máximo 4 por pedido, para caber no limite da IA)
async function gerarVarios(m, tipo, n, pedido) {
  const cfg = cfgCriar(m, tipo);
  let criados = 0;
  const maxTentativas = Math.ceil(n / 4) + 2; // uns pedidos a mais, caso a IA mande menos do que o pedido
  for (let tentativa = 0; criados < n && tentativa < maxTentativas; tentativa++) {
    if (tentativa) passoAtual(`${criados} de ${n}...`);
    const k = Math.min(4, n - criados);
    const lista = m[tipo];
    const existentes = (tipo === "lore" ? lista.map(l => l.titulo) : lista.map(x => x.nome)).filter(Boolean);
    const instr = `Você está criando um mundo para um RPG de mesa.

O MUNDO:
${resumoMundo(m)}

PEDIDO DO JOGADOR: ${corta(pedido, 800)}

TAREFA: crie ${k} ${cfg.varios}. Coerentes com o mundo e com o pedido, e variados entre si.${existentes.length ? ` Não repita: ${existentes.join(", ")}.` : ""}${tipo === "npcs" && m.locais.length ? " Quando fizer sentido, ligue cada NPC a um dos locais do mundo." : ""}
Português do Brasil. Para CADA um, use EXATAMENTE este formato, e separe um do outro com uma linha contendo só ---

${cfg.formato}`;
    const t = await Api.texto(instr);
    for (const b of dividirBlocos(t, cfg.chaves[0])) {
      const r = lerCampos(b, cfg.chaves);
      if (!r[cfg.chaves[0]]) continue;
      lista.push({ ...Dados.novoItem(tipo, m), ...cfg.montar(r) });
      if (++criados >= n) break;
    }
    Dados.salvar();
    render();
  }
  if (!criados) throw new Error("A IA respondeu num formato inesperado.");
  return `${criados} criado(s)`;
}

// Um passo da criação do mundo
async function passoCriacao(m, passo, pedido, qtd) {
  if (passo.k === "basico" && ehArena(m)) {
    const t = await Api.texto(`Você vai criar uma ARENA DE COMBATE para duelos de um RPG de mesa (vários lutadores, por turnos, o último de pé vence), a partir do pedido do jogador.

PEDIDO DO JOGADOR:
${corta(pedido, 1500)}

Siga o pedido com fidelidade e complete com criatividade. Português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
NOME: o nome da arena ou do torneio (até 5 palavras)
GÊNERO: uma linha (ex.: torneio de samurais num templo em chamas)
DESCRIÇÃO: 1 a 2 parágrafos: como é a arena (lugar, chão, obstáculos, perigos do cenário, clima, público)
HISTÓRIA: 1 parágrafo: por que existem esses duelos (torneio, honra, prêmio, vingança)
CONTEXTO: 1 parágrafo: o clima desta luta agora e as regras especiais da arena, se houver
ESTILO DAS IMAGENS: tags EM INGLÊS para um gerador de imagens, numa linha`);
    const r = lerCampos(t, ["nome", "genero", "descricao", "historia", "contexto", "estilo das imagens"]);
    if (!r.nome && !r.descricao) throw new Error("A IA respondeu num formato inesperado.");
    const limpa = s => String(s || "").replace(/^["'*]+|["'*]+$/g, "").trim();
    if (r.nome) m.nome = limpa(linhas(r.nome)[0]);
    if (r.genero) m.genero = limpa(linhas(r.genero)[0]);
    ["descricao", "historia", "contexto"].forEach(k => { if (r[k]) m[k] = r[k].trim(); });
    if (r["estilo das imagens"]) m.estiloImagem = limpa(linhas(r["estilo das imagens"])[0]);
    // O único lugar do mundo: a própria arena
    m.locais = [{ id: Dados.novoId(), nome: m.nome, descricao: m.descricao, detalhes: m.contexto || "" }];
    return m.nome;
  }
  if (passo.k === "lutadores") {
    const antes = new Set(m.npcs.map(n => n.id));
    const info = await gerarVarios(m, "npcs", qtd.lutadores, `${pedido}\nIMPORTANTE: estes NPCs são LUTADORES que vão duelar nesta arena. Cada um com estilo de luta, arma e personalidade bem diferentes e marcantes.`);
    m.npcs.filter(n => !antes.has(n.id)).forEach(n => { n.lutador = true; n.revelado = true; equilibrarFicha(m, n); });
    return info;
  }
  if (passo.k === "basico") {
    const t = await Api.texto(`Você vai criar um mundo completo e original para um RPG de mesa, a partir do pedido do jogador.

PEDIDO DO JOGADOR:
${corta(pedido, 1500)}

Siga o pedido com fidelidade e complete com criatividade o que ele não disser. Português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
NOME: o nome do mundo (até 5 palavras)
GÊNERO: uma linha (ex.: fantasia sombria com intriga política)
DESCRIÇÃO: 1 a 2 parágrafos: como é este mundo
HISTÓRIA: 2 parágrafos: o passado, eras, guerras e lendas
CONTEXTO: 1 a 2 parágrafos: o que está acontecendo agora, os conflitos e o tom da aventura
ESTILO DAS IMAGENS: tags EM INGLÊS para um gerador de imagens, numa linha (ex.: dark fantasy oil painting, dramatic lighting, detailed)`);
    const r = lerCampos(t, ["nome", "genero", "descricao", "historia", "contexto", "estilo das imagens"]);
    if (!r.nome && !r.descricao) throw new Error("A IA respondeu num formato inesperado.");
    const limpa = s => String(s || "").replace(/^["'*]+|["'*]+$/g, "").trim();
    if (r.nome) m.nome = limpa(linhas(r.nome)[0]);
    if (r.genero) m.genero = limpa(linhas(r.genero)[0]);
    ["descricao", "historia", "contexto"].forEach(k => { if (r[k]) m[k] = r[k].trim(); });
    if (r["estilo das imagens"]) m.estiloImagem = limpa(linhas(r["estilo das imagens"])[0]);
    return m.nome;
  }
  if (passo.k === "regras") {
    await gerarRegras(m, pedido);
    if (ehArena(m)) { // arena: só Vida (nada de ouro, fome...) e pontos iguais para todos
      const v = rasVida(m);
      m.rastreadores = v ? [v] : m.rastreadores.slice(0, 1);
      m.criacao = { ...ARENA_CRIACAO };
    }
    return `${m.atributos.length} atributos, ${m.habilidades.length} habilidades, ${m.rastreadores.length} rastreadores`;
  }
  if (["locais", "npcs", "lore", "itens"].includes(passo.k)) return gerarVarios(m, passo.k, qtd[passo.k], pedido);
  if (passo.k === "capa") {
    await fazerCapa(m);
    return "pronta";
  }
  if (passo.k === "retratos") {
    const alvos = m.npcs.filter(n => n.aparencia && !n.retrato);
    let feitos = 0;
    for (const n of alvos) {
      passo.info = `${feitos + 1} de ${alvos.length}: ${n.nome}`;
      render();
      try {
        const pr = await promptRetrato(m, n);
        n.retrato = await Api.imagem(pr, { formato: "Portrait", rotulo: `🖼️ Retrato: ${n.nome}` });
        n.retratoPrompt = pr;
        feitos++;
        Dados.salvar();
      } catch (e) {
        if (e.cancelado) throw e; // um retrato que falhou não para os outros
      }
    }
    return `${feitos} de ${alvos.length} retrato(s)`;
  }
}

// ⚔️ Tela de criar uma arena (do zero ou com IA)
function telaCriarArena() {
  const q = { lutadores: 3, retratos: true, capa: true, ...(E.qtdArena || {}) };
  return `<nav class="nav"><button class="aba" data-a="ir" data-t="mundos">← Meus mundos</button><button class="aba" data-a="escolherModo" data-m="">↩ Trocar o tipo</button></nav>
    <h2>⚔️ Criar mundo de combate</h2>
    <div class="escolha-criacao">
      <div class="card opcao-criar">
        <h3>✍️ Criar do zero</h3>
        <p>Você descreve a arena e cria os lutadores. Já vem com regras equilibradas para duelo (${ARENA_CRIACAO.pontosAtr} pontos de atributos e ${ARENA_CRIACAO.pontosHab} de habilidades para cada lutador).</p>
        <button data-a="criarArenaZero">✍️ Começar do zero</button>
      </div>
      <div class="card opcao-criar destaque">
        <h3>✨ Criar com IA</h3>
        <p>Conte como é a arena e que tipo de luta você quer. A IA cria a arena, as regras e os lutadores NPC (com os mesmos pontos que os jogadores).</p>
        <textarea id="pedidoMundo" rows="5" placeholder="Ex.: Um torneio de samurais num templo em chamas, à noite, com chuva. Lutadores com espadas, lanças e magia de raio. Clima de anime, golpes exagerados.">${esc(E.pedidoMundo || "")}</textarea>
        <div class="nums"><label class="num">🤖 Lutadores NPC<input type="number" id="q-lutadores" min="0" max="8" value="${q.lutadores}"></label></div>
        <label class="check"><input type="checkbox" id="qCapa" ${q.capa ? "checked" : ""}> 🏰 Gerar a capa da arena</label>
        <label class="check"><input type="checkbox" id="qRetratos" ${q.retratos ? "checked" : ""}> 🎨 Gerar os retratos dos lutadores (demora mais)</label>
        <button class="grande" data-a="criarArenaIa">✨ Criar arena com IA</button>
      </div>
    </div>`;
}
// Roda os passos da criação com IA, um de cada vez, mostrando o progresso
function rodarCriacao(m, passos, pedido, qtd) {
  E.criacaoIa = { mundoId: m.id, passos };
  E.trabalhando = "criando o mundo";
  render();
  (async () => {
    let parou = false;
    for (const p of passos) {
      if (parou) { p.estado = "erro"; p.info = "não foi feito"; continue; }
      p.estado = "fazendo";
      render();
      try {
        p.info = (await passoCriacao(m, p, pedido, qtd)) || "";
        p.estado = "ok";
      } catch (e) {
        p.estado = "erro";
        if (e.cancelado) { parou = true; p.info = "parado"; } else p.info = e.message;
      }
      Dados.salvar();
      render();
    }
    if (m.nome === "✨ Mundo sendo criado...") m.nome = ehArena(m) ? "Nova arena" : "Novo mundo";
    E.trabalhando = false;
    E.criacaoIa.fim = parou ? "⛔ Criação parada. O que já foi feito ficou salvo no mundo." : "🎉 Mundo pronto! Confira e ajuste o que quiser.";
    Dados.salvar();
    if (E.tela === "criarMundo") render();
  })();
}

// Um mundo de combate novo, já com regras de duelo
function novaArena() {
  const m = Dados.novoMundo();
  m.modo = "combate";
  m.nome = "Nova arena";
  m.npcAuto = false;
  m.criacao = { ...ARENA_CRIACAO };
  m.rastreadores = m.rastreadores.filter(r => r.id === "vida");
  garantirLocalArena(m);
  return m;
}

function telaCriarMundo() {
  const c = E.criacaoIa;
  if (c) {
    const icone = { espera: "⬜", fazendo: "⏳", ok: "✅", erro: "⚠️" };
    return `<h2>✨ Criando o mundo com IA</h2>
      <div class="card"><ul class="passos">${c.passos.map(p => `<li class="${p.estado}">${icone[p.estado]} ${esc(p.rot)}${p.info ? ` <span class="sub">— ${esc(p.info)}</span>` : ""}</li>`).join("")}</ul>
      ${c.fim
        ? `<p><b>${esc(c.fim)}</b></p>
           <button data-a="abrirMundo" data-id="${c.mundoId}" data-t="editor">🌍 Ver e ajustar o mundo</button>
           <button data-a="abrirMundo" data-id="${c.mundoId}" data-t="personagens">🧙 Criar personagens</button>
           <button class="aba" data-a="ir" data-t="mundos">← Meus mundos</button>`
        : `<p class="sub">Isso leva alguns minutos (são vários pedidos para a IA). Pode deixar esta tela aberta.</p>
           <button class="perigo" data-a="cancelarIa">⛔ Parar</button>`}</div>`;
  }
  // 1º passo: escolher o modo
  if (!E.modoCriar) {
    return `<nav class="nav"><button class="aba" data-a="ir" data-t="mundos">← Meus mundos</button></nav>
      <h2>Que tipo de mundo?</h2>
      <div class="escolha-modo">
        <button class="card modo-card" data-a="escolherModo" data-m="jornada">
          <span class="modo-icone">🗺️</span><h3>Jornada</h3>
          <p>Uma aventura com história, lugares para explorar, NPCs, missões e níveis. O mestre narra e o grupo decide o caminho.</p></button>
        <button class="card modo-card" data-a="escolherModo" data-m="combate">
          <span class="modo-icone">⚔️</span><h3>Mundo de combate</h3>
          <p>Uma arena só para duelos. Cada lutador joga no seu turno (jogadores e NPCs), todos com os mesmos pontos, e o último de pé vence.</p></button>
      </div>`;
  }
  if (E.modoCriar === "combate") return telaCriarArena();
  const q = { locais: 4, npcs: 4, lore: 4, itens: 3, retratos: true, capa: true, ...(E.qtdMundo || {}) };
  return `<nav class="nav"><button class="aba" data-a="ir" data-t="mundos">← Meus mundos</button><button class="aba" data-a="escolherModo" data-m="">↩ Trocar o tipo</button></nav>
    <h2>🗺️ Criar mundo de Jornada</h2>
    <div class="escolha-criacao">
      <div class="card opcao-criar">
        <h3>✍️ Criar do zero</h3>
        <p>Você preenche tudo do seu jeito: nome, história, locais, NPCs, regras... Os botões ✨ IA ajudam campo por campo quando quiser.</p>
        <button data-a="criarDoZero">✍️ Começar do zero</button>
      </div>
      <div class="card opcao-criar destaque">
        <h3>✨ Criar com IA</h3>
        <p>Conte como você quer o mundo e a IA preenche <b>tudo</b>: nome, descrição, história, contexto, estilo das imagens, regras, locais, NPCs, lorebook e itens. Depois você pode mudar o que quiser.</p>
        <textarea id="pedidoMundo" rows="5" placeholder="Ex.: Um mundo pós-apocalíptico no sertão nordestino, 50 anos depois de uma praga. Cidades muradas, cangaceiros mutantes e uma seita que adora o sol. Tom sério, com um pouco de humor. Quero magia rara e perigosa.">${esc(E.pedidoMundo || "")}</textarea>
        <h4>Quantos de cada?</h4>
        <div class="nums">
          <label class="num">🗺️ Locais<input type="number" id="q-locais" min="0" max="${MAX_CRIAR}" value="${q.locais}"></label>
          <label class="num">👥 NPCs<input type="number" id="q-npcs" min="0" max="${MAX_CRIAR}" value="${q.npcs}"></label>
          <label class="num">📚 Lorebook<input type="number" id="q-lore" min="0" max="${MAX_CRIAR}" value="${q.lore}"></label>
          <label class="num">🗝️ Itens<input type="number" id="q-itens" min="0" max="${MAX_CRIAR}" value="${q.itens}"></label>
        </div>
        <label class="check"><input type="checkbox" id="qCapa" ${q.capa ? "checked" : ""}> 🏰 Gerar a capa do mundo</label>
        <label class="check"><input type="checkbox" id="qRetratos" ${q.retratos ? "checked" : ""}> 🎨 Gerar os retratos dos NPCs (demora mais)</label>
        <button class="grande" data-a="criarMundoIa">✨ Criar mundo com IA</button>
      </div>
    </div>`;
}

// Executa uma tarefa da IA mostrando "trabalhando" e tratando erros.
async function comIa(btn, rotulo, fn) {
  if (E.trabalhando) { alert("Espere a IA terminar a tarefa atual."); return; }
  E.trabalhando = rotulo;
  if (btn) { btn.disabled = true; btn.textContent = "⏳ " + rotulo + "..."; }
  if (E.tela === "jogo") render();
  try { await fn(); }
  catch (e) { if (!e.cancelado) alert("Algo deu errado: " + e.message); }
  finally { E.trabalhando = false; Dados.salvar(); render(); }
}

// ================= 🌐 Multiplayer (salas do modo duelo) =================
// O anfitrião roda tudo; os convidados veem a partida e mandam as ações dos lutadores deles.
const ACOES_CONVIDADO = ["agir", "reagir", "sairSala", "pronto", "sugerirLutador",
  "novoLutador", "editarLutador", "cancelarLutador", "salvarLutador", "escolherLutador", "apagarLutador",
  "fotoLutador", "tirarFotoLutador", "descreverLutador"];
// Um "crachá" por ABA do navegador (assim dá para testar com duas janelas no mesmo computador;
// recarregar a mesma aba mantém o crachá e o lutador continua sendo seu)
const ID_JOGADOR = (() => {
  try {
    let id = sessionStorage.getItem("rpgMestreIA.jogadorId");
    if (!id) { id = "j" + Math.random().toString(36).slice(2, 12); sessionStorage.setItem("rpgMestreIA.jogadorId", id); }
    return id;
  } catch { return "j" + Math.random().toString(36).slice(2, 12); }
})();

// ----- 🧙 Lutadores salvos e quem escolheu qual -----
// m.sessao.lobby.escolhas = { idDoJogador: idDoLutador, anfitriao: idDoLutador }
const HOST = "anfitriao";
const meuId = () => (E.convidado ? E.convidado.jogadorId : HOST);
function escolhas(m) {
  m.sessao.lobby = m.sessao.lobby || { prontos: {} };
  m.sessao.lobby.prontos = m.sessao.lobby.prontos || {};
  return (m.sessao.lobby.escolhas = m.sessao.lobby.escolhas || {});
}
const quemEscolheu = (m, pcId) => Object.keys(escolhas(m)).find(k => escolhas(m)[k] === pcId);
const duelando = m => !!(m && m.sessao.duelo && !m.sessao.duelo.fim && m.sessao.mensagens.length);
const jogadoresSala = () => (E.convidado ? E.convidado.jogadores || [] : Object.values((E.sala && E.sala.jogadores) || {}));
const nomeJogador = id => (id === HOST ? "o anfitrião" : (jogadoresSala().find(j => j.id === id) || {}).nome || "outro jogador");

// Quem controla este lutador nesta tela? (quem selecionou ele no lobby; sem sala, o anfitrião controla todos)
function controlaPc(pc, m = mundo()) {
  if (!pc || !m) return false;
  if (E.convidado) return escolhas(m)[E.convidado.jogadorId] === pc.id;
  if (!E.sala) return true;
  const q = quemEscolheu(m, pc.id);
  return !q || q === HOST;
}
const nomeDono = (pc, m) => {
  const q = pc && quemEscolheu(m, pc.id);
  return !q || q === HOST ? "o anfitrião" : nomeJogador(q);
};

// ----- Anfitrião -----
// Foto da partida para mandar aos convidados (sem coisas pesadas ou que só o anfitrião precisa)
function fotoSala() {
  const m = Dados.mundos.find(x => x.id === E.sala.mundoId);
  if (!m) return null;
  // As fotos guardadas no jogo vão por um caminho separado (publicarFotos); aqui vai só "foto:id"
  const semFoto = x => (ehFoto(x.retrato) ? { ...x, retrato: "foto:" + refFoto(x) } : x);
  const leve = { ...m, personagens: m.personagens.map(semFoto), npcs: m.npcs.map(semFoto), lore: [], itens: [], historia: "", pedidoIa: "", sessao: { ...m.sessao, mensagens: m.sessao.mensagens.slice(-80) } };
  const foto = { v: 1, codigo: E.sala.codigo, t: Date.now(), trabalhando: E.trabalhando || "", jogadores: Object.values(E.sala.jogadores), mundo: leve };
  // Tira as "fotos" de desfazer (antes) e imagens guardadas dentro do jogo (data:...), que deixariam a mensagem enorme
  return JSON.stringify(foto, (k, v) => (k === "antes" ? undefined : typeof v === "string" && v.startsWith("data:") && v.length > 3000 ? "" : v));
}
let tPublicar = null;
function publicarSala() {
  if (!E.sala) return;
  clearTimeout(tPublicar);
  tPublicar = setTimeout(() => { if (!E.sala) return; const f = fotoSala(); if (f) Sala.publicarEstado(f); publicarFotos(); }, 250);
}
// O nome da foto muda quando a foto muda (assim o convidado sabe que precisa da nova)
const refFoto = x => x.id + "~" + x.retrato.length;
// 📷 Manda cada foto uma vez só, em tamanho pequeno (e de novo quando um convidado pede)
async function publicarFotos(pedidas = []) {
  const sala = E.sala, m = sala && Dados.mundos.find(x => x.id === sala.mundoId);
  if (!m) return;
  const fotos = (sala.fotos = sala.fotos || {});
  const com = [...m.personagens, ...m.npcs].filter(x => ehFoto(x.retrato));
  Object.keys(fotos).filter(r => !com.some(x => refFoto(x) === r)).forEach(r => delete fotos[r]);
  for (const x of com) {
    const url = x.retrato, r = refFoto(x), f = fotos[r];
    if (f && (!pedidas.includes(r) || Date.now() - f.quando < 3000)) continue; // já foi
    const nova = (fotos[r] = { quando: Date.now(), mini: f && f.mini });
    try {
      nova.mini = nova.mini || (url.length <= FOTO_LETRAS_SALA ? url : await Api.reduzirImagem(await blobDe(url), 480, FOTO_LETRAS_SALA));
      if (E.sala !== sala) return; // fechou a sala no meio
      Sala.publicarFoto(r, nova.mini);
    } catch { delete fotos[r]; }
  }
}
// Convidado: troca "foto:id" pela foto que chegou
function porFotos(c) {
  if (!c || !c.mundo) return;
  [...c.mundo.personagens, ...c.mundo.npcs].forEach(x => {
    if (String(x.retrato || "").startsWith("foto:")) x.fotoRef = x.retrato.slice(5);
    if (x.fotoRef) x.retrato = (c.fotos && c.fotos[x.fotoRef]) || "";
  });
  // Falta alguma? Espera um pouquinho (pode estar chegando) e pede ao anfitrião
  if (c.tFotos) return;
  c.tFotos = setTimeout(() => {
    c.tFotos = null;
    if (E.convidado !== c || !c.mundo) return;
    const faltam = [...c.mundo.personagens, ...c.mundo.npcs].map(x => x.fotoRef).filter(r => r && !(c.fotos && c.fotos[r]));
    if (!faltam.length || (c.pediuFotos || 0) >= 20) return;
    c.pediuFotos = (c.pediuFotos || 0) + 1;
    Sala.enviarAcao({ tipo: "fotos", jogadorId: c.jogadorId, nome: c.nome, refs: faltam });
    porFotos(c); // confere de novo daqui a pouco
  }, c.pediuFotos ? 4000 : 800);
}
// De vez em quando manda de novo (para quem entra saber que o anfitrião continua aqui)
setInterval(() => { if (E.sala) publicarSala(); }, 30000);

// O anfitrião recebe e confere o que um convidado quer fazer
function processarAcaoRemota(d) {
  if (!E.sala || !d || !d.jogadorId || d.jogadorId === ID_JOGADOR) return;
  const m = Dados.mundos.find(x => x.id === E.sala.mundoId);
  if (!m) return;
  const novo = !E.sala.jogadores[d.jogadorId];
  E.sala.jogadores[d.jogadorId] = { id: d.jogadorId, nome: corta(String(d.nome || "Jogador").trim() || "Jogador", 30), visto: Date.now() };
  const aviso = texto => Sala.avisar(d.jogadorId, texto);
  const s = m.sessao, duelo = s.duelo;

  const esc_ = escolhas(m), j = E.sala.jogadores[d.jogadorId];
  if (d.tipo === "oi") {
    // Quem volta para a sala recupera o lutador que tinha criado (se ninguém pegou)
    if (!esc_[d.jogadorId]) {
      const seu = m.personagens.find(p => p.donoId === d.jogadorId && !quemEscolheu(m, p.id));
      if (seu) esc_[d.jogadorId] = seu.id;
    }
    if (novo) { addMsg(m, { tipo: "sistema", texto: `🌐 ${j.nome} entrou na sala.` }); Efeitos.aviso(`🌐 ${j.nome} entrou!`); render(); }
    else publicarSala();
    return;
  }
  if (d.tipo === "lutador") {
    if (duelando(m)) return aviso("Espere este duelo acabar para criar ou mudar lutadores.");
    const f = d.ficha || {};
    const nome = corta(String(f.nome || "").trim(), 40);
    if (!nome) return aviso("Dê um nome ao lutador.");
    let p = d.pcId ? m.personagens.find(x => x.id === d.pcId) : null;
    if (d.pcId && (!p || p.donoId !== d.jogadorId)) return aviso("Você só pode editar os lutadores que você criou.");
    const eraNovo = !p;
    if (!p) { p = Dados.novoPersonagem(m); Object.assign(p, { donoId: d.jogadorId, criadoPor: j.nome }); m.personagens.push(p); }
    const aparenciaAntes = p.aparencia;
    Object.assign(p, { nome, conceito: corta(String(f.conceito || ""), 200), aparencia: corta(String(f.aparencia || ""), 600), historia: corta(String(f.historia || ""), 1200) });
    m.atributos.forEach(a => (p.atributos[a.id] = Number(f.atributos && f.atributos[a.id]) || 1));
    m.habilidades.forEach(h => (p.habilidades[h.id] = Number(f.habilidades && f.habilidades[h.id]) || 0));
    if (f.fotoMudou) aplicarFoto(p, f.foto && f.foto.length <= FOTO_LETRAS_SALA ? f.foto : "");
    equilibrarFicha(m, p); // mesmos pontos de todo mundo, nem mais nem menos
    p.morto = false;
    if (eraNovo) esc_[d.jogadorId] = p.id; // quem cria já fica com ele selecionado
    if (esc_[d.jogadorId] === p.id) s.lobby.prontos[d.jogadorId] = false; // mudou o lutador: marca "pronto" de novo
    addMsg(m, { tipo: "sistema", texto: `${eraNovo ? "🧙 Novo lutador salvo" : "✏️ Lutador atualizado"}: ${p.nome} (por ${j.nome})` });
    Dados.salvar();
    if (p.aparencia && (!p.retrato || p.aparencia !== aparenciaAntes)) retratoAuto(m, p);
    render();
    return aviso(eraNovo ? `✅ ${p.nome} foi salvo e já está selecionado!` : `✅ ${p.nome} atualizado!`);
  }
  if (d.tipo === "escolher") {
    if (duelando(m)) return aviso("Espere este duelo acabar para trocar de lutador.");
    if (!d.pcId) { delete esc_[d.jogadorId]; s.lobby.prontos[d.jogadorId] = false; render(); return; }
    const p = m.personagens.find(x => x.id === d.pcId);
    if (!p) return aviso("Esse lutador não existe mais.");
    const q = quemEscolheu(m, p.id);
    if (q && q !== d.jogadorId && (q === HOST || jogadorAtivo(q))) return aviso(`${p.nome} já foi escolhido por ${nomeJogador(q)}.`);
    if (q && q !== d.jogadorId) delete esc_[q]; // quem tinha escolhido saiu da sala
    esc_[d.jogadorId] = p.id;
    s.lobby.prontos[d.jogadorId] = false;
    Dados.salvar();
    render();
    return;
  }
  if (d.tipo === "apagar") {
    if (duelando(m)) return aviso("Espere este duelo acabar.");
    const p = m.personagens.find(x => x.id === d.pcId);
    if (!p || p.donoId !== d.jogadorId) return aviso("Você só pode apagar os lutadores que você criou.");
    apagarDoLobby(m, p);
    addMsg(m, { tipo: "sistema", texto: `🗑️ ${j.nome} apagou o lutador ${p.nome}.` });
    Dados.salvar();
    render();
    return;
  }
  if (d.tipo === "sugerir") {
    // A IA do anfitrião ajuda o convidado a montar o lutador (um pedido por vez para cada jogador)
    E.sala.pedindoIa = E.sala.pedindoIa || {};
    if (E.sala.pedindoIa[d.jogadorId]) return;
    E.sala.pedindoIa[d.jogadorId] = true;
    const f = d.ficha && typeof d.ficha === "object" ? d.ficha : {};
    const ficha = { nome: corta(String(f.nome || ""), 40), conceito: corta(String(f.conceito || ""), 200), aparencia: corta(String(f.aparencia || ""), 600),
      historia: corta(String(f.historia || ""), 1200), atributos: { ...(f.atributos || {}) }, habilidades: { ...(f.habilidades || {}) } };
    sugerirFichaLutador(m, ficha)
      .then(sug => Sala.responder(d.jogadorId, { ficha: sug }))
      .catch(e => Sala.responder(d.jogadorId, { erroIa: e.cancelado ? "O pedido para a IA foi cancelado." : "A IA não conseguiu agora: " + e.message }))
      .finally(() => { if (E.sala) delete E.sala.pedindoIa[d.jogadorId]; });
    return;
  }
  if (d.tipo === "fotos") { if (Array.isArray(d.refs)) publicarFotos(d.refs); return; }
  if (d.tipo === "descrever") {
    // 👁️ O convidado não tem Gemini: a IA do anfitrião olha a foto para ele
    const erro = texto => Sala.responder(d.jogadorId, { erroFoto: texto });
    if (!ehFoto(d.foto) || d.foto.length > FOTO_LETRAS_SALA) return erro("Não consegui ler essa foto.");
    if (!Api.podeVerFoto()) return erro("Nem você nem o anfitrião têm a chave do Gemini, que é a IA que enxerga fotos. Escreva a aparência à mão.");
    E.sala.vendoFoto = E.sala.vendoFoto || {};
    if (E.sala.vendoFoto[d.jogadorId]) return;
    E.sala.vendoFoto[d.jogadorId] = true;
    aparenciaDaFoto(m, d.foto)
      .then(aparencia => Sala.responder(d.jogadorId, { aparencia }))
      .catch(e => erro("A IA não conseguiu descrever: " + e.message))
      .finally(() => { if (E.sala) delete E.sala.vendoFoto[d.jogadorId]; });
    return;
  }
  if (d.tipo === "pronto") {
    if (duelando(m)) return;
    if (!esc_[d.jogadorId]) return aviso("Selecione um lutador antes de marcar pronto.");
    s.lobby.prontos[d.jogadorId] = !!d.valor;
    if (d.valor) Efeitos.aviso(`✅ ${j.nome} está pronto!`);
    Dados.salvar();
    render();
    return;
  }
  if (d.tipo === "agir") {
    if (!duelando(m)) return aviso("O duelo ainda não começou.");
    if (E.trabalhando) return aviso("Espere: o mestre ainda está narrando.");
    const p = m.personagens.find(x => x.id === d.pcId);
    if (!p || esc_[d.jogadorId] !== p.id) return aviso("Esse lutador não é seu.");
    if (duelo.atual !== p.id) return aviso("Ainda não é a sua vez.");
    // Faz a jogada como se fosse aqui
    Object.assign(E, { mundoId: m.id, tela: "jogo", teste: "auto", rascunho: corta(String(d.texto || ""), 1000) });
    s.ativo = m.personagens.indexOf(p);
    return A.agir();
  }
  if (d.tipo === "reagir") {
    const a = s.ataques && s.ataques[0];
    const alvo = a && m.personagens.find(x => x.id === a.alvoId);
    if (!a || a.nivelAtk == null || !alvo || esc_[d.jogadorId] !== alvo.id) return aviso("Não tem nenhum ataque esperando a sua reação.");
    if (E.trabalhando) return aviso("Espere: o mestre ainda está narrando.");
    Object.assign(E, { mundoId: m.id, tela: "jogo" });
    return A.reagir({ r: d.r });
  }
}

// Caixinha da sala (anfitrião), em cima dos controles do duelo
function caixaSala(m) {
  if (E.convidado) return "";
  if (!E.sala || E.sala.mundoId !== m.id) {
    return `<div class="caixa-sala"><button class="aba" data-a="criarSala" ${E.sala ? "disabled" : ""}>🌐 Criar sala online</button>
      <span class="sub">${E.sala ? "Você já tem uma sala aberta em outro mundo." : "Seus amigos entram com um código e jogam com os próprios lutadores."}</span></div>`;
  }
  const js = Object.values(E.sala.jogadores);
  return `<div class="caixa-sala ativa">🌐 Sala online: <b class="codigo-sala">${E.sala.codigo}</b>
    <button class="mini aba" data-a="copiarCodigo" title="Copiar o código">📋</button>
    <span class="sub">${js.length ? "Jogadores: " + js.map(j => esc(j.nome) + (Date.now() - j.visto > 75000 ? " (saiu?)" : "")).join(", ") : "Mande o código para seus amigos (eles clicam em 🌐 Entrar numa sala)."}</span>
    <span class="espaco"></span><button class="mini perigo" data-a="fecharSala">Fechar sala</button></div>`;
}

// ----- Convidado -----
function aoEstadoConvidado(d) {
  const c = E.convidado;
  if (!c || !d) return;
  if (d.fechada) { c.fechada = true; c.mundo = null; render(); return; }
  if (!d.mundo) return;
  Object.assign(c, { mundo: d.mundo, jogadores: d.jogadores || [], trabalhandoHost: d.trabalhando || "", t: d.t || Date.now(), fechada: false });
  porFotos(c);
  if (c.animando) { c.pendente = true; return; } // espera o dado terminar de girar
  // Janela escondida (atrás de outra janela ou em outra aba): o navegador pausa as animações.
  // Guarda a novidade e mostra tudo (com animação) quando a janela aparecer de novo.
  if (document.hidden) { c.esperandoVer = true; return; }
  mostrarConvidado();
}
document.addEventListener("visibilitychange", () => {
  const c = E.convidado;
  if (!document.hidden && c && c.esperandoVer && !c.animando) {
    c.esperandoVer = false;
    setTimeout(mostrarConvidado, 150); // um instantinho para a janela terminar de aparecer
  }
});
function mostrarConvidado() {
  const c = E.convidado;
  if (!c || !c.mundo) return render();
  c.pendente = false;
  c.esperandoVer = false;
  const ms = c.mundo.sessao.mensagens;
  const novos = ms.filter(x => !c.vistos.has(x.id));
  ms.forEach(x => c.vistos.add(x.id));
  const dado = c.iniciado ? novos.filter(x => x.tipo === "dado" && x.dado).pop() : null; // na entrada não anima o que já passou
  // 💥 Efeitos que no anfitrião acontecem na hora: aqui são descobertos pelas mensagens novas
  const fx = [];
  if (c.iniciado) {
    novos.filter(x => x.tipo === "sistema").forEach(x => {
      const t = x.texto || "";
      if (/CONTRA-ATACOU/.test(t)) fx.push(() => Efeitos.golpe("contra"));
      else if (/ESQUIVOU/.test(t)) fx.push(() => Efeitos.golpe("esquiva"));
      else if (/DEFENDEU/.test(t)) fx.push(() => Efeitos.golpe("defesa"));
      else if (/sofreu \d+ de dano/.test(t)) fx.push(() => Efeitos.golpe("dano"));
      if (/🏆/.test(t)) fx.push(() => { Efeitos.nivel(); Efeitos.aviso(t.replace(/\n.*/s, "").slice(0, 40)); });
      if (/entrou na sala|Novo lutador salvo/.test(t)) fx.push(() => Efeitos.aviso(t.slice(0, 40)));
    });
  }
  // 💀 Quem acabou de morrer (para o efeito de morte no cartão)
  c.mortos = c.mortos || new Set();
  [...c.mundo.personagens, ...c.mundo.npcs].forEach(x => {
    if (x.morto && !c.mortos.has(x.id)) { c.mortos.add(x.id); if (c.iniciado) (E.fxMorte = E.fxMorte || []).push(x.id); }
    if (!x.morto) c.mortos.delete(x.id);
  });
  c.iniciado = true;
  E.trabalhando = c.trabalhandoHost || false; // mostra o "⏳" do anfitrião e trava os botões enquanto isso
  const tocar = () => fx.forEach(f => { try { f(); } catch {} });
  if (dado && E.tela === "salaConvidado") {
    E.rolando = dado.id;
    c.animando = true;
    render();
    animarDado(dado).then(() => { c.animando = false; if (c.pendente) mostrarConvidado(); else render(); tocar(); });
  } else { render(); tocar(); }
}
// Rascunho da ficha que está sendo montada nesta tela (convidado ou anfitrião)
const rascunhoLutador = () => (E.convidado ? E.convidado.rascunhoFicha : E.rascunhoHost);
function lutadorEmBranco(m, nome = "") {
  const f = { nome, conceito: "", aparencia: "", historia: "", foto: "", atributos: {}, habilidades: {} };
  m.atributos.forEach(a => (f.atributos[a.id] = cfgCriacao(m).atrBase));
  m.habilidades.forEach(h => (f.habilidades[h.id] = 0));
  return f;
}
const fichaParaRascunho = p => ({ nome: p.nome, conceito: p.conceito, aparencia: p.aparencia, historia: p.historia, foto: p.fotoEnviada ? p.retrato : "", atributos: { ...p.atributos }, habilidades: { ...p.habilidades } });
// Coloca (ou tira, se vazia) a foto enviada pela pessoa numa ficha
function aplicarFoto(p, foto) {
  if (ehFoto(foto)) { p.retrato = foto; p.fotoEnviada = true; }
  else if (p.fotoEnviada) { p.retrato = ""; delete p.fotoEnviada; }
  else return;
  delete p.retratoPrompt; // o prompt era da imagem antiga
  delete p.visual;
}

// ✨ A IA completa a ficha de um lutador (só os campos vazios; e os pontos, se ninguém mexeu neles ainda)
async function sugerirFichaLutador(m, f) {
  const vazio = k => !String(f[k] || "").trim();
  const semPontos = gastosAtr(m, f) === 0 && gastosHab(m, f) === 0;
  const instr = `Você está ajudando um jogador a criar um LUTADOR para duelos nesta arena:
${resumoMundo(m)}

O QUE O JOGADOR JÁ ESCREVEU (respeite e use como base):
Nome: ${f.nome || "(vazio)"}
Conceito: ${f.conceito || "(vazio)"}
Aparência: ${f.aparencia || "(vazio)"}
Personalidade e história: ${f.historia || "(vazio)"}

Complete o lutador de forma criativa, marcante e coerente com a arena. Português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
NOME: o nome (e um apelido de lutador, se combinar)
CONCEITO: estilo de luta e arma, numa linha
APARÊNCIA: 2 frases bem visuais (corpo, rosto, cabelo, roupa, arma)
HISTÓRIA: 2 a 3 frases: personalidade, jeito de falar e por que luta
${semPontos ? formatoStats(m) : ""}`;
  const r = lerCampos(await Api.texto(instr), ["nome", "conceito", "aparencia", "historia", "atributos", "habilidades", "rastreadores"]);
  const limpa = s => String(s || "").replace(/^["'*]+|["'*]+$/g, "").trim();
  const out = { atributos: { ...f.atributos }, habilidades: { ...f.habilidades } };
  if (vazio("nome") && r.nome) out.nome = limpa(linhas(r.nome)[0]).slice(0, 40);
  ["conceito", "aparencia", "historia"].forEach(k => { if (vazio(k) && r[k]) out[k] = limpa(r[k]); });
  if (semPontos && (r.atributos || r.habilidades)) {
    const tmp = { atributos: {}, habilidades: {}, rastreadores: {} };
    aplicarStats(m, tmp, [r.atributos, r.habilidades].filter(Boolean).join("\n"));
    equilibrarFicha(m, tmp); // sempre exatamente os pontos da arena
    out.atributos = tmp.atributos;
    out.habilidades = tmp.habilidades;
  }
  return out;
}
// Junta a sugestão no rascunho, sem apagar o que a pessoa escreveu enquanto a IA pensava
function juntarSugestao(f, s) {
  ["nome", "conceito", "aparencia", "historia"].forEach(k => { if (s[k] && !String(f[k] || "").trim()) f[k] = s[k]; });
  if (s.atributos) f.atributos = { ...s.atributos };
  if (s.habilidades) f.habilidades = { ...s.habilidades };
}

// ----- 🏠 Sala de espera (antes da partida) -----
const jogadorAtivo = id => !!(E.sala && E.sala.jogadores[id] && Date.now() - E.sala.jogadores[id].visto < 75000);
// Tira um lutador da lista (e da escolha de quem estava com ele)
function apagarDoLobby(m, p) {
  m.personagens = m.personagens.filter(x => x !== p);
  const e = escolhas(m);
  Object.keys(e).forEach(k => { if (e[k] === p.id) { delete e[k]; delete m.sessao.lobby.prontos[k]; } });
}
// 🏠 LOBBY: quem está na sala + lutadores salvos (cada jogador seleciona um) + pronto / começar
function painelEspera(m, dis) {
  const host = !E.convidado, eu = meuId();
  const esc_ = escolhas(m), prontos = m.sessao.lobby.prontos;
  const jogadores = jogadoresSala();
  const nomePc = id => { const p = m.personagens.find(x => x.id === id); return p ? p.nome : ""; };
  const editando = host ? E.editandoHost : E.convidado.editando;
  const npcs = m.npcs.filter(n => n.lutador && n.nome);

  // 👥 Quem está na sala
  const linhaHost = `<li><span class="quem">👑 ${host ? "Você (anfitrião)" : "Anfitrião"}</span>
    <span>${esc_[HOST] ? `<b>${esc(nomePc(esc_[HOST]))}</b>` : `<span class="sub">sem lutador (só assiste)</span>`}</span>
    <span class="status ok">👑</span></li>`;
  const linhas = jogadores.map(j => {
    const p = esc_[j.id] && nomePc(esc_[j.id]);
    const saiu = host && !jogadorAtivo(j.id);
    const pronto = !!prontos[j.id] && p;
    return `<li class="${saiu ? "saiu" : ""}"><span class="quem">🌐 ${esc(j.nome)}${!host && j.id === eu ? " (você)" : ""}</span>
      <span>${p ? `<b>${esc(p)}</b>` : `<span class="sub">escolhendo o lutador...</span>`}</span>
      <span class="status ${pronto ? "ok" : ""}">${saiu ? "📴 saiu?" : pronto ? "✅ Pronto" : "⏳ não está pronto"}</span></li>`;
  }).join("");
  const linhaNpcs = npcs.length ? `<li><span class="quem">🤖 NPCs</span><span>${npcs.map(n => esc(n.nome)).join(", ")}</span><span class="status ok">✅</span></li>` : "";

  // 🧙 Lutadores salvos
  const cards = m.personagens.filter(p => p.nome.trim()).map(p => {
    const q = quemEscolheu(m, p.id), meu = q === eu, ocupado = q && !meu;
    const podeMexer = host || p.donoId === eu;
    const criador = p.criadoPor || (p.donoId ? "um jogador" : "anfitrião");
    return `<div class="lutador-card ${meu ? "meu" : ""} ${ocupado ? "ocupado" : ""}">
      ${p.retrato ? `<img src="${esc(p.retrato)}" alt="">` : `<div class="sem-foto">${esc(p.nome.trim().charAt(0).toUpperCase())}</div>`}
      <div class="lc-info"><b>${esc(p.nome)}</b>
        <div class="sub">${esc(corta(p.conceito, 80))}</div>
        <div class="sub ini-atr">${esc(m.atributos.map(a => `${a.nome.slice(0, 3)} ${valAtr(p, a)}`).join(" · "))}</div>
        <div class="sub">criado por ${esc(criador)}</div></div>
      <div class="lc-acoes">
        ${meu ? `<button class="aba ativa" data-a="escolherLutador" data-id="" title="Clique para tirar a seleção">✔ Selecionado</button>`
          : ocupado ? `<span class="sub">🔒 com ${esc(nomeJogador(q))}</span>`
          : `<button data-a="escolherLutador" data-id="${p.id}" ${dis}>Selecionar</button>`}
        ${podeMexer ? `<button class="mini aba" data-a="editarLutador" data-id="${p.id}" title="Editar" ${dis}>✏️</button><button class="mini perigo" data-a="apagarLutador" data-id="${p.id}" title="Apagar" ${dis}>🗑️</button>` : ""}
      </div></div>`;
  }).join("");
  const form = editando ? formLutador(m, host ? E.rascunhoHost : E.convidado.rascunhoFicha, { titulo: editando === "novo" ? "🧙 Criar lutador" : "✏️ Editar lutador" }) : "";
  const novo = editando ? "" : `<button class="lutador-card novo" data-a="novoLutador" ${dis}><span>➕</span>Criar lutador</button>`;

  // Rodapé: pronto (convidado) ou começar (anfitrião)
  const ativos = jogadores.filter(j => !host || jogadorAtivo(j.id));
  const nProntos = ativos.filter(j => prontos[j.id] && esc_[j.id]).length;
  let rodape;
  if (host) {
    const todos = nProntos === ativos.length;
    rodape = `<div class="acoes-principais rodape-lobby"><span class="sub">${ativos.length ? `${nProntos} de ${ativos.length} jogador(es) pronto(s)` : "Mande o código da sala para seus amigos entrarem."}</span>
      <span class="espaco"></span>
      <button class="grande ${todos ? "" : "aba"}" data-a="comecarDuelo" ${dis}>${todos ? "⚔️ Começar a partida" : "⚔️ Começar mesmo assim"}</button></div>`;
  } else {
    const pronto = !!prontos[eu];
    rodape = `<div class="acoes-principais rodape-lobby">${esc_[eu]
      ? `<button class="grande ${pronto ? "aba" : ""}" data-a="pronto">${pronto ? "❌ Não estou pronto" : "✅ Estou pronto!"}</button>
         <span class="sub">Lutando com <b>${esc(nomePc(esc_[eu]))}</b>. Quando todos estiverem prontos, o anfitrião começa a partida.</span>`
      : `<span class="sub">👉 Crie um lutador ou selecione um da lista para poder marcar "pronto".</span>`}</div>`;
  }
  return `<div class="sala-espera"><h3>🏠 Lobby</h3>
    <div class="lobby">
      <div class="lobby-sala"><h4>👥 Na sala</h4><ul class="lista-espera">${linhaHost}${linhas}${linhaNpcs}</ul></div>
      <div class="lobby-lutadores"><h4>🧙 Lutadores salvos</h4>${form}<div class="grade-lutadores">${novo}${cards}</div></div>
    </div>${rodape}</div>`;
}

// Ficha de lutador (convidado manda para o anfitrião; anfitrião salva direto)
function formLutador(m, f = rascunhoLutador(), o = {}) {
  const c = E.convidado || {}, cr = cfgCriacao(m);
  o = { acao: "salvarLutador", cancelar: "cancelarLutador", titulo: "⚔️ Monte o seu lutador", ...o };
  const gA = gastosAtr(m, f), gH = gastosHab(m, f);
  const pensando = E.convidado ? E.convidado.pedindoIa : E.trabalhando === "a IA está montando o lutador";
  return `<div class="card form-lutador">
    <div class="rot"><h3>${o.titulo}</h3>
      <button class="ia" data-a="sugerirLutador" ${pensando ? "disabled" : ""} title="A IA preenche os campos vazios (e distribui os pontos, se você ainda não mexeu neles)">${pensando ? "⏳ a IA está pensando..." : "✨ Completar com IA"}</button></div>
    <p class="sub">Todos os lutadores têm os mesmos pontos: ${cr.pontosAtr} de atributos e ${cr.pontosHab} de habilidades, distribuídos como você quiser (no máximo ${MAX_VALOR} em cada). Pontos que sobrarem são colocados sozinhos no que você tiver de mais forte.</p>
    <div class="campo"><div class="rot"><label>Nome</label></div><input data-cv="nome" value="${esc(f.nome)}" placeholder="Ex.: Akira, a Lâmina Rubra"></div>
    <div class="campo"><div class="rot"><label>Conceito / estilo de luta</label></div><input data-cv="conceito" value="${esc(f.conceito)}" placeholder="Ex.: samurai veloz que luta com duas espadas"></div>
    <div class="foto-lutador">${f.foto ? `<img src="${esc(f.foto)}" alt="Foto do lutador">` : `<div class="sem-foto-form">📷</div>`}
      <div><b>Foto do lutador</b> <span class="sub">(opcional; sem foto, a IA desenha pela aparência)</span>
        <div class="foto-botoes"><button class="aba" data-a="fotoLutador">📷 ${f.foto ? "Trocar foto" : "Enviar foto"}</button>
        ${f.foto ? `<button class="ia" data-a="descreverLutador" ${c.vendoFoto || E.trabalhando ? "disabled" : ""}>${c.vendoFoto ? "⏳ a IA está olhando..." : "👁️ Descrever com IA"}</button>
          <button class="mini perigo" data-a="tirarFotoLutador" title="Tirar a foto">🗑️</button>` : ""}</div>
        <p class="sub">🔓 Na sala online a foto passa por um canal público. Prefira desenhos ou imagens que não sejam de pessoas reais.</p></div></div>
    <div class="campo"><div class="rot"><label>Aparência (vira o retrato)</label></div><textarea data-cv="aparencia" rows="2">${esc(f.aparencia)}</textarea></div>
    <div class="campo"><div class="rot"><label>Personalidade e história</label></div><textarea data-cv="historia" rows="2">${esc(f.historia)}</textarea></div>
    <h4>Atributos · <span class="pts" id="pts-cv-atr">${textoPontos(cr.pontosAtr - gA)}</span></h4>
    <div class="stats-grade">${m.atributos.map(a => stat(a.nome, `atributos.${a.id}`, valAtr(f, a), cr.atrBase, cr.atrMaxCriacao, { attr: "data-cv" })).join("")}</div>
    <h4>Habilidades · <span class="pts" id="pts-cv-hab">${textoPontos(cr.pontosHab - gH)}</span></h4>
    <div class="stats-grade">${m.habilidades.map(h => stat(h.nome, `habilidades.${h.id}`, valHab(f, h), 0, cr.habMaxCriacao, { attr: "data-cv", sub: siglaAtr(m, h) })).join("")}</div>
    <div class="acoes-principais"><button class="grande" data-a="${o.acao}">⚔️ Salvar lutador</button>
      ${o.cancelar ? `<button class="aba" data-a="${o.cancelar}">Cancelar</button>` : ""}</div>
  </div>`;
}
function telaConvidado() {
  const c = E.convidado;
  if (!c) return "";
  const velho = c.t && Date.now() - c.t > 80000;
  const topo = `<nav class="nav"><span class="pilula">🌐 Sala <b>${esc(c.codigo)}</b></span><span class="sub">você: <b>${esc(c.nome)}</b></span>
    ${c.mundo ? `<strong class="titulo-mundo">${esc(c.mundo.nome)}</strong>` : ""}<span class="espaco"></span>
    <button class="perigo" data-a="sairSala">🚪 Sair da sala</button></nav>
    ${velho ? `<p class="aviso">⚠️ O anfitrião não dá sinal há algum tempo. Talvez ele tenha fechado o jogo.</p>` : ""}`;
  if (c.fechada) return topo + `<div class="card"><h3>🚪 A sala foi fechada</h3><p>O anfitrião fechou esta sala. Clique em "Sair da sala".</p></div>`;
  const m = c.mundo;
  if (!m) return topo + `<div class="card"><h3>⏳ Conectando na sala ${esc(c.codigo)}...</h3><p class="sub">Se demorar, confira o código e se o anfitrião está com a sala aberta (ele precisa estar com o jogo aberto).</p></div>`;
  // Sem duelo acontecendo: o lobby (criar, salvar e selecionar lutadores; marcar pronto)
  // (depois que um duelo termina, fica na tela da vitória até o anfitrião voltar para o lobby ou pedir revanche)
  if (!m.sessao.duelo) return topo + `<div class="card">${painelEspera(m, E.trabalhando ? "disabled" : "")}</div>`;
  const meuPc = escolhas(m)[c.jogadorId];
  const aviso = !meuPc || !m.sessao.duelo.ordem.some(o => o.id === meuPc)
    ? `<p class="aviso">👀 Você está assistindo este duelo. Quando ele acabar, você volta para o lobby.</p>` : "";
  return topo + aviso + telaJogo(m);
}

// ================= Ações dos botões =================
const A = {
  cancelarIa() {
    const n = Api.cancelarTudo();
    E.trabalhando = false;
    render();
    const el = $("#status-jogo");
    if (el) el.textContent = n ? "⛔ Pedido cancelado. Pode tentar de novo." : "⛔ Fila da IA destravada. Pode tentar de novo.";
  },
  // ➕ Criar novo mundo: abre a tela com as duas opções (do zero / com IA)
  novoMundo() {
    if (!E.criacaoIa || E.criacaoIa.fim) E.criacaoIa = null; // se uma criação estiver rodando, mostra o progresso
    E.modoCriar = null; // começa escolhendo o tipo: Jornada ou Mundo de combate
    E.tela = "criarMundo";
    render();
  },
  criarDoZero() {
    const m = Dados.novoMundo();
    Dados.mundos.unshift(m);
    Dados.salvar();
    Object.assign(E, { mundoId: m.id, tela: "editor", aba: "basico" });
    render();
  },
  // ✨ A IA cria o mundo inteiro a partir do pedido do usuário
  criarMundoIa() {
    if (E.trabalhando) { alert("Espere a IA terminar a tarefa atual."); return; }
    const pedido = ($("#pedidoMundo")?.value || "").trim();
    if (pedido.length < 10) { alert("Escreva como você quer o mundo (algumas frases já bastam)."); return; }
    const q = k => clamp(parseInt($("#q-" + k)?.value, 10) || 0, 0, MAX_CRIAR);
    const qtd = { locais: q("locais"), npcs: q("npcs"), lore: q("lore"), itens: q("itens") };
    const retratos = !!$("#qRetratos")?.checked, capa = !!$("#qCapa")?.checked;
    E.pedidoMundo = pedido;
    E.qtdMundo = { ...qtd, retratos, capa };

    const m = Dados.novoMundo();
    m.nome = "✨ Mundo sendo criado...";
    m.pedidoIa = pedido;
    Dados.mundos.unshift(m);
    Dados.salvar();
    const passos = [
      { k: "basico", rot: "📜 Nome, descrição, história e contexto" },
      { k: "regras", rot: "⚙️ Regras: atributos, habilidades e rastreadores" },
      qtd.locais && { k: "locais", rot: `🗺️ ${qtd.locais} locais` },
      qtd.npcs && { k: "npcs", rot: `👥 ${qtd.npcs} NPCs com ficha` },
      qtd.lore && { k: "lore", rot: `📚 ${qtd.lore} fichas de lorebook` },
      qtd.itens && { k: "itens", rot: `🗝️ ${qtd.itens} itens importantes` },
      capa && { k: "capa", rot: "🏰 Capa do mundo" },
      retratos && qtd.npcs && { k: "retratos", rot: "🎨 Retratos dos NPCs" },
    ].filter(Boolean).map(p => ({ ...p, estado: "espera", info: "" }));
    rodarCriacao(m, passos, pedido, qtd);
  },

  // 🌐 Anfitrião: abre uma sala online para o mundo de combate atual
  criarSala() {
    const m = mundo();
    if (!ehArena(m)) { alert("Por enquanto, o multiplayer funciona só no ⚔️ Mundo de combate."); return; }
    if (E.sala) { alert("Você já tem uma sala aberta."); return; }
    const s = m.sessao;
    if (s.duelo && !s.duelo.fim && s.mensagens.length && !confirm("Abrir a sala online encerra o duelo atual e volta para a sala de espera. Continuar?")) return;
    // Começa na sala de espera: ninguém está lutando, ninguém está pronto
    Object.assign(s, { duelo: null, ataques: [], resultadosCombate: [], lobby: { prontos: {} } });
    const codigo = Sala.criar();
    E.sala = { codigo, mundoId: m.id, jogadores: {} };
    addMsg(m, { tipo: "sistema", texto: `🌐 Sala online aberta! Código: ${codigo}\nSeus amigos abrem o jogo, clicam em "🌐 Entrar numa sala" e digitam esse código. Todos montam o lutador e marcam "✅ Pronto".` });
    Dados.salvar();
    render();
  },
  fecharSala() {
    if (!E.sala || !confirm("Fechar a sala online? Os convidados saem da partida.")) return;
    const m = Dados.mundos.find(x => x.id === E.sala.mundoId);
    Sala.sair();
    E.sala = null;
    if (m) { addMsg(m, { tipo: "sistema", texto: "🌐 Sala online fechada." }); Dados.salvar(); }
    render();
  },
  copiarCodigo() {
    if (!E.sala) return;
    try { navigator.clipboard.writeText(E.sala.codigo); Efeitos.aviso("📋 Código copiado!"); }
    catch { prompt("Copie o código da sala:", E.sala.codigo); }
  },
  // 🌐 Convidado: entra na sala de alguém
  entrarSala() {
    if (E.sala) { alert("Você está com uma sala aberta como anfitrião. Feche ela antes de entrar na sala de outra pessoa."); return; }
    const cod = Sala.limparCodigo(prompt("Código da sala (o anfitrião te passa, ex.: LOBO-4821):") || "");
    if (!/^[A-Z]{4}-\d{4}$/.test(cod)) { if (cod) alert("Código inválido. Ele tem 4 letras e 4 números, ex.: LOBO-4821."); return; }
    let nomeSalvo = "";
    try { nomeSalvo = localStorage.getItem("rpgMestreIA.nomeJogador") || ""; } catch {}
    const nome = (prompt("Seu nome (os outros jogadores vão ver):", nomeSalvo) || "").trim().slice(0, 30);
    if (!nome) return;
    try { localStorage.setItem("rpgMestreIA.nomeJogador", nome); } catch {}
    E.convidado = { codigo: cod, jogadorId: ID_JOGADOR, nome, mundo: null, vistos: new Set(), jogadores: [] };
    Object.assign(E, { tela: "salaConvidado", rascunho: "", trabalhando: false });
    Sala.entrar(cod, ID_JOGADOR);
    // Diz "oi" ao entrar e de vez em quando (o anfitrião sabe que você continua aqui)
    const oi = () => E.convidado && Sala.enviarAcao({ tipo: "oi", jogadorId: ID_JOGADOR, nome });
    setTimeout(oi, 1500);
    E.convidado.tOi = setInterval(oi, 25000);
    render();
  },
  sairSala() {
    if (!E.convidado) return;
    if (!confirm("Sair da sala?")) return;
    clearInterval(E.convidado.tOi);
    Sala.sair();
    E.convidado = null;
    Object.assign(E, { tela: "mundos", trabalhando: false, rascunho: "", rolando: null });
    render();
  },
  // ✨ Completar o lutador com IA (convidado pede para o anfitrião; anfitrião faz aqui mesmo)
  sugerirLutador() {
    const m = mundo(), f = rascunhoLutador();
    if (!m || !f) return;
    const completo = ["nome", "conceito", "aparencia", "historia"].every(k => String(f[k] || "").trim()) && (gastosAtr(m, f) > 0 || gastosHab(m, f) > 0);
    if (completo) { alert("Tudo já está preenchido. Apague algum campo (ou zere os pontos) para a IA preencher."); return; }
    if (E.convidado) {
      E.convidado.pedindoIa = true;
      Sala.enviarAcao({ tipo: "sugerir", jogadorId: E.convidado.jogadorId, nome: E.convidado.nome, ficha: { ...f, foto: undefined } });
      render();
      // se o anfitrião não responder, libera o botão de novo
      setTimeout(() => { if (E.convidado && E.convidado.pedindoIa) { E.convidado.pedindoIa = false; render(); } }, 90000);
      return;
    }
    return comIa(null, "a IA está montando o lutador", async () => {
      const sug = await sugerirFichaLutador(m, f);
      juntarSugestao(f, sug);
    });
  },
  // 📷 Foto do lutador (fica no rascunho até clicar em Salvar)
  fotoLutador() {
    const f = rascunhoLutador();
    if (!f) return;
    escolherFoto(E.convidado ? 480 : 640, E.convidado ? FOTO_LETRAS_SALA : Infinity, url => { f.foto = url; f.fotoMudou = true; render(); });
  },
  tirarFotoLutador() {
    const f = rascunhoLutador();
    if (!f) return;
    f.foto = ""; f.fotoMudou = true;
    render();
  },
  descreverLutador() {
    const m = mundo(), f = rascunhoLutador(), c = E.convidado;
    if (!m || !f || !ehFoto(f.foto)) return;
    if (String(f.aparencia || "").trim() && !confirm("A IA vai trocar o texto da Aparência pelo que ela vir na foto. Continuar?")) return;
    if (!Api.podeVerFoto()) {
      if (!c) { alert(SEM_GEMINI); return; }
      c.vendoFoto = f; // sem chave aqui: pede para a IA do anfitrião
      Sala.enviarAcao({ tipo: "descrever", jogadorId: c.jogadorId, nome: c.nome, foto: f.foto });
      render();
      setTimeout(() => { if (E.convidado === c && c.vendoFoto === f) { c.vendoFoto = null; render(); alert("O anfitrião não respondeu. Tente de novo."); } }, 90000);
      return;
    }
    return comIa(null, "a IA está olhando a foto", async () => { f.aparencia = await aparenciaDaFoto(m, f.foto); });
  },
  // ✅ Convidado: marca / desmarca "pronto" na sala de espera
  pronto() {
    const c = E.convidado, m = c && c.mundo;
    if (!m) return;
    const atual = !!(m.sessao.lobby && m.sessao.lobby.prontos && m.sessao.lobby.prontos[c.jogadorId]);
    Sala.enviarAcao({ tipo: "pronto", jogadorId: c.jogadorId, nome: c.nome, valor: !atual });
    // mostra na hora (o anfitrião confirma em seguida)
    m.sessao.lobby = m.sessao.lobby || { prontos: {} };
    m.sessao.lobby.prontos[c.jogadorId] = !atual;
    render();
  },
  // 🏠 Anfitrião: depois do duelo, volta todo mundo para a sala de espera
  voltarEspera() {
    const m = mundo();
    if (!m) return;
    Object.assign(m.sessao, { duelo: null, ataques: [], resultadosCombate: [] });
    escolhas(m); m.sessao.lobby.prontos = {}; // as seleções continuam, o "pronto" zera
    m.personagens.forEach(p => { p.morto = false; encherVida(m, p); });
    m.npcs.forEach(n => { if (n.lutador) { n.morto = false; encherVida(m, n); } });
    addMsg(m, { tipo: "sistema", texto: "🏠 De volta à sala de espera: dá para mudar os lutadores. Marquem \"✅ Pronto\" para a próxima partida." });
    Dados.salvar();
    render();
  },
  // 🧙 LOBBY: criar / editar / salvar / selecionar / apagar lutadores (convidado manda para o anfitrião; anfitrião faz aqui)
  novoLutador() {
    const m = mundo();
    if (!m) return;
    if (E.convidado) { E.convidado.rascunhoFicha = lutadorEmBranco(m, ""); E.convidado.editando = "novo"; }
    else { E.rascunhoHost = lutadorEmBranco(m); E.editandoHost = "novo"; }
    render();
  },
  editarLutador(d) {
    const m = mundo(), p = m && m.personagens.find(x => x.id === d.id);
    if (!p) return;
    if (E.convidado) {
      if (p.donoId !== E.convidado.jogadorId) { alert("Você só pode editar os lutadores que você criou."); return; }
      E.convidado.rascunhoFicha = fichaParaRascunho(p);
      E.convidado.editando = p.id;
    } else { E.rascunhoHost = fichaParaRascunho(p); E.editandoHost = p.id; }
    render();
  },
  cancelarLutador() {
    if (E.convidado) E.convidado.editando = null;
    else { E.editandoHost = null; E.rascunhoHost = null; }
    render();
  },
  salvarLutador() {
    const m = mundo(), f = rascunhoLutador();
    if (!m || !f) return;
    const cr = cfgCriacao(m);
    if (!String(f.nome || "").trim()) { alert("Dê um nome ao lutador."); return; }
    if (gastosAtr(m, f) > cr.pontosAtr || gastosHab(m, f) > cr.pontosHab) { alert("Passou do limite de pontos. Tire alguns antes de salvar."); return; }
    if (E.convidado) {
      const c = E.convidado;
      Sala.enviarAcao({ tipo: "lutador", jogadorId: c.jogadorId, nome: c.nome, pcId: c.editando !== "novo" ? c.editando : null,
        ficha: { ...f, foto: f.fotoMudou ? f.foto : undefined } }); // a foto só vai se mudou
      c.editando = null;
      Efeitos.aviso("⚔️ Lutador enviado!");
      render();
      return;
    }
    let p = E.editandoHost !== "novo" && m.personagens.find(x => x.id === E.editandoHost);
    const eraNovo = !p;
    if (!p) { p = Dados.novoPersonagem(m); p.criadoPor = "anfitrião"; m.personagens.push(p); }
    const aparenciaAntes = p.aparencia;
    Object.assign(p, { nome: f.nome.trim().slice(0, 40), conceito: f.conceito || "", aparencia: f.aparencia || "", historia: f.historia || "" });
    m.atributos.forEach(a => (p.atributos[a.id] = Number(f.atributos[a.id]) || 1));
    m.habilidades.forEach(h => (p.habilidades[h.id] = Number(f.habilidades[h.id]) || 0));
    if (f.fotoMudou) aplicarFoto(p, f.foto);
    equilibrarFicha(m, p);
    p.morto = false;
    if (eraNovo && E.sala) escolhas(m)[HOST] = p.id; // quem cria já fica com ele selecionado
    E.editandoHost = null;
    E.rascunhoHost = null;
    Dados.salvar();
    if (p.aparencia && (!p.retrato || p.aparencia !== aparenciaAntes)) retratoAuto(m, p);
    render();
  },
  // Seleciona o lutador com que vai jogar (id vazio = tira a seleção)
  escolherLutador(d) {
    const m = mundo();
    if (!m) return;
    if (E.convidado) {
      const c = E.convidado;
      Sala.enviarAcao({ tipo: "escolher", jogadorId: c.jogadorId, nome: c.nome, pcId: d.id || null });
      // mostra na hora (o anfitrião confirma em seguida)
      if (d.id) escolhas(m)[c.jogadorId] = d.id; else delete escolhas(m)[c.jogadorId];
      escolhas(m); m.sessao.lobby.prontos[c.jogadorId] = false;
      render();
      return;
    }
    const e = escolhas(m);
    if (!d.id) { delete e[HOST]; render(); return; }
    const q = quemEscolheu(m, d.id);
    if (q && q !== HOST && jogadorAtivo(q)) { alert(`Esse lutador já foi escolhido por ${nomeJogador(q)}.`); return; }
    if (q && q !== HOST) delete e[q];
    e[HOST] = d.id;
    Dados.salvar();
    render();
  },
  apagarLutador(d) {
    const m = mundo(), p = m && m.personagens.find(x => x.id === d.id);
    if (!p || !confirm(`Apagar o lutador ${p.nome}? A ficha dele some da lista.`)) return;
    if (E.convidado) {
      if (p.donoId !== E.convidado.jogadorId) { alert("Você só pode apagar os lutadores que você criou."); return; }
      Sala.enviarAcao({ tipo: "apagar", jogadorId: E.convidado.jogadorId, nome: E.convidado.nome, pcId: p.id });
      return;
    }
    apagarDoLobby(m, p);
    Dados.salvar();
    render();
  },

  // 📤 Salva todos os mundos num arquivo .json (as chaves de IA NÃO vão junto: elas não ficam nos mundos)
  exportarMundos() {
    if (!Dados.mundos.length) { alert("Você ainda não tem mundos para exportar."); return; }
    const blob = new Blob([JSON.stringify({ app: "rpg-mestre-ia", versao: 1, exportadoEm: new Date().toISOString(), mundos: Dados.mundos })], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rpg-mestre-ia-mundos-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  // 📥 Carrega mundos de um arquivo exportado
  importarMundos() {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,application/json";
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      let dados;
      try { dados = JSON.parse(await f.text()); } catch { alert("Esse arquivo não é um arquivo de mundos válido."); return; }
      const lista = Array.isArray(dados) ? dados : dados && Array.isArray(dados.mundos) ? dados.mundos : null;
      if (!lista || !lista.length) { alert("Não achei nenhum mundo nesse arquivo."); return; }
      const repetidos = lista.filter(w => Dados.mundos.some(x => x.id === w.id));
      const substituir = repetidos.length
        ? confirm(`${repetidos.length} mundo(s) desse arquivo já existe(m) aqui (${repetidos.map(w => w.nome).join(", ")}).\n\nOK = substituir pelos do arquivo · Cancelar = manter os daqui e importar só os novos`)
        : false;
      let n = 0;
      for (const w of lista) {
        if (!w || typeof w !== "object") continue;
        const velho = !w.escala100, hsVelho = !w.habSozinha, e20Velho = !w.escala20;
        const novo = Object.assign(Dados.novoMundo(), w);
        novo.escala100 = !velho;
        novo.habSozinha = !hsVelho;
        novo.escala20 = !e20Velho;
        migrarEscala100(novo); // arquivo exportado num sistema antigo: converte
        migrarHabSozinha(novo);
        migrarEscala20(novo);
        const i = Dados.mundos.findIndex(x => x.id === novo.id);
        if (i >= 0) { if (substituir) { Dados.mundos[i] = novo; n++; } }
        else { Dados.mundos.push(novo); n++; }
      }
      Dados.salvar();
      render();
      alert(`📥 ${n} mundo(s) importado(s)!`);
    };
    inp.click();
  },

  // Escolhe o tipo de mundo na tela de criação (jornada / combate; vazio = voltar à escolha)
  escolherModo(d) { E.modoCriar = d.m || null; render(); },
  // ⚔️ Arena do zero
  criarArenaZero() {
    const m = novaArena();
    Dados.mundos.unshift(m);
    Dados.salvar();
    Object.assign(E, { mundoId: m.id, tela: "editor", aba: "basico" });
    render();
  },
  // ⚔️ Arena com IA: arena + regras + lutadores NPC (pontos iguais) + capa + retratos
  criarArenaIa() {
    if (E.trabalhando) { alert("Espere a IA terminar a tarefa atual."); return; }
    const pedido = ($("#pedidoMundo")?.value || "").trim();
    if (pedido.length < 10) { alert("Escreva como você quer a arena (algumas frases já bastam)."); return; }
    const qtd = { lutadores: clamp(parseInt($("#q-lutadores")?.value, 10) || 0, 0, 8) };
    const retratos = !!$("#qRetratos")?.checked, capa = !!$("#qCapa")?.checked;
    E.pedidoMundo = pedido;
    E.qtdArena = { ...qtd, retratos, capa };
    const m = novaArena();
    m.nome = "✨ Mundo sendo criado...";
    m.pedidoIa = pedido;
    Dados.mundos.unshift(m);
    Dados.salvar();
    const passos = [
      { k: "basico", rot: "🏟️ A arena: nome, cenário e clima da luta" },
      { k: "regras", rot: "⚙️ Regras de combate: atributos e habilidades" },
      qtd.lutadores && { k: "lutadores", rot: `🤖 ${qtd.lutadores} lutadores NPC (pontos iguais aos dos jogadores)` },
      capa && { k: "capa", rot: "🏰 Capa da arena" },
      retratos && qtd.lutadores && { k: "retratos", rot: "🎨 Retratos dos lutadores" },
    ].filter(Boolean).map(p => ({ ...p, estado: "espera", info: "" }));
    rodarCriacao(m, passos, pedido, qtd);
  },
  abrirMundo(d) { Object.assign(E, { mundoId: d.id, tela: d.t, aba: "basico", rascunho: "", teste: "auto" }); render(); },
  apagarMundo(d) {
    const m = Dados.mundos.find(x => x.id === d.id);
    if (!confirm(`Apagar o mundo "${m.nome}"? Isso não pode ser desfeito.`)) return;
    Dados.mundos = Dados.mundos.filter(x => x.id !== d.id);
    Dados.salvar();
    render();
  },
  ir(d) { E.tela = d.t; render(); },
  aba(d) { E.aba = d.t; render(); },
  adicionar(d) {
    const m = mundo(), item = Dados.novoItem(d.lista, m);
    // Personagem criado com a aventura já em andamento: pode montar a ficha até entrar nela
    if (d.lista === "personagens" && m.sessao.mensagens.length && !ehArena(m)) item.novoNaAventura = true;
    if (d.lista === "npcs" && ehArena(m)) Object.assign(item, { lutador: true, revelado: true }); // na arena, NPC novo já é lutador
    m[d.lista].unshift(item);
    Dados.salvar();
    render();
  },

  // ✅ Personagem novo entra na aventura em andamento (a ficha fica travada)
  entrarAventura(d) {
    const m = mundo(), p = m.personagens[+d.i];
    if (!p) return;
    if (!p.nome.trim()) { alert("Dê um nome ao personagem primeiro."); return; }
    const prob = problemaPontos(m, p);
    if (prob === "passou") { alert("Este personagem passou do limite de pontos do nível 1. Ajuste antes de entrar."); return; }
    if (prob === "sobrando" && !confirm("Ainda sobram pontos de criação sem usar. Entrar mesmo assim?")) return;
    if (!confirm(`${p.nome} vai entrar na aventura e a ficha dele fica travada. Continuar?`)) return;
    delete p.novoNaAventura;
    p.atributosIniciais = { ...p.atributos };
    Object.assign(p, { nivel: 1, xp: 0, pontos: 0 });
    encherVida(m, p);
    // Começa no local escolhido; se não escolheu, junto de quem estiver jogando agora
    const companheiro = m.personagens.find(x => x !== p && !x.novoNaAventura && x.localId);
    p.localId = m.locais.some(l => l.id === p.localInicial) ? p.localInicial : companheiro ? companheiro.localId : "";
    const l = localDe(m, p);
    addMsg(m, { tipo: "sistema", texto: `🧙 ${p.nome} entrou para o grupo e agora faz parte da aventura.${l ? ` 📍 Está em: ${l.nome}` : ""}` });
    Dados.salvar();
    render();
  },
  remover(d) {
    if (!confirm("Remover este item?")) return;
    mundo()[d.lista].splice(+d.i, 1);
    Dados.salvar();
    render();
  },

  sugerir(d, btn) {
    const m = mundo(), c = d.campo;
    const pedidos = {
      nome: "o NOME do mundo (só o nome, até 5 palavras)",
      genero: "o ESTILO/GÊNERO do mundo (uma linha curta, ex.: fantasia sombria com intriga política)",
      descricao: "a DESCRIÇÃO do mundo (1 a 2 parágrafos)",
      historia: "a HISTÓRIA do mundo: eras, guerras e lendas importantes (2 a 3 parágrafos)",
      contexto: "o CONTEXTO ATUAL: o que está acontecendo agora, os conflitos e o tom da aventura (1 a 2 parágrafos)",
      estiloImagem: "o ESTILO VISUAL das imagens, EM INGLÊS, como tags para um gerador de imagens (ex.: dark fantasy oil painting, dramatic lighting, detailed). Só as tags, numa linha",
    };
    return comIa(btn, "pensando", async () => {
      const atual = m[c];
      const instr = `Você está ajudando a criar um mundo para um RPG de mesa.

O QUE JÁ FOI DEFINIDO:
${resumoMundo(m, c)}

TAREFA: escreva ${pedidos[c]}. ${atual ? `Já existe este texto; melhore e complete mantendo as ideias dele: "${corta(atual, 1500)}"` : "Seja criativo e coerente com o que já foi definido."}
Escreva em português do Brasil${c === "estiloImagem" ? " (menos as tags, que são em inglês)" : ""}. Responda SOMENTE com o texto pedido, sem título e sem comentários.`;
      let t = await Api.texto(instr);
      if (["nome", "genero", "estiloImagem"].includes(c)) t = linhas(t)[0] || t;
      m[c] = t.replace(/^["'*]+|["'*]+$/g, "").trim();
    });
  },

  criarIa(d, btn) {
    const m = mundo(), tipo = d.tipo;
    const ideia = ($("#ideia-" + tipo)?.value || "").trim();
    const cfg = cfgCriar(m, tipo, ideia);
    return comIa(btn, "criando", async () => {
      const existentes = tipo === "lore" ? m.lore.map(l => l.titulo) : m[tipo].map(x => x.nome);
      const instr = `Você está ajudando a criar um mundo para um RPG de mesa.

O MUNDO:
${resumoMundo(m)}

TAREFA: crie ${cfg.oque}${ideia ? `, com esta ideia: ${ideia}` : ""}. Não repita: ${existentes.filter(Boolean).join(", ") || "nada ainda"}.
Escreva em português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
${cfg.formato}`;
      const t = await Api.texto(instr);
      const r = lerCampos(t, cfg.chaves);
      if (!Object.keys(r).length) throw new Error("A IA respondeu num formato inesperado. Tente de novo.");
      m[tipo].unshift({ ...Dados.novoItem(tipo, m), ...cfg.montar(r) });
    });
  },

  sugerirRegras(d, btn) {
    const m = mundo();
    if (!confirm("A IA vai substituir os atributos, habilidades e rastreadores atuais. Continuar?")) return;
    return comIa(btn, "criando regras", () => gerarRegras(m));
  },

  retrato(d, btn) {
    const m = mundo();
    const obj = m[d.lista][+d.i];
    const desc = [obj.aparencia, obj.papel || obj.conceito].filter(Boolean).join(". ");
    if (!desc) { alert("Escreva primeiro a aparência (ou o papel/conceito) para a IA saber o que desenhar."); return; }
    if (obj.fotoEnviada && !confirm("O desenho da IA vai ficar no lugar da foto que você enviou. Continuar?")) return;
    return comIa(btn, "desenhando", async () => {
      const prompt = await promptRetrato(m, obj);
      obj.retrato = await Api.imagem(prompt, { formato: "Portrait", rotulo: `🖼️ Retrato: ${obj.nome || "personagem"}` });
      obj.retratoPrompt = prompt;
      delete obj.fotoEnviada;
    });
  },

  // 📷 Usa uma imagem da pessoa como retrato (fica guardada só neste navegador)
  enviarFoto(d) {
    const m = mundo(), obj = m && m[d.lista] && m[d.lista][+d.i];
    if (!obj) return;
    escolherFoto(640, Infinity, url => {
      const antes = { retrato: obj.retrato, retratoPrompt: obj.retratoPrompt, fotoEnviada: obj.fotoEnviada, visual: obj.visual };
      aplicarFoto(obj, url);
      if (!Dados.salvar()) { Object.assign(obj, antes); Dados.salvar(); render(); return; } // não coube: volta como estava
      render();
      if (Api.podeVerFoto() && !String(obj.aparencia || "").trim() && !E.trabalhando
        && confirm("Foto salva! Quer que a IA olhe a foto e escreva a Aparência?\n\n(A foto é enviada para o Gemini, do Google.)")) A.descreverFoto(d);
    });
  },
  // 👁️ A IA olha o retrato e escreve o campo Aparência
  descreverFoto(d, btn) {
    const m = mundo(), obj = m && m[d.lista] && m[d.lista][+d.i];
    if (!obj || !ehFoto(obj.retrato)) return;
    if (!Api.podeVerFoto()) { alert(SEM_GEMINI); return; }
    if (String(obj.aparencia || "").trim() && !confirm("A IA vai trocar o texto da Aparência pelo que ela vir na foto. Continuar?")) return;
    return comIa(btn, "olhando a foto", async () => { obj.aparencia = await aparenciaDaFoto(m, obj.retrato); });
  },

  sugerirPersonagem(d, btn) {
    const m = mundo();
    const p = m.personagens[+d.i];
    const vazios = [["nome", "NOME"], ["conceito", "CONCEITO"], ["aparencia", "APARÊNCIA"], ["historia", "HISTÓRIA"]].filter(([k]) => !String(p[k] || "").trim());
    if (!vazios.length) { alert("Todos os campos já estão preenchidos. Apague algum para a IA preencher."); return; }
    return comIa(btn, "imaginando", async () => {
      const ja = ["nome", "conceito", "aparencia", "historia"].filter(k => p[k]).map(k => `${k}: ${p[k]}`).join("\n") || "(nada)";
      const instr = `Você está ajudando a criar um personagem de jogador para um RPG neste mundo:
${resumoMundo(m)}

O que o jogador já definiu:
${ja}

Complete os campos que faltam, coerentes com o mundo e com o que já foi definido. Português do Brasil. Responda EXATAMENTE neste formato, sem mais nada:
${vazios.map(([, r]) => `${r}: ...`).join("\n")}
(CONCEITO = uma linha; APARÊNCIA = 1 a 2 frases; HISTÓRIA = um parágrafo curto com a personalidade.)`;
      const r = lerCampos(await Api.texto(instr), ["nome", "conceito", "aparencia", "historia"]);
      vazios.forEach(([k]) => { if (r[k]) p[k] = r[k]; });
    });
  },

  comecar() {
    const m = mundo();
    // Confere os pontos de criação antes de começar
    const cr = cfgCriacao(m);
    const passou = m.personagens.filter(p => gastosAtr(m, p) > cr.pontosAtr || gastosHab(m, p) > cr.pontosHab
      || m.atributos.some(a => valAtr(p, a) > cr.atrMaxCriacao) || m.habilidades.some(h => valHab(p, h) > cr.habMaxCriacao));
    if (passou.length) {
      alert(`Estes personagens passaram do limite de pontos do nível 1: ${passou.map(p => p.nome || "Sem nome").join(", ")}.\nAjuste na tela 🧙 Personagens antes de começar.`);
      return;
    }
    const sobrando = m.personagens.filter(p => gastosAtr(m, p) < cr.pontosAtr || gastosHab(m, p) < cr.pontosHab);
    if (sobrando.length && !confirm(`${sobrando.map(p => p.nome || "Sem nome").join(", ")} ainda tem pontos de criação sem usar. Começar mesmo assim?`)) return;
    m.personagens.forEach(p => {
      p.atributosIniciais = { ...p.atributos };
      encherVida(m, p);
      p.localId = m.locais.some(l => l.id === p.localInicial) ? p.localInicial : "";
    });
    m.npcs.forEach(n => encherVida(m, garantirFicha(n)));
    return comIa(null, "o mestre está preparando a aventura", async () => {
      await narrar(m,
        `INÍCIO DA AVENTURA. Os personagens dos jogadores são: ${nomesGrupo(m)}.${m.personagens.some(p => p.localId)
        ? ` Onde cada um começa: ${m.personagens.map(p => `${p.nome} em ${localDe(m, p) ? localDe(m, p).nome : "(você decide)"}`).join("; ")}.` : ""} Crie a cena de abertura: onde eles estão, o que veem e um gancho que os chame para a aventura. Se estiverem em lugares diferentes, mostre um pouco de cada um.`,
        { antes: fotoFichas(m) });
      await continuarCombate(m);
    });
  },

  // ⚔️ O jogador escolheu como reagir ao ataque
  reagir(d) {
    if (E.convidado) { // 🌐 manda a reação para o anfitrião
      Sala.enviarAcao({ tipo: "reagir", jogadorId: E.convidado.jogadorId, nome: E.convidado.nome, r: d.r });
      E.trabalhando = "enviando a sua reação";
      render();
      return;
    }
    const m = mundo(), s = m.sessao, a = s.ataques && s.ataques[0];
    if (!a || a.nivelAtk == null) return;
    return comIa(null, "resolvendo o combate", async () => {
      const alvo = m.personagens.find(x => x.id === a.alvoId);
      const res = await resolverAtaque(m, {
        atk: quemE(m, a.atacante), alvo: { nome: a.alvoNome, ficha: alvo, pc: true },
        nivelAtk: a.nivelAtk, dano: a.dano, reacao: REACOES[d.r] ? d.r : null,
      });
      s.resultadosCombate = [...(s.resultadosCombate || []), res];
      s.ataques.shift();
      Dados.salvar();
      await seguirDuelo(m); // (fora da arena é só o continuarCombate de sempre)
    });
  },

  // ▶ Continua um combate que ficou parado (ex.: depois de um erro ou cancelamento)
  seguirCombate() {
    const m = mundo();
    return comIa(null, "resolvendo o combate", () => seguirDuelo(m));
  },

  // ⚔️ Arena: começa o duelo (iniciativa, ordem dos turnos e cena de abertura)
  comecarDuelo() {
    const m = mundo(), s = m.sessao;
    // 🌐 Com sala online: só entram lutadores de quem está na sala; avisa se alguém não marcou "pronto"
    if (E.sala && E.sala.mundoId === m.id) {
      if (E.editandoHost) { alert("Salve ou cancele o lutador que você está montando antes de começar."); return; }
      const e = escolhas(m), prontos = s.lobby.prontos;
      const faltam = Object.values(E.sala.jogadores).filter(j => jogadorAtivo(j.id) && !(prontos[j.id] && e[j.id]));
      if (faltam.length && !confirm(`Ainda não estão prontos: ${faltam.map(j => j.nome).join(", ")}.\nComeçar mesmo assim? (quem não tiver lutador selecionado fica assistindo)`)) return;
    }
    // Com sala: lutam só os lutadores SELECIONADOS (pelo anfitrião ou por jogadores que estão na sala). Sem sala: todos.
    const salaAqui = E.sala && E.sala.mundoId === m.id;
    const pcs = m.personagens.filter(p => {
      if (!p.nome.trim()) return false;
      if (!salaAqui) return true;
      const q = quemEscolheu(m, p.id);
      return q === HOST || (q && jogadorAtivo(q));
    });
    const npcs = m.npcs.filter(n => n.lutador && n.nome);
    if (pcs.length + npcs.length < 2) { alert("Um duelo precisa de pelo menos 2 lutadores (personagens dos jogadores e/ou NPCs marcados como ⚔️ lutador)."); return; }
    const passou = pcs.filter(p => problemaPontos(m, p) === "passou");
    if (passou.length) { alert(`Estes lutadores passaram do limite de pontos: ${passou.map(p => p.nome).join(", ")}.\nAjuste na tela 🧙 Personagens (todos precisam ter os mesmos pontos).`); return; }
    const sobrando = pcs.filter(p => problemaPontos(m, p) === "sobrando");
    if (sobrando.length && !confirm(`${sobrando.map(p => p.nome).join(", ")} ainda tem pontos sem usar (vai lutar em desvantagem). Começar mesmo assim?`)) return;
    // Todos começam iguais: NPCs equilibrados nos mesmos pontos, vida cheia, ninguém morto, todos na arena
    const arena = garantirLocalArena(m);
    npcs.forEach(n => { equilibrarFicha(m, n); n.morto = false; n.revelado = true; });
    pcs.forEach(p => { delete p.novoNaAventura; p.atributosIniciais = { ...p.atributos }; p.morto = false; encherVida(m, p); p.localId = arena.id; });
    const ordem = [...pcs.map(f => ({ id: f.id, pc: true, ini: iniciativa(m, f) })), ...npcs.map(f => ({ id: f.id, pc: false, ini: iniciativa(m, f) }))]
      .sort((a, b) => b.ini - a.ini);
    s.mensagens = [];
    s.ataques = [];
    s.resultadosCombate = [];
    s.duelo = { ordem, vez: 0, rodada: 1, atual: null, fim: null };
    addMsg(m, { tipo: "sistema", texto: `⚔️ O DUELO VAI COMEÇAR!\n🎲 Ordem dos turnos (iniciativa): ${ordem.map((o, i) => `${i + 1}. ${fichaLutador(m, o.id).nome} (${o.ini})`).join(" · ")}\n🔔 Rodada 1` });
    Dados.salvar();
    return comIa(null, "o mestre está preparando a arena", async () => {
      await narrar(m, `INÍCIO DO DUELO na arena. Lutadores: ${ordem.map(o => { const f = fichaLutador(m, o.id); return `${f.nome}${f.papel ? ` (${f.papel})` : f.conceito ? ` (${f.conceito})` : ""}`; }).join(", ")}. Apresente a arena e cada lutador entrando (aparência, arma, atitude) e termine no instante em que a luta começa. Ninguém ataca ainda.`, {}, null, { jaAplicado: true });
      await proximoTurno(m);
    });
  },
  // 🔁 Arena: luta de novo com os mesmos lutadores
  revanche() {
    if (!confirm("Começar uma revanche? A luta atual será apagada e todos voltam com a vida cheia.")) return;
    return A.comecarDuelo();
  },

  // ⭐ Gasta um ponto de nível para subir um atributo
  subirAtr(d) {
    const m = mundo(), p = m.personagens[+d.i], a = m.atributos.find(x => x.id === d.atr);
    if (!p || !a || !(p.pontos > 0)) return;
    const max = cfgCombate(m).atrMax;
    if (valAtr(p, a) >= max) { alert(`${a.nome} já está no máximo (${max}).`); return; }
    // Cada clique gasta 1 ponto (+1 no atributo)
    const n = Math.min(1, p.pontos, max - valAtr(p, a));
    const maxAntes = vidaMax(m, p);
    p.atributos[a.id] = valAtr(p, a) + n;
    p.pontos -= n;
    // Constituição: +Vida máxima e a vida atual sobe junto
    const con = atrCon(m), vida = rasVida(m);
    if (con && vida && con.id === a.id) {
      p.rastreadores[vida.id] = clamp(valRas(p, vida) + (vidaMax(m, p) - maxAntes), vida.min, vidaMax(m, p));
    }
    Dados.salvar();
    render();
  },

  agir() {
    // 🌐 Convidado: manda a ação para o anfitrião (é lá que a jogada acontece)
    if (E.convidado) {
      const c = E.convidado, cm = c.mundo, du = cm && cm.sessao.duelo;
      const pc = du && fichaLutador(cm, du.atual);
      const texto = (E.rascunho || "").trim();
      if (!texto) { alert("Escreva o que o seu lutador faz."); return; }
      if (!pc || escolhas(cm)[c.jogadorId] !== pc.id) { alert("Ainda não é a sua vez."); return; }
      Sala.enviarAcao({ tipo: "agir", jogadorId: c.jogadorId, nome: c.nome, pcId: pc.id, texto });
      E.rascunho = "";
      E.trabalhando = "enviando a sua ação";
      render();
      return;
    }
    const m = mundo(), s = m.sessao;
    const acao = (E.rascunho || "").trim();
    if (!acao) { alert("Escreva o que o personagem faz."); return; }
    const p = m.personagens[s.ativo];
    if (p.novoNaAventura) { alert(`${p.nome || "Este personagem"} ainda não entrou na aventura. Vá em 🧙 Personagens, distribua os pontos e clique em ✅ Entrar na aventura.`); return; }
    if (p.morto) { alert(`💀 ${p.nome || "Este personagem"} morreu e não pode mais agir.\nEscolha outro personagem em "Quem age", use ↩ Desfazer, ou crie um personagem novo.`); return; }
    const duelo = ehArena(m) ? s.duelo : null;
    if (ehArena(m)) {
      if (!duelo || duelo.fim) { alert("O duelo não está acontecendo. Comece um novo duelo."); return; }
      if (duelo.atual !== p.id) { const vez = fichaLutador(m, duelo.atual); alert(`Não é a vez de ${p.nome}. Agora é a vez de ${vez ? vez.nome : "outro lutador"}.`); return; }
    }
    return comIa(null, "o mestre está pensando", async () => {
      addMsg(m, { tipo: "jogador", autor: p.nome || "Sem nome", autorId: p.id, texto: acao, antes: fotoFichas(m), localId: p.localId || "" });
      E.rascunho = "";
      render();
      // A IA decide o teste e a dificuldade (se o jogador escolheu o teste, ela só decide a dificuldade)
      const escolhido = E.teste !== "auto" && E.teste !== "nenhum" && refValida(m, E.teste) ? E.teste : null;
      let teste = null;
      if (E.teste !== "nenhum") teste = await decidirTeste(m, p, acao, escolhido);
      let resultado = "nenhum teste foi necessário.", combate = false;
      if (teste) {
        const r = await rolarMostrar(m, p, teste.ref, teste.dc, teste.alvo ? `⚔️ ataca ${teste.alvo}` : undefined);
        resultado = r.paraIa;
        if (teste.alvo) {
          const c = await ataqueDoJogador(m, p, r, teste);
          if (c) { resultado += `\nCOMBATE (já calculado pelas regras; o dano JÁ foi aplicado): ${c}`; combate = true; }
        }
      }
      // 💀 Se o golpe matou alguém, a morte entra na mesma narração
      const mortos = mortesParaNarrar(m), tm = textoMortes(mortos);
      if (tm) resultado += "\n" + tm;
      await narrar(m, `AÇÃO DE ${(p.nome || "jogador").toUpperCase()}: ${acao}\nRESULTADO: ${resultado}`, { localId: p.localId || "" }, p, { jaAplicado: combate });
      if (mortos.pcs.length) fimDeJogo(m);
      // Não troca de personagem sozinho: o jogador escolhe quem age em "Quem age"
      E.teste = "auto";
      if (duelo) { duelo.vez++; await seguirDuelo(m); } // arena: passa a vez para o próximo lutador
      else await continuarCombate(m);
    });
  },

  // 🗑️ Apagar uma mensagem (ou só uma caixinha de dentro de uma narração)
  apagarMsg(d) {
    if (E.trabalhando) { alert("Espere a IA terminar antes de apagar mensagens."); return; }
    const m = mundo(), ms = m.sessao.mensagens;
    const idx = ms.findIndex(x => x.id === d.msg);
    if (idx < 0 || !confirm("Apagar esta mensagem?")) return;
    const x = ms[idx];
    if (d.seg !== undefined && x.tipo === "narrador") {
      const segs = dividirFalas(m, x.texto);
      segs.splice(Number(d.seg), 1);
      if (segs.length) {
        x.texto = segs.map(s => `[[${s.npc ? s.npc.nome : s.pc ? s.pc.nome : "Mestre"}]]\n${s.texto}`).join("\n");
        Dados.salvar();
        render();
        return;
      }
    }
    ms.splice(idx, 1);   // apaga a mensagem inteira (e a ilustração dela, se tiver)
    Dados.salvar();
    render();
  },

  // ✨ Sugerir ação: a IA escreve o que o personagem ativo faria, com a personalidade dele
  sugerirAcao() {
    const m = mundo(), s = m.sessao;
    const p = m.personagens[s.ativo];
    const ideia = (E.rascunho || "").trim();
    const nome = p.nome || "o personagem";
    return comIa(null, `imaginando o que ${nome} faria`, async () => {
      const instr = `${montarContexto(m, textoRecente(m), 5000)}

HISTÓRICO RECENTE:
${historico(m, 3500) || "(início da aventura)"}

Você vai interpretar ${nome}, personagem de um JOGADOR neste RPG.
Quem é: ${p.conceito || "(não definido)"}
Aparência: ${corta(p.aparencia, 200) || "(não definida)"}
Personalidade e história: ${corta(p.historia, 700) || "(não definida)"}
Inventário: ${linhas(p.inventario).join(", ") || "vazio"}

TAREFA: escreva a PRÓXIMA ação de ${nome}, reagindo ao que acabou de acontecer na cena.
${ideia ? `O jogador já tem esta ideia; desenvolva-a mantendo a intenção dele: "${corta(ideia, 400)}"` : "Escolha algo que combine com a personalidade, os objetivos e o jeito de falar do personagem."}
Regras:
- Em primeira pessoa, como um jogador escreve (ex.: Me aproximo do balcão e digo: — Quanto custa a informação?).
- De 1 a 3 frases. Pode ter ação, fala (com travessão) ou as duas.
- NÃO narre o resultado nem a reação dos outros: só o que ${nome} tenta fazer ou dizer.
- Português do Brasil. Responda SOMENTE com a ação, sem aspas e sem o nome na frente.`;
      let t = await Api.texto(instr);
      t = t.trim()
        .replace(/^(ação|acao|resposta)\s*:\s*/i, "")
        .replace(new RegExp("^" + nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*:\\s*", "i"), "")
        .replace(/^["“]|["”]$/g, "")
        .trim();
      E.rascunho = t;
    });
  },

  ilustrar() {
    const m = mundo();
    const ult = [...m.sessao.mensagens].reverse().find(x => x.tipo === "narrador" && x.texto !== "…");
    if (!ult) return;
    return comIa(null, "desenhando a cena", async () => {
      const texto = textoSemFalas(ult.texto);
      // A ação do jogador que levou a esta narração (e os dados rolados nela)
      const ms = m.sessao.mensagens, iUlt = ms.indexOf(ult);
      const acao = ms.slice(0, iUlt).reverse().find(x => x.tipo === "jogador");
      const iAcao = acao ? ms.indexOf(acao) : Math.max(0, iUlt - 6);
      const rolagens = ms.slice(iAcao, iUlt + 1).filter(x => x.tipo === "dado" && x.dado);
      const quem = (acao && m.personagens.find(p => p.id === acao.autorId)) || m.personagens[m.sessao.ativo];
      // ⚔️ É luta? Então usa o prompt de batalha
      const combate = infoCombate(m, quem, rolagens, acao && acao.texto);
      // 🧍 Quem aparece: a aparência fixa de cada um é colocada pelo jogo (para sair parecido com o retrato)
      const figuras = await figurasDaCena(m, `${ult.texto}\n${acao ? acao.texto : ""}`, quem, combate);
      const prompt = await promptCena(m, texto, acao && acao.texto, figuras, combate);
      ult.imagem = await Api.imagem(prompt, { formato: "Landscape", rotulo: "🏞️ Ilustrando a cena" });
      ult.imagemPrompt = prompt;
    });
  },

  // 🏰 Gera (ou refaz) a capa do mundo
  gerarCapa(d, btn) {
    const m = Dados.mundos.find(x => x.id === d.id);
    if (!m) return;
    if (!m.descricao && !m.genero && (!m.nome || m.nome === "Novo mundo")) {
      alert("Escreva primeiro o nome, o gênero ou a descrição do mundo para a IA saber o que desenhar.");
      return;
    }
    if (m.capa && !confirm("Gerar uma capa nova? A atual só é trocada quando a nova ficar pronta.")) return;
    E.gerandoCapa = m.id;
    return comIa(btn, "desenhando a capa", () => fazerCapa(m)).finally(() => { E.gerandoCapa = null; render(); });
  },

  // 🗑️ nas imagens: exclui a imagem (o prompt fica guardado para gerar de novo depois)
  apagarImg(d) {
    if (d.capa) {
      const w = Dados.mundos.find(x => x.id === d.capa);
      if (!w || !confirm("Excluir a capa deste mundo?")) return;
      w.capa = "";
      Dados.salvar();
      return render();
    }
    const m = mundo();
    const alvo = d.msg ? m.sessao.mensagens.find(x => x.id === d.msg) : m[d.lista] && m[d.lista][+d.i];
    if (!alvo || !confirm("Excluir esta imagem?")) return;
    if (d.msg) delete alvo.imagem; else { alvo.retrato = ""; delete alvo.fotoEnviada; }
    Dados.salvar();
    render();
  },

  // ✏️ nas imagens: abre a janela com o prompt para editar e gerar de novo
  editarImg(d) {
    const m = mundo();
    let alvo;
    if (d.capa) {
      const w = Dados.mundos.find(x => x.id === d.capa);
      if (!w) return;
      alvo = { obj: w, campoImg: "capa", campoPrompt: "capaPrompt", formato: "Landscape" };
    } else if (d.msg) {
      const msg = m.sessao.mensagens.find(x => x.id === d.msg);
      if (!msg) return;
      alvo = { obj: msg, campoImg: "imagem", campoPrompt: "imagemPrompt", formato: "Landscape" };
    } else {
      const obj = m[d.lista][+d.i];
      if (!obj) return;
      alvo = { obj, campoImg: "retrato", campoPrompt: "retratoPrompt", formato: "Portrait" };
    }
    E.editandoImg = alvo;
    const prompt = alvo.obj[alvo.campoPrompt] || "";
    $("#dlgPromptTexto").value = prompt;
    $("#dlgPromptAviso").textContent = prompt
      ? "Este é o prompt que foi enviado. Os geradores de imagem entendem melhor em inglês."
      : alvo.obj.fotoEnviada ? "Esta é uma foto que você enviou. Se escrever um prompt aqui (de preferência em inglês), a IA faz um desenho novo no lugar dela."
      : "Esta imagem foi criada antes de o jogo guardar os prompts. Escreva um prompt (de preferência em inglês) para gerar uma nova.";
    $("#dlgPrompt").showModal();
  },


  desfazer() {
    const m = mundo(), ms = m.sessao.mensagens;
    if (ehArena(m)) { alert("No duelo não dá para desfazer jogadas (bagunçaria a ordem dos turnos). Use 🔁 Revanche para lutar de novo."); return; }
    if (!ms.length || !confirm("Desfazer a última jogada? Os rastreadores e inventários voltam a como estavam antes dela.")) return;
    while (ms.length) {
      const x = ms.pop();
      if (x.antes) restaurarFichas(m, x.antes);
      if (x.tipo === "jogador") { E.rascunho = x.texto; break; }
    }
    m.sessao.ataques = [];
    m.sessao.resultadosCombate = [];
    Dados.salvar();
    render();
  },

  // Escolhe quem age (botõezinhos com a foto)
  escolherAtivo(d) {
    const m = mundo();
    m.sessao.ativo = +d.i;
    Dados.salvar();
    render();
  },

  // 👁️ Mostrar / esconder a ficha de um NPC para os jogadores
  revelarNpc(d) {
    const n = mundo().npcs[+d.i];
    if (!n) return;
    n.revelado = !n.revelado;
    Dados.salvar();
    render();
  },

  // ✨ A IA sugere atributos, habilidades e rastreadores de um NPC
  statsNpc(d, btn) {
    const m = mundo(), n = m.npcs[+d.i];
    if (!n) return;
    E.npcAberto = n.id; // mantém a ficha aberta depois que a IA terminar
    return comIa(btn, "pensando na ficha", async () => {
      const instr = `Você está ajudando a criar um RPG neste mundo:
${resumoMundo(m)}

NPC: ${n.nome || "sem nome"} (${n.papel || "papel não definido"}). Aparência: ${corta(n.aparencia, 250)}. Personalidade: ${corta(n.personalidade, 300)}.

Crie a ficha de regras dele, coerente com quem ele é. Responda EXATAMENTE neste formato, sem mais nada:
${formatoStats(m)}`;
      const t = await Api.texto(instr);
      const comecou = m.sessao.mensagens.length > 0;
      const rasAntes = { ...(n.rastreadores || {}) };
      aplicarStats(m, n, t);
      if (comecou) n.rastreadores = rasAntes; // durante a aventura os rastreadores não são trocados à mão
    });
  },

  recomecar() {
    const m = mundo();
    if (!confirm("Apagar toda a aventura e recomeçar? Os rastreadores voltam ao valor inicial.")) return;
    const autos = m.npcs.filter(n => n.auto);
    if (autos.length && confirm(`Remover também os ${autos.length} NPC(s) que a IA criou durante a aventura (${autos.map(n => n.nome).join(", ")})?\n\nOK = remover · Cancelar = manter`)) {
      m.npcs = m.npcs.filter(n => !n.auto);
    }
    m.sessao = { mensagens: [], ativo: 0 };
    m.personagens.forEach(p => {
      m.rastreadores.forEach(r => (p.rastreadores[r.id] = r.inicial));
      // Níveis voltam ao começo (e os atributos aos valores de antes da aventura)
      if (p.atributosIniciais) p.atributos = { ...p.atributosIniciais };
      Object.assign(p, { nivel: 1, xp: 0, pontos: 0, localId: "", arredores: null, morto: false });
      encherVida(m, p);
    });
    const locaisAuto = m.locais.filter(l => l.auto);
    if (locaisAuto.length && confirm(`Remover também os ${locaisAuto.length} local(is) que a IA criou durante a aventura (${locaisAuto.map(l => l.nome).join(", ")})?\n\nOK = remover · Cancelar = manter`)) {
      m.locais = m.locais.filter(l => !l.auto);
    }
    m.npcs.forEach(n => { garantirFicha(n); n.morto = false; m.rastreadores.forEach(r => (n.rastreadores[r.id] = r.inicial)); encherVida(m, n); });
    Dados.salvar();
    render();
  },
};

// ================= Eventos =================
app.addEventListener("input", ev => {
  const el = ev.target;
  if (el.id === "acao") { E.rascunho = el.value; return; }
  if (el.id === "pedidoMundo") { E.pedidoMundo = el.value; return; }
  // 🌐 Ficha do lutador do convidado (fica só aqui até ele clicar em "Entrar na arena")
  if (el.dataset.cv && rascunhoLutador() && mundo()) {
    const f = rascunhoLutador(), m = mundo(), cr = cfgCriacao(m), k = el.dataset.cv;
    if (el.type === "number") {
      const [tipo, id] = k.split(".");
      const min = tipo === "atributos" ? cr.atrBase : 0, max = tipo === "atributos" ? cr.atrMaxCriacao : cr.habMaxCriacao;
      let v = clamp(parseInt(el.value, 10) || min, min, max);
      f[tipo] = f[tipo] || {};
      // não deixa passar do total de pontos
      const lista = tipo === "atributos" ? m.atributos : m.habilidades, total = tipo === "atributos" ? cr.pontosAtr : cr.pontosHab;
      const outros = lista.filter(x => x.id !== id).reduce((s, x) => s + ((f[tipo][x.id] ?? min) - min), 0);
      v = Math.min(v, min + Math.max(0, total - outros));
      f[tipo][id] = v;
      if (String(v) !== el.value) el.value = v;
      const pa = $("#pts-cv-atr"), ph = $("#pts-cv-hab");
      if (pa) pa.textContent = textoPontos(cr.pontosAtr - gastosAtr(m, f));
      if (ph) ph.textContent = textoPontos(cr.pontosHab - gastosHab(m, f));
    } else f[k] = el.value;
    return;
  }
  const c = el.dataset.c;
  const m = mundo();
  if (!c || !m) return;
  const v = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? 0 : Number(el.value)) : el.value;
  setPath(m, c, v);
  // Pontos de criação: não deixa passar do limite e atualiza o contador e a Vida
  const mm = c.match(/^personagens\.(\d+)\.(atributos|habilidades)\.(.+)$/);
  if (mm && emCriacao(m, m.personagens[+mm[1]])) {
    const p = m.personagens[+mm[1]];
    const certo = limitarCriacao(m, p, mm[2], mm[3]);
    if (Number(el.value) !== certo && el.value !== "") el.value = certo;
    const cr = cfgCriacao(m);
    const pa = $(`#pts-atr-${p.id}`), ph = $(`#pts-hab-${p.id}`), pv = $(`[data-vida="${p.id}"]`);
    if (pa) pa.textContent = textoPontos(cr.pontosAtr - gastosAtr(m, p));
    if (ph) ph.textContent = textoPontos(cr.pontosHab - gastosHab(m, p));
    encherVida(m, p);
    if (pv) pv.value = vidaMax(m, p);
  }
  // NPC antes da aventura: a Vida acompanha a Constituição
  const mn = c.match(/^npcs\.(\d+)\.atributos\./);
  if (mn && !m.sessao.mensagens.length) {
    const n = m.npcs[+mn[1]];
    encherVida(m, n);
    const pv = $(`[data-vida="${n.id}"]`);
    if (pv) pv.value = vidaMax(m, n);
  }
  salvarDepois();
  if (c === "nome") { const t = $(".titulo-mundo"); if (t) t.textContent = v || "Sem nome"; }
});

app.addEventListener("change", ev => {
  const el = ev.target;
  if (el.id === "ativo") { mundo().sessao.ativo = Number(el.value); Dados.salvar(); render(); return; }
  if (el.id === "teste") { E.teste = el.value; return; }
  if (el.id === "dific") { E.dific = el.value; return; }
  if (el.id === "iaGrupo") { mundo().iaGrupo = el.checked; Dados.salvar(); return; }
  if (el.id === "npcAuto") { mundo().npcAuto = el.checked; Dados.salvar(); return; }
  if (el.id === "efeitosFx") { Efeitos.setLigado(el.checked); return; }
  if (el.type === "checkbox" && el.dataset.c) { setPath(mundo(), el.dataset.c, el.checked); Dados.salvar(); return; }
  if (el.tagName === "SELECT" && el.dataset.c) { setPath(mundo(), el.dataset.c, el.value); Dados.salvar(); }
});

app.addEventListener("click", ev => {
  const b = ev.target.closest("[data-a]");
  // 🌐 Convidado só pode fazer as coisas dele (o resto é com o anfitrião)
  if (b && E.convidado && !ACOES_CONVIDADO.includes(b.dataset.a)) return;
  if (b && b.dataset.a === "agir") Efeitos.enviar(b);
  if (b && (b.dataset.a === "ir" || b.dataset.a === "aba") && b.dataset.t) Efeitos.aba(b);
  if (b && A[b.dataset.a]) A[b.dataset.a](b.dataset, b);
});

// Lembra se a caixinha "⚙️ Opções" está aberta (o evento toggle não sobe, por isso o "true")
app.addEventListener("toggle", ev => {
  if (ev.target.classList && ev.target.classList.contains("opcoes")) E.opcoesAbertas = ev.target.open;
  if (ev.target.classList && ev.target.classList.contains("npcs-cena")) E.npcsAbertos = ev.target.open;
}, true);

// Enter envia a ação no computador. No celular (tela de toque), Enter pula linha e quem envia é o botão.
const ehToque = window.matchMedia && matchMedia("(pointer: coarse)").matches;
app.addEventListener("keydown", ev => {
  if (ev.target.id === "acao" && ev.key === "Enter" && !ev.shiftKey && !ehToque) { ev.preventDefault(); if (!E.trabalhando) A.agir(); }
});

// Janela de edição do prompt da imagem
$("#dlgPromptCancelar").addEventListener("click", () => { $("#dlgPrompt").close(); E.editandoImg = null; });
$("#dlgPromptGerar").addEventListener("click", () => {
  const alvo = E.editandoImg;
  const prompt = $("#dlgPromptTexto").value.trim();
  if (!alvo) return;
  if (!prompt) { alert("Escreva um prompt."); return; }
  $("#dlgPrompt").close();
  E.editandoImg = null;
  comIa(null, "desenhando a nova imagem", async () => {
    const url = await Api.imagem(prompt, { formato: alvo.formato, rotulo: "✏️ Refazendo a imagem" });
    alvo.obj[alvo.campoImg] = url;      // só troca a imagem quando a nova chega
    alvo.obj[alvo.campoPrompt] = prompt;
    if (alvo.campoImg === "retrato") delete alvo.obj.fotoEnviada;
  });
});

$("#cancelarIa").addEventListener("click", () => {
  A.cancelarIa();
  if (E.tela !== "jogo") alert("⛔ Pedidos cancelados e fila da IA destravada. Pode tentar de novo.");
});

// ⚙️ IA de texto (Perchance ou Gemini)
function mostrarIaTexto() {
  const el = $("#iaTexto");
  el.textContent = Api.usandoGemini() ? "✍️ Gemini" : "✍️ Perchance";
  // 🎨 Qual IA faz as imagens + aviso do topo (a aba do Perchance só é necessária se ele for usado)
  const prov = Api.lerImgCfg().provedor;
  $("#iaImagem").textContent = "🎨 " + (Api.PROVEDORES_IMG[prov] || "Perchance");
  const precisaAba = !Api.usandoGemini() || prov === "perchance";
  $("#avisoTopo").innerHTML = precisaAba
    ? `Para a IA ${!Api.usandoGemini() && prov === "perchance" ? "" : Api.usandoGemini() ? "de imagem " : "de texto "}funcionar, deixe a página <b>perchance.org/api-gen</b> aberta em outra aba. Não escreva nada pessoal: tudo passa por um canal público.`
    : "✅ Não precisa de nenhuma aba aberta. Não escreva nada pessoal nas ações: os pedidos de imagem ficam públicos.";
}

// 🎨 Janela "IA de imagem"
$("#abrirImg").addEventListener("click", () => {
  const c = Api.lerImgCfg();
  document.querySelectorAll('input[name="provImg"]').forEach(r => (r.checked = r.value === c.provedor));
  $("#hordeChave").value = c.hordeChave || "";
  $("#dlgImg").showModal();
});
$("#imgFechar").addEventListener("click", () => $("#dlgImg").close());
$("#imgSalvar").addEventListener("click", () => {
  const sel = document.querySelector('input[name="provImg"]:checked');
  Api.salvarImgCfg({ ...Api.lerImgCfg(), provedor: sel ? sel.value : "perchance", hordeChave: $("#hordeChave").value.trim() });
  mostrarIaTexto();
  $("#dlgImg").close();
});
function cfgDoDialogo() {
  return {
    ativo: $("#iaUsarGemini").checked,
    chave: $("#iaChave").value.trim(),
    modelo: $("#iaModelo").value.trim() || Api.MODELO_PADRAO,
  };
}
$("#abrirIa").addEventListener("click", () => {
  const c = Api.lerGemini();
  $("#iaUsarGemini").checked = !!c.ativo;
  $("#iaChave").value = c.chave || "";
  $("#iaModelo").value = c.modelo || Api.MODELO_PADRAO;
  $("#iaResultado").textContent = "";
  $("#dlgIa").showModal();
});
$("#iaFechar").addEventListener("click", () => $("#dlgIa").close());
$("#iaSalvar").addEventListener("click", () => {
  const c = cfgDoDialogo();
  if (c.ativo && !c.chave) { $("#iaResultado").textContent = "❌ Cole a chave antes de ligar o Gemini."; return; }
  Api.salvarGemini(c);
  mostrarIaTexto();
  $("#dlgIa").close();
});
$("#iaTestar").addEventListener("click", async () => {
  const c = cfgDoDialogo(), r = $("#iaResultado"), b = $("#iaTestar");
  if (!c.chave) { r.textContent = "❌ Cole a chave primeiro."; return; }
  b.disabled = true; r.textContent = "⏳ testando...";
  try { r.textContent = "✅ Funcionou! O Gemini respondeu: " + (await Api.testarGemini(c)).slice(0, 80); }
  catch (e) { r.textContent = "❌ " + e.message; }
  finally { b.disabled = false; }
});
mostrarIaTexto();

$("#testarPonte").addEventListener("click", async () => {
  const b = $("#testarPonte");
  b.disabled = true; b.textContent = "⏳ testando...";
  try { await Api.ping(); alert("✅ A ponte está funcionando! A IA está pronta."); }
  catch (e) { alert("❌ " + e.message); }
  finally { b.disabled = false; b.textContent = "🔌 Testar ponte"; }
});

// 🔄 Mundos do sistema antigo (d20, atributos de 1 a 10) → sistema d100 (atributos de 1 a 100).
// Atributo: 1 → 20, cada ponto antigo vale 15 (2 → 35, 4 → 65). Habilidade: ×10. Pontos de nível: ×5. A vida atual é ajustada na mesma proporção.
function migrarEscala100(m) {
  if (!m || m.escala100) return false;
  const vida = rasVida(m), con = atrCon(m);
  const velha = { vidaBase: 6, vidaPorCon: 3, ...(m.criacao || {}) };
  const maxVelho = f => (con ? (Number(velha.vidaBase) || 0) + (Number(velha.vidaPorCon) || 0) * Number((f.atributos && f.atributos[con.id]) ?? 2) : 0);
  const atrNovo = v => clamp(Math.round(20 + (Number(v) - 1) * 15), 1, 100);
  const fichas = [...m.personagens, ...m.npcs, ...((m.sessao && m.sessao.inimigos) || [])].filter(Boolean);
  const antes = fichas.map(f => ({ f, max: maxVelho(f) }));
  fichas.forEach(f => {
    garantirFicha(f);
    Object.keys(f.atributos).forEach(k => (f.atributos[k] = atrNovo(f.atributos[k])));
    Object.keys(f.habilidades).forEach(k => (f.habilidades[k] = clamp(Math.round(Number(f.habilidades[k]) * 10), 0, 100)));
    if (f.atributosIniciais) Object.keys(f.atributosIniciais).forEach(k => (f.atributosIniciais[k] = atrNovo(f.atributosIniciais[k])));
    if (f.pontos) f.pontos = f.pontos * 5;
  });
  // (regras da época da escala 1 a 100; depois o migrarEscala20 converte para 1 a 20)
  const CRIACAO_100 = { pontosAtr: 120, atrBase: 20, atrMaxCriacao: 70, pontosHab: 100, habMaxCriacao: 70, vidaBase: 6, conPorVida: 5 };
  const ARENA_100 = { pontosAtr: 150, atrBase: 20, atrMaxCriacao: 80, pontosHab: 120, habMaxCriacao: 75, vidaBase: 10, conPorVida: 5 };
  m.criacao = ehArena(m) ? { ...ARENA_100 } : { ...CRIACAO_100, vidaBase: Number(velha.vidaBase) || CRIACAO_100.vidaBase };
  if (m.combate) {
    if (Number(m.combate.pontosNivel) <= 5) m.combate.pontosNivel = 10;
    if (Number(m.combate.atrMax) <= 20) m.combate.atrMax = 100;
  }
  if (vida && con) antes.forEach(({ f, max }) => {
    if (!max || !f.rastreadores || f.rastreadores[vida.id] == null) return;
    const novoMax = vidaMax(m, f);
    f.rastreadores[vida.id] = clamp(Math.round(Number(f.rastreadores[vida.id]) * novoMax / max), vida.min, novoMax);
  });
  m.escala100 = true;
  return true;
}

// 🔄 Habilidades que eram SOMADAS ao atributo passam a valer SOZINHAS: ficam maiores (×1,75) e os pontos de criação aumentam
function migrarHabSozinha(m) {
  if (!m || m.habSozinha) return false;
  const fichas = [...m.personagens, ...m.npcs, ...((m.sessao && m.sessao.inimigos) || [])].filter(Boolean);
  fichas.forEach(f => {
    garantirFicha(f);
    Object.keys(f.habilidades).forEach(k => { const v = Number(f.habilidades[k]) || 0; if (v > 0) f.habilidades[k] = clamp(Math.round(v * 1.75), 0, 100); });
  });
  if (m.criacao) {
    const novo = ehArena(m) ? ARENA_CRIACAO : CRIACAO_PADRAO;
    if (Number(m.criacao.pontosHab) < novo.pontosHab) m.criacao.pontosHab = novo.pontosHab;
    if (Number(m.criacao.habMaxCriacao) < novo.habMaxCriacao) m.criacao.habMaxCriacao = novo.habMaxCriacao;
  }
  m.habSozinha = true;
  return true;
}

// 🔄 Escala 1 a 100 → escala 1 a 20 (÷5). Sem limite por atributo na criação; a vida atual é ajustada na mesma proporção.
function migrarEscala20(m) {
  if (!m || m.escala20) return false;
  const vida = rasVida(m), con = atrCon(m);
  const fichas = [...m.personagens, ...m.npcs, ...((m.sessao && m.sessao.inimigos) || [])].filter(Boolean);
  const cv = m.criacao || {};
  const maxVelho = f => (cv.vidaBase != null ? Number(cv.vidaBase) || 0 : (ehArena(m) ? 10 : 6))
    + Math.floor((Number(f.atributos && f.atributos[con.id]) || 40) / Math.max(1, Number(cv.conPorVida) || 5));
  const antes = fichas.map(f => ({ f, max: con ? maxVelho(f) : 0 }));
  const div =(v, min) => clamp(Math.round((Number(v) || 0) / 5), min, MAX_VALOR);
  fichas.forEach(f => {
    garantirFicha(f);
    Object.keys(f.atributos).forEach(k => (f.atributos[k] = div(f.atributos[k], 1)));
    Object.keys(f.habilidades).forEach(k => (f.habilidades[k] = div(f.habilidades[k], 0)));
    if (f.atributosIniciais) Object.keys(f.atributosIniciais).forEach(k => (f.atributosIniciais[k] = div(f.atributosIniciais[k], 1)));
    if (f.pontos) f.pontos = Math.ceil(f.pontos / 5);
  });
  const velha = m.criacao || {};
  const pad = ehArena(m) ? ARENA_CRIACAO : CRIACAO_PADRAO;
  m.criacao = { ...pad, vidaBase: Number(velha.vidaBase) || pad.vidaBase };
  if (m.combate) {
    if (Number(m.combate.pontosNivel) >= 5) m.combate.pontosNivel = Math.max(1, Math.round(m.combate.pontosNivel / 5));
    delete m.combate.atrMax;
  }
  if (vida && con) antes.forEach(({ f, max }) => {
    if (!max || !f.rastreadores || f.rastreadores[vida.id] == null) return;
    const novoMax = vidaMax(m, f);
    f.rastreadores[vida.id] = clamp(Math.round(Number(f.rastreadores[vida.id]) * novoMax / max), vida.min, novoMax);
  });
  m.escala20 = true;
  return true;
}

// ================= Início =================
Dados.carregar();
if (Dados.mundos.map(w => [migrarEscala100(w), migrarHabSozinha(w), migrarEscala20(w)].some(Boolean)).some(Boolean)) Dados.salvar();
Api.aoAvisar(texto => {
  if (!E.trabalhando) return;
  const el = $("#status-jogo");
  if (el) el.textContent = "⏳ " + (texto || E.trabalhando + "...");
  const b = document.querySelector("button[disabled][data-a]");
  if (b && E.tela !== "jogo" && texto) b.title = texto;
});
// ↕️ Barra de arrastar entre o chat e a área de escrever: o que um perde, o outro ganha
// (o tamanho fica salvo neste navegador; duplo clique volta ao normal)
function lerLayout() { try { return JSON.parse(localStorage.getItem("rpgMestreIA.layoutJogo")) || {}; } catch { return {}; } }
app.addEventListener("pointerdown", ev => {
  const pux = ev.target.closest(".puxador");
  if (!pux) return;
  const ctrl = pux.nextElementSibling, log = $("#log");
  if (!ctrl || !log) return;
  ev.preventDefault();
  const y0 = ev.clientY, h0 = ctrl.getBoundingClientRect().height;
  const l0 = parseFloat(getComputedStyle(log).maxHeight) || log.getBoundingClientRect().height;
  let lay = {};
  pux.classList.add("arrastando");
  pux.setPointerCapture(ev.pointerId);
  const mover = e => {
    const dy = e.clientY - y0; // para baixo = área de escrever menor e chat maior
    const h = clamp(Math.round(h0 - dy), 70, Math.round(window.innerHeight * 0.8));
    const l = clamp(Math.round(l0 + (h0 - h)), 120, Math.round(window.innerHeight * 0.9));
    ctrl.classList.add("ajustada");
    ctrl.style.height = h + "px";
    log.style.maxHeight = l + "px";
    lay = { ctrl: h, log: l };
  };
  const soltar = () => {
    pux.classList.remove("arrastando");
    pux.removeEventListener("pointermove", mover);
    pux.removeEventListener("pointerup", soltar);
    pux.removeEventListener("pointercancel", soltar);
    if (lay.ctrl) localStorage.setItem("rpgMestreIA.layoutJogo", JSON.stringify(lay));
  };
  pux.addEventListener("pointermove", mover);
  pux.addEventListener("pointerup", soltar);
  pux.addEventListener("pointercancel", soltar);
});
app.addEventListener("dblclick", ev => {
  if (!ev.target.closest(".puxador")) return;
  localStorage.removeItem("rpgMestreIA.layoutJogo");
  const ctrl = $(".controles"), log = $("#log");
  if (ctrl) { ctrl.classList.remove("ajustada"); ctrl.style.height = ""; }
  if (log) log.style.maxHeight = "";
});

// 📊 Botões − / + dos cartões de atributo: mudam o número e avisam como se tivesse digitado
app.addEventListener("click", ev => {
  const b = ev.target.closest(".passo");
  if (!b) return;
  const inp = b.parentElement.querySelector("input");
  if (!inp) return;
  const min = Number(inp.min), max = Number(inp.max);
  const antes = Number(inp.value) || 0;
  const novo = clamp(antes + Number(b.dataset.passo), min, max);
  if (novo !== antes) { inp.value = novo; inp.dispatchEvent(new Event("input", { bubbles: true })); }
  // não mudou (chegou no limite ou acabaram os pontos): o cartão dá uma tremidinha
  if ((Number(inp.value) || 0) === antes) {
    const card = b.closest(".stat");
    card.classList.remove("travou"); void card.offsetWidth; card.classList.add("travou");
  }
});
// (depois que o jogo corrige o valor, a barrinha e a cor acompanham)
app.addEventListener("input", ev => {
  const card = ev.target.closest && ev.target.closest(".stat");
  if (!card) return;
  const v = Number(ev.target.value) || 0;
  card.style.setProperty("--v", clamp(v / MAX_VALOR, 0, 1));
  card.classList.remove("s-top", "s-bom", "s-comum", "s-fraco");
  card.classList.add(nivelStat(v));
});

// ⚙️ Menu da engrenagem: fecha ao clicar fora dele ou ao abrir uma das janelas
document.addEventListener("click", ev => {
  const menu = $("#menuConfig");
  if (menu && menu.open && !menu.contains(ev.target)) menu.open = false;
});
["#abrirIa", "#abrirImg"].forEach(sel => $(sel) && $(sel).addEventListener("click", () => { const menu = $("#menuConfig"); if (menu) menu.open = false; }));

// 🌐 Salas online: quem recebe o quê
Sala.aoAcao(d => { try { processarAcaoRemota(d); } catch (e) { console.warn("sala:", e); } });
Sala.aoEstado(d => { try { aoEstadoConvidado(d); } catch (e) { console.warn("sala:", e); } });
Sala.aoAviso(d => {
  if (!E.convidado || !d) return;
  // ✨ A ficha que a IA (do anfitrião) sugeriu
  if (d.ficha || d.erroIa) {
    const c = E.convidado;
    c.pedindoIa = false;
    if (d.ficha && c.rascunhoFicha) juntarSugestao(c.rascunhoFicha, d.ficha);
    if (d.erroIa) alert(d.erroIa);
    render();
    return;
  }
  // 👁️ A IA do anfitrião olhou a foto deste convidado
  if (d.aparencia || d.erroFoto) {
    const c = E.convidado, f = c.vendoFoto;
    c.vendoFoto = null;
    if (d.aparencia && f) f.aparencia = corta(String(d.aparencia), 600);
    render();
    if (d.erroFoto) alert(d.erroFoto);
    return;
  }
  if (!d.texto) return;
  if (E.trabalhando && /^enviando/.test(E.trabalhando)) { E.trabalhando = false; render(); } // o anfitrião respondeu
  if (/^✅/.test(d.texto)) Efeitos.aviso(d.texto.slice(0, 40)); else alert(d.texto);
});
// 🎨 Barra de progresso das imagens também para os convidados
Api.aoImagem(ev => { if (E.sala) Sala.publicarImg(ev); });
Sala.aoImg(ev => { if (E.convidado && window.ProgressoImg && ev) window.ProgressoImg.receber({ ...ev, id: "h" + ev.id }); });
// 📷 Convidado: chegou a foto de um lutador
Sala.aoFoto((id, d) => {
  const c = E.convidado;
  if (!c || !d || !ehFoto(d.url)) return;
  (c.fotos = c.fotos || {})[id] = d.url;
  c.pediuFotos = 0;
  porFotos(c);
  if (c.mundo && !c.animando && !document.hidden) render();
});
// Fechou a aba com a sala aberta: avisa os convidados
window.addEventListener("beforeunload", () => { if (E.sala) Sala.sair(); });

// Desenha a tela ANTES de conectar: os mundos aparecem mesmo se o canal da IA estiver fora do ar
render();
Api.conectar((status, detalhe) => {
  const el = $("#conexao");
  el.textContent = { conectado: "🟢 conectado", desconectado: "🔴 desconectado", reconectando: "🟡 reconectando...", semBiblioteca: "🟡 conectando (demorando)...", erro: "🔴 erro" }[status] + (detalhe ? ": " + detalhe : "");
  el.className = "pilula " + (status === "conectado" ? "ok" : "erro");
}).catch(e => { $("#conexao").textContent = "🔴 erro: " + e.message; });
