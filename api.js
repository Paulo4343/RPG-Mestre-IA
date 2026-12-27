// Conversa com a página perchance.org/api-gen pelo canal MQTT público.
// Os pedidos vão um de cada vez (a API só aceita 1 tarefa por vez para cada programa).
const Api = (() => {
  const TOKEN = "6jjhok4f0c8q9ues";
  const REQ = "perchance/api/n878vbm0ije9wwvais53/req";
  const RES = "perchance/api/n878vbm0ije9wwvais53/res";
  const BROKER = "wss://broker.emqx.io:8084/mqtt";
  let CLIENT = obterClientId();

  let cliente = null;
  let conectado = false;
  const pendentes = new Map();   // id -> { tratar, fim }
  let fila = Promise.resolve();
  let geracao = 0;               // muda quando o usuário cancela: interrompe esperas e retentativas

  function obterClientId(forcarNovo) {
    const novo = "rpg-mestre-" + Math.random().toString(36).slice(2, 10);
    try {
      let c = localStorage.getItem("rpgMestreIA.client");
      if (!c || forcarNovo) { c = novo; localStorage.setItem("rpgMestreIA.client", c); }
      return c;
    } catch { return novo; }
  }

  // Pedidos enviados e ainda não terminados (guardados para poder cancelar mesmo após recarregar)
  function lerAtivos() { try { return JSON.parse(localStorage.getItem("rpgMestreIA.ativos")) || []; } catch { return []; } }
  function gravarAtivos(l) { try { localStorage.setItem("rpgMestreIA.ativos", JSON.stringify(l.slice(-20))); } catch {} }
  const marcarAtivo = id => gravarAtivos([...lerAtivos(), id]);
  const desmarcarAtivo = id => gravarAtivos(lerAtivos().filter(x => x !== id));

  function erroCancelado() {
    const e = new Error("Pedido cancelado.");
    e.cancelado = true;
    return e;
  }

  // Espera que é interrompida se o usuário cancelar
  function espera(ms) {
    const g = geracao;
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      const tic = setInterval(() => {
        if (g !== geracao) { clearInterval(tic); reject(erroCancelado()); }
        else if (Date.now() - t0 >= ms) { clearInterval(tic); resolve(); }
      }, 200);
    });
  }

  // A biblioteca de conexão (mqtt) vem de fora. Se o endereço do index.html falhar, tenta os reservas.
  const MQTT_RESERVAS = [
    "https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/mqtt/5.10.1/mqtt.min.js",
    "https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js",
  ];
  const carregarScript = url => new Promise(ok => {
    const s = document.createElement("script");
    const fim = () => { clearTimeout(t); ok(); };
    const t = setTimeout(fim, 10000);
    s.src = url; s.onload = fim; s.onerror = fim;
    document.head.append(s);
  });

  async function conectar(aoMudarStatus) {
    for (let i = 0; typeof mqtt === "undefined"; i++) {
      if (i) aoMudarStatus("semBiblioteca");
      if (i && i % MQTT_RESERVAS.length === 0) await new Promise(r => setTimeout(r, 10000)); // todos falharam: respira e tenta de novo
      await carregarScript(MQTT_RESERVAS[i % MQTT_RESERVAS.length]);
    }
    cliente = mqtt.connect(BROKER, { reconnectPeriod: 2000, connectTimeout: 10000 }); // (travou? desiste em 10 s e tenta de novo)
    cliente.on("connect", () => {
      cliente.subscribe(RES, err => {
        conectado = !err;
        aoMudarStatus(conectado ? "conectado" : "erro", err && err.message);
      });
    });
    cliente.on("close", () => { conectado = false; aoMudarStatus("reconectando"); });
    cliente.on("error", e => aoMudarStatus("erro", e.message));
    cliente.on("message", (_topico, buf) => {
      let e;
      try { e = JSON.parse(buf.toString()); } catch { return; }
      const p = pendentes.get(e.id); // o canal é compartilhado: só tratamos os nossos pedidos
      if (p) p.tratar(e);
    });
  }

  function publicarCancelamento(alvo) {
    try { cliente.publish(REQ, JSON.stringify({ id: crypto.randomUUID(), token: TOKEN, client: CLIENT, type: "cancel", target: alvo })); } catch {}
  }

  // Botão "Cancelar": cancela os NOSSOS pedidos na API, para tudo que está esperando e troca a identidade
  function cancelarTudo() {
    geracao++;
    const ids = new Set([...lerAtivos(), ...pendentes.keys()]);
    ids.forEach(publicarCancelamento);
    gravarAtivos([]);
    for (const p of [...pendentes.values()]) p.fim(erroCancelado());
    for (const c of [...controles]) c.abort();
    cancelarHorde();
    fila = Promise.resolve();
    filaImg = Promise.resolve();
    CLIENT = obterClientId(true);
    aviso("");
    return ids.size;
  }

  // O canal caiu ou ainda está conectando: espera até 25 s em vez de dar erro na hora
  async function esperarConexao() {
    if (conectado) return;
    const t0 = Date.now();
    aviso("Conectando ao canal da IA...");
    try {
      while (!conectado) {
        if (Date.now() - t0 > 25000) {
          throw new Error("Não consegui entrar no canal da IA (broker.emqx.io). Recarregue a página. Se continuar, espere alguns minutos ou veja se o antivírus, uma VPN ou uma extensão está bloqueando.");
        }
        await espera(300);
      }
    } finally { aviso(""); }
  }

  async function enviarBruto(pedido, tratarEvento, timeoutMs) {
    await esperarConexao();
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        // Cancela o pedido na API para ele não continuar "ocupando" a nossa vez
        publicarCancelamento(id);
        fim(new Error("Sem resposta da IA. A aba perchance.org/api-gen está aberta? Se estiver, recarregue ela."));
      }, timeoutMs);
      const fim = (erro, valor) => {
        clearTimeout(timer);
        pendentes.delete(id);
        desmarcarAtivo(id);
        erro ? reject(erro) : resolve(valor);
      };
      const tratar = e => {
        if (e.type === "cancelled") return fim(erroCancelado());
        if (e.type === "error") {
          const erro = new Error((e.message || e.error) + (e.hint && e.hint !== e.message ? " — " + e.hint : ""));
          erro.codigo = e.error;
          erro.retryAfterSec = e.retryAfterSec;
          erro.retryable = e.retryable;
          return fim(erro);
        }
        try { tratarEvento(e, fim); } catch (x) { fim(x); }
      };
      pendentes.set(id, { tratar, fim });
      marcarAtivo(id);
      cliente.publish(REQ, JSON.stringify({ id, token: TOKEN, client: CLIENT, name: "RPG Mestre IA", ...pedido }));
    });
  }

  // Avisos de espera para a tela (ex.: "A IA ainda está ocupada...")
  let aviso = () => {};
  function aoAvisar(fn) { aviso = fn; }

  async function comRetentativa(fn, g) {
    const inicio = Date.now();
    for (let tentativa = 0; ; tentativa++) {
      if (g !== geracao) throw erroCancelado();
      try {
        const r = await fn();
        aviso("");
        return r;
      } catch (e) {
        if (e.cancelado || g !== geracao) throw erroCancelado();
        const ocupado = ["rate_limited", "queue_full", "client_busy"].includes(e.codigo);
        // Espera com paciência por até ~2,5 minutos quando a API diz que está ocupada
        if (ocupado && Date.now() - inicio < 150000) {
          const seg = Math.min(Math.max(e.retryAfterSec || 4, 3), 30);
          aviso(e.codigo === "rate_limited"
            ? `Muitos pedidos seguidos; esperando ${seg}s para continuar...`
            : "A IA ainda está terminando o pedido anterior; esperando a vez...");
          await espera(seg * 1000);
          continue;
        }
        aviso("");
        if (e.retryable && tentativa < 2) { await espera(3000); continue; }
        if (e.codigo === "client_busy") {
          throw new Error("A IA ficou ocupada por tempo demais. Recarregue a aba perchance.org/api-gen e tente de novo.");
        }
        throw e;
      }
    }
  }

  function enfileirar(fn) {
    // Depois de cada pedido, uma pequena pausa para a API "liberar" a nossa vez
    const g = geracao;
    const p = fila.then(() => comRetentativa(fn, g));
    fila = p.catch(() => {}).then(() => espera(1500)).catch(() => {});
    return p;
  }

  // ---------- Gemini (opcional, só para texto) ----------
  const CHAVE_GEMINI = "rpgMestreIA.gemini";
  const MODELO_PADRAO = "gemini-flash-lite-latest";
  function lerGemini() {
    try { return { ativo: false, chave: "", modelo: MODELO_PADRAO, ...JSON.parse(localStorage.getItem(CHAVE_GEMINI)) }; }
    catch { return { ativo: false, chave: "", modelo: MODELO_PADRAO }; }
  }
  function salvarGemini(cfg) { try { localStorage.setItem(CHAVE_GEMINI, JSON.stringify(cfg)); } catch {} }
  const usandoGemini = () => { const c = lerGemini(); return !!(c.ativo && c.chave); };
  const controles = new Set(); // para o botão Cancelar interromper o Gemini também

  async function textoGemini(instruction, opcoes, cfg) {
    const g = geracao;
    if (opcoes.startWith) instruction += `\n\nComece a resposta exatamente com: ${opcoes.startWith}`;
    const ctrl = new AbortController();
    controles.add(ctrl);
    const timer = setTimeout(() => ctrl.abort(), 120000);
    const modelo = encodeURIComponent((cfg.modelo || MODELO_PADRAO).trim());
    const stream = !!opcoes.onChunk;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`;
    const categorias = ["HARASSMENT", "HATE_SPEECH", "SEXUALLY_EXPLICIT", "DANGEROUS_CONTENT"];
    try {
      const r = await fetch(url, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.chave.trim() },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [
            ...(opcoes.imagem ? [{ inline_data: { mime_type: "image/jpeg", data: opcoes.imagem.split(",")[1] } }] : []),
            { text: instruction }] }],
          generationConfig: { temperature: opcoes.imagem ? 0.4 : 0.9 },
          // RPG tem luta e vilões: só bloqueia o que for muito pesado
          safetySettings: categorias.map(c => ({ category: "HARM_CATEGORY_" + c, threshold: "BLOCK_ONLY_HIGH" })),
        }),
      });
      if (!r.ok) {
        let msg = "";
        try { msg = (await r.json()).error.message; } catch {}
        const e = new Error(`Gemini (${r.status}): ${msg || r.statusText}`);
        e.status = r.status;
        throw e;
      }
      const pedaco = j => ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [])
        .filter(p => !p.thought).map(p => p.text || "").join("");
      let txt = "";
      if (stream) {
        const leitor = r.body.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const linhasSse = buf.split("\n");
          buf = linhasSse.pop();
          for (const l of linhasSse) {
            if (!l.startsWith("data:")) continue;
            try { txt += pedaco(JSON.parse(l.slice(5))); } catch { continue; }
            if (g !== geracao) throw erroCancelado();
            opcoes.onChunk(txt);
          }
        }
      } else {
        txt = pedaco(await r.json());
      }
      if (g !== geracao) throw erroCancelado();
      if (!txt.trim()) throw new Error("O Gemini não devolveu texto (talvez tenha bloqueado o conteúdo).");
      return txt.trim();
    } catch (e) {
      if (g !== geracao || e.cancelado) throw erroCancelado();
      if (e.name === "AbortError") throw new Error("O Gemini demorou demais para responder.");
      throw e;
    } finally {
      clearTimeout(timer);
      controles.delete(ctrl);
    }
  }

  // Gera texto. opcoes: { onChunk(textoAteAgora), startWith, stopSequences }
  // Usa o Gemini se estiver ligado; se ele falhar (ex.: cota do dia acabou), cai para o Perchance.
  async function texto(instruction, opcoes = {}) {
    const cfg = lerGemini();
    if (cfg.ativo && cfg.chave) {
      try {
        return await textoGemini(instruction, opcoes, cfg);
      } catch (e) {
        if (e.cancelado) throw e;
        if (e.status === 400 || e.status === 403 || e.status === 404) throw new Error(e.message + " — confira a chave e o modelo em ⚙️ IA de texto.");
        aviso((e.status === 429 ? "Cota grátis do Gemini acabou por agora" : "O Gemini falhou") + "; usando a IA do Perchance...");
      }
    }
    return textoPerchance(instruction, opcoes);
  }

  // 👁️ A IA olha uma foto (data URL JPEG) e responde em texto. Só o Gemini enxerga imagens.
  const podeVerFoto = () => !!(lerGemini().chave || "").trim();
  async function verFoto(foto, instruction) {
    try { return await textoGemini(instruction, { imagem: foto }, lerGemini()); }
    catch (e) {
      if (e.cancelado) throw e;
      if (e.status === 429) throw new Error("a cota grátis do Gemini acabou por agora. Espere um pouco e tente de novo.");
      if (e.status === 400 || e.status === 403 || e.status === 404) throw new Error(e.message + " — confira a chave e o modelo em ⚙️ IA de texto.");
      throw e;
    }
  }

  const testarGemini = cfg => textoGemini("Responda só com a palavra: funcionando", {}, cfg);

  function textoPerchance(instruction, opcoes = {}) {
    return enfileirar(() => {
      const partes = {};
      let ultimoChunk = "";
      return enviarBruto({
        type: "text",
        instruction,
        stream: !!opcoes.onChunk,
        chunkIntervalMs: opcoes.onChunk ? 1500 : undefined,
        startWith: opcoes.startWith,
        stopSequences: opcoes.stopSequences,
      }, (e, fim) => {
        if (e.type === "chunk" && typeof e.text === "string" && !(e.parts > 1)) {
          ultimoChunk = e.text;
          if (opcoes.onChunk) opcoes.onChunk(e.text);
        } else if (e.type === "text" && typeof e.text === "string") {
          partes[e.part || 0] = e.text;
        } else if (e.type === "textResult") {
          const chaves = Object.keys(partes).sort((a, b) => a - b);
          const txt = chaves.length ? chaves.map(k => partes[k]).join("") : ultimoChunk;
          if (!txt.trim()) return fim(new Error("A IA não devolveu nenhum texto. Tente de novo."));
          fim(null, txt.trim());
        }
      }, 150000);
    });
  }

  // Quem quiser saber em que etapa cada imagem está (para a barra de progresso)
  const ouvintesImg = new Set();
  function aoImagem(fn) { ouvintesImg.add(fn); }
  const avisarImg = ev => ouvintesImg.forEach(f => { try { f(ev); } catch {} });
  let seqImg = 0;

  // ---------- Qual IA faz as imagens ----------
  // "perchance" (precisa da aba api-gen aberta), "pollinations" (sem aba, sem chave) ou "horde" (AI Horde, sem aba)
  const CHAVE_IMG = "rpgMestreIA.imagem";
  const PROVEDORES_IMG = { perchance: "Perchance", pollinations: "Pollinations", horde: "AI Horde" };
  function lerImgCfg() {
    try { return { provedor: "perchance", hordeChave: "", ...JSON.parse(localStorage.getItem(CHAVE_IMG)) }; }
    catch { return { provedor: "perchance", hordeChave: "" }; }
  }
  function salvarImgCfg(cfg) { try { localStorage.setItem(CHAVE_IMG, JSON.stringify(cfg)); } catch {} }

  // As imagens de Pollinations e Horde vão uma de cada vez (fila própria, separada da do Perchance)
  let filaImg = Promise.resolve();
  function enfileirarImg(fn) {
    const p = filaImg.then(fn);
    filaImg = p.catch(() => {});
    return p;
  }

  // fetch que o botão ⛔ Cancelar consegue interromper
  async function buscar(url, init = {}, timeoutMs = 120000) {
    const g = geracao;
    const ctrl = new AbortController();
    controles.add(ctrl);
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: ctrl.signal });
    } catch (e) {
      if (g !== geracao) throw erroCancelado();
      if (e.name === "AbortError") throw new Error("A IA de imagem demorou demais para responder.");
      throw new Error("Não consegui falar com a IA de imagem (" + e.message + "). Verifique a internet.");
    } finally {
      clearTimeout(timer);
      controles.delete(ctrl);
    }
  }

  // Tamanho de cada formato (em pixels) para cada serviço
  const TAMANHOS = {
    pollinations: { Portrait: [576, 864], Landscape: [864, 576], Square: [768, 768] },   // no máximo 768×768 de área
    horde: { Portrait: [832, 1216], Landscape: [1216, 832], Square: [1024, 1024] },       // modelos SDXL
  };

  // ----- Pollinations: a imagem é um link; o jogo espera ela ficar pronta antes de mostrar -----
  const CHAVE_ULTIMA_POLL = "rpgMestreIA.pollUltima";
  const INTERVALO_POLL = 46000; // grátis: uma imagem a cada 45 segundos (por internet/IP)
  async function imagemPollinations(prompt, opcoes, job) {
    // Respeita o intervalo do plano grátis (avisa a barra de progresso enquanto espera)
    let ultima = 0;
    try { ultima = Number(localStorage.getItem(CHAVE_ULTIMA_POLL)) || 0; } catch {}
    const falta = ultima + INTERVALO_POLL - Date.now();
    if (falta > 0) {
      avisarImg({ ...job, etapa: "espera", etaMs: falta, texto: `esperando a vez no Pollinations (${Math.ceil(falta / 1000)}s)…` });
      await espera(falta);
    }
    const [w, h] = TAMANHOS.pollinations[opcoes.formato] || TAMANHOS.pollinations.Portrait;
    const seed = Math.floor(Math.random() * 1e9);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}?width=${w}&height=${h}&seed=${seed}`;
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      avisarImg({ ...job, etapa: "generating", etaMs: 25000 });
      try { localStorage.setItem(CHAVE_ULTIMA_POLL, String(Date.now())); } catch {}
      const r = await buscar(url, {}, 150000);
      if (r.ok) {
        await r.blob(); // baixa tudo: assim o link já está pronto (e guardado no cache) quando a tela mostrar
        return url;
      }
      if (r.status === 402 || r.status === 429) { // passou do limite: espera o tempo que o servidor pedir
        const seg = Math.min(Math.max(parseInt(r.headers.get("Retry-After"), 10) || 45, 10), 120);
        avisarImg({ ...job, etapa: "espera", etaMs: seg * 1000, texto: `limite do Pollinations; esperando ${seg}s…` });
        await espera(seg * 1000);
        continue;
      }
      throw new Error(`O Pollinations recusou a imagem (erro ${r.status}).`);
    }
    throw new Error("O Pollinations está ocupado demais agora.");
  }

  // ----- AI Horde: manda o pedido, acompanha a fila e baixa a imagem -----
  const HORDE = "https://aihorde.net/api/v2";
  const HORDE_MODELOS = ["AlbedoBase XL (SDXL)", "Juggernaut XL", "AlbedoBase XL 3.1", "DreamShaper XL", "SDXL 1.0"];
  const hordeAtivos = new Set(); // pedidos em andamento (para o Cancelar)
  const hordeHeaders = () => {
    const c = lerImgCfg();
    return { "Content-Type": "application/json", "apikey": (c.hordeChave || "").trim() || "0000000000", "Client-Agent": "rpg-mestre-ia:1.0:anonymous" };
  };
  async function imagemHorde(prompt, opcoes, job) {
    const [w, h] = TAMANHOS.horde[opcoes.formato] || TAMANHOS.horde.Portrait;
    avisarImg({ ...job, etapa: "enviado" });
    const r = await buscar(`${HORDE}/generate/async`, {
      method: "POST", headers: hordeHeaders(),
      body: JSON.stringify({
        prompt: `${prompt.slice(0, 900)} ### text, watermark, blurry, deformed, lowres, bad anatomy`,
        params: { width: w, height: h, steps: 25, cfg_scale: 6, sampler_name: "k_euler_a", n: 1 },
        models: HORDE_MODELOS, nsfw: false, censor_nsfw: true, r2: true, shared: false,
      }),
    }, 60000);
    let j = {};
    try { j = await r.json(); } catch {}
    if (!r.ok || !j.id) throw new Error(`O AI Horde recusou o pedido: ${j.message || r.status}`);
    const id = j.id;
    hordeAtivos.add(id);
    try {
      const t0 = Date.now();
      for (;;) {
        await espera(3000);
        const c = await buscar(`${HORDE}/generate/check/${id}`, { headers: { "Client-Agent": hordeHeaders()["Client-Agent"] } }, 30000);
        const s = c.ok ? await c.json() : {};
        if (s.faulted) throw new Error("O AI Horde não conseguiu gerar a imagem. Tente de novo.");
        if (s.is_possible === false) throw new Error("Nenhum computador do AI Horde consegue fazer essa imagem agora.");
        if (s.done) break;
        if (s.processing > 0) avisarImg({ ...job, etapa: "generating", etaMs: Math.max(8000, (s.wait_time || 10) * 1000) });
        else avisarImg({ ...job, etapa: "espera", posicao: s.queue_position, etaMs: Math.max(10000, (s.wait_time || 30) * 1000),
          texto: `na fila do AI Horde${s.queue_position ? ` (posição ${s.queue_position})` : ""}${s.wait_time ? `, ~${s.wait_time}s` : ""}…` });
        if (Date.now() - t0 > 10 * 60000) throw new Error("O AI Horde está muito cheio agora (mais de 10 minutos).");
      }
      const st = await buscar(`${HORDE}/generate/status/${id}`, { headers: { "Client-Agent": hordeHeaders()["Client-Agent"] } }, 30000);
      const dados = st.ok ? await st.json() : {};
      const gen = dados.generations && dados.generations[0];
      if (!gen || !gen.img) throw new Error("O AI Horde terminou mas a imagem não veio.");
      if (gen.censored) throw new Error("O filtro do AI Horde bloqueou essa imagem. Tente mudar o prompt.");
      avisarImg({ ...job, etapa: "uploaded" });
      // O link do Horde expira: a imagem é baixada e guardada (comprimida) no próprio jogo
      return await guardarImagem(gen.img);
    } finally {
      hordeAtivos.delete(id);
    }
  }
  // Baixa a imagem e transforma num JPEG pequeno guardado dentro do jogo (data URL)
  async function guardarImagem(src) {
    const blob = src.startsWith("http") ? await (await buscar(src, {}, 60000)).blob()
      : await (await fetch("data:image/webp;base64," + src)).blob();
    return reduzirImagem(blob, 704);
  }
  // Diminui uma imagem (arquivo/blob) para caber no jogo. Refazer a imagem também apaga dados escondidos (ex.: GPS da foto).
  async function reduzirImagem(blob, lado, maxLetras = Infinity) {
    const bmp = await createImageBitmap(blob);
    let url = "";
    for (let i = 0; i < 5; i++) {
      const k = Math.min(1, (lado * Math.pow(0.8, i)) / Math.max(bmp.width, bmp.height));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(bmp.width * k));
      cv.height = Math.max(1, Math.round(bmp.height * k));
      const g = cv.getContext("2d");
      g.fillStyle = "#18142e"; // fundo para PNG transparente
      g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      url = cv.toDataURL("image/jpeg", 0.8);
      if (url.length <= maxLetras) break;
    }
    return url;
  }
  function cancelarHorde() {
    for (const id of hordeAtivos) {
      try { fetch(`${HORDE}/generate/status/${id}`, { method: "DELETE", headers: { "Client-Agent": hordeHeaders()["Client-Agent"] } }); } catch {}
    }
    hordeAtivos.clear();
  }

  // ----- Perchance (o jeito antigo: precisa da aba perchance.org/api-gen aberta) -----
  function imagemPerchance(prompt, opcoes, job) {
    return enfileirar(() => {
      let url = null;
      avisarImg({ ...job, etapa: "enviado" });
      return enviarBruto({
        type: "generate", prompt, numImages: 1, shape: opcoes.formato || "Portrait",
        negativePrompt: "text, watermark, blurry, deformed", progress: "generating",
      }, (e, fim) => {
        if (e.type === "queued") avisarImg({ ...job, etapa: "espera", posicao: e.position });
        if (e.type === "ack") avisarImg({ ...job, etapa: "aceito", etaMs: e.batch && e.batch.etaMs });
        if (e.type === "progress") avisarImg({ ...job, etapa: e.stage || "generating" });
        if (e.type === "image" && e.url) url = e.url;
        if (e.type === "result") {
          const u = url || (e.images && e.images[0] && e.images[0].url);
          if (u) fim(null, u);
          else if (e.complete !== false) fim(new Error("A imagem não chegou. Tente de novo."));
        }
      }, 240000);
    });
  }

  // Gera 1 imagem e devolve o link. opcoes: { formato: "Portrait" | "Landscape" | "Square", rotulo }
  // Se o Pollinations ou o Horde falhar, tenta o outro (os dois funcionam sem aba aberta).
  function imagem(prompt, opcoes = {}) {
    const job = { id: ++seqImg, rotulo: opcoes.rotulo || "🎨 Gerando imagem" };
    const prov = lerImgCfg().provedor;
    avisarImg({ ...job, etapa: "fila" });
    const fazer = { perchance: imagemPerchance, pollinations: imagemPollinations, horde: imagemHorde };
    const p = prov === "perchance" || !fazer[prov]
      ? imagemPerchance(prompt, opcoes, job)
      : enfileirarImg(async () => {
          try {
            return await fazer[prov](prompt, opcoes, job);
          } catch (e) {
            if (e.cancelado) throw e;
            const outro = prov === "pollinations" ? "horde" : "pollinations";
            aviso(`${PROVEDORES_IMG[prov]} falhou (${e.message}); tentando o ${PROVEDORES_IMG[outro]}...`);
            try { return await fazer[outro](prompt, opcoes, job); }
            finally { aviso(""); }
          }
        });
    p.then(() => avisarImg({ ...job, etapa: "pronto" }),
      e => avisarImg({ ...job, etapa: e && e.cancelado ? "cancelado" : "erro" }));
    return p;
  }

  function ping() {
    return enfileirar(() => enviarBruto({ type: "ping" }, (e, fim) => {
      if (e.type !== "ack" && e.type !== "queued") fim(null, e);
    }, 20000));
  }

  return { conectar, texto, podeVerFoto, verFoto, reduzirImagem, imagem, aoImagem, lerImgCfg, salvarImgCfg, PROVEDORES_IMG, ping, aoAvisar, cancelarTudo, lerGemini, salvarGemini, usandoGemini, testarGemini, MODELO_PADRAO };
})();
