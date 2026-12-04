// 🎨 Barra de progresso das imagens (canto de baixo, à direita).
// A IA de imagem não diz a porcentagem exata: a barra anda pelo tempo que costuma levar
// e pelas etapas que a ponte avisa (na fila → aceito → gerando → pronto).
(() => {
  const painel = document.querySelector("#painelImg");
  if (!painel || typeof Api === "undefined" || !Api.aoImagem) return; // (Api é "const", não fica em window)
  const temSakuga = !!(window.customElements && customElements.get("sakuga-progress"));

  painel.innerHTML = `<div class="pi-topo"><b class="pi-rotulo"></b><span class="pi-fila sub"></span></div>
    <div class="pi-etapa sub"></div>
    ${temSakuga ? `<sakuga-progress class="pi-barra" label="Gerando imagem" done-label="Pronto! ✓"></sakuga-progress>`
                : `<progress class="pi-barra" max="1" value="0"></progress>`}`;
  const $p = s => painel.querySelector(s);
  const barra = $p(".pi-barra");
  const setBarra = v => { if (temSakuga) barra.set(v); else barra.value = v; };
  const zerar = () => { if (temSakuga) barra.reset(); else barra.value = 0; };

  const jobs = new Map(); // id -> { rotulo, etapa, inicio, eta }
  let atual = null, fechar = null, timer = null;

  const NOMES = {
    fila: "esperando a vez…", enviado: "enviando para a IA…", espera: "na fila da IA…",
    aceito: "a IA aceitou o pedido…", generating: "desenhando…", uploaded: "quase lá…",
    verified: "quase lá…", rerolling: "refazendo (a primeira saiu ruim)…",
  };

  function abrir() {
    if (fechar) { clearTimeout(fechar); fechar = null; }
    painel.classList.add("aberto");
  }
  function talvezFechar() {
    if ([...jobs.values()].some(j => j.etapa !== "pronto")) return;
    fechar = setTimeout(() => { painel.classList.remove("aberto"); zerar(); atual = null; }, 1800);
  }

  // Qual imagem a barra está mostrando agora: a que já foi enviada; se nenhuma, a primeira da fila
  function escolher() {
    const lista = [...jobs.entries()].filter(([, j]) => j.etapa !== "pronto");
    const ativa = lista.find(([, j]) => j.etapa !== "fila") || lista[0];
    const id = ativa ? ativa[0] : null;
    if (id !== atual && id != null) { atual = id; zerar(); }
    const j = id != null ? jobs.get(id) : null;
    if (j) {
      $p(".pi-rotulo").textContent = j.rotulo;
      $p(".pi-etapa").textContent = j.texto || (j.etapa === "espera" && j.posicao ? `na fila da IA (posição ${j.posicao})…` : (NOMES[j.etapa] || "gerando…"));
    }
    const resto = lista.length - (j ? 1 : 0);
    $p(".pi-fila").textContent = resto > 0 ? ` +${resto} na fila` : "";
  }

  // A barra anda sozinha pelo tempo (rápido no começo, mais devagar perto do fim, sem chegar a 100%)
  function andar() {
    const j = atual != null && jobs.get(atual);
    if (!j || j.etapa === "pronto" || j.etapa === "fila" || !j.inicio) return;
    const t = Date.now() - j.inicio, eta = j.eta || 25000;
    const base = j.etapa === "enviado" || j.etapa === "espera" ? 0.04 : 0.12;
    // nunca anda para trás
    j.max = Math.max(j.max || 0, Math.min(0.94, base + (0.94 - base) * (1 - Math.exp(-2 * t / eta))));
    setBarra(j.max);
  }

  // Recebe a etapa de uma imagem (daqui mesmo, ou do anfitrião numa sala online)
  function receber(ev) {
    if (!ev || ev.id == null) return;
    const j = jobs.get(ev.id) || { rotulo: ev.rotulo, etapa: "fila" };
    jobs.set(ev.id, j);
    if (ev.etapa === "erro" || ev.etapa === "cancelado") {
      jobs.delete(ev.id);
      if (atual === ev.id) {
        atual = null; zerar();
        $p(".pi-etapa").textContent = ev.etapa === "erro" ? "❌ A imagem não deu certo." : "⛔ Cancelada.";
      }
      escolher();
      talvezFechar();
      return;
    }
    if (ev.etapa === "pronto") {
      j.etapa = "pronto";
      if (atual === ev.id) { setBarra(1); $p(".pi-etapa").textContent = "✅ Imagem pronta!"; }
      // espera a explosão do fim da barra antes de passar para a próxima imagem
      setTimeout(() => { jobs.delete(ev.id); if (atual === ev.id) atual = null; escolher(); talvezFechar(); }, temSakuga ? 1600 : 600);
      return;
    }
    // quando a etapa muda de "esperando" para "desenhando", a barra recomeça a contar o tempo
    if (j.etapa !== ev.etapa && ev.etapa === "generating") j.inicio = Date.now();
    j.etapa = ev.etapa;
    j.texto = ev.texto || "";
    if (ev.posicao) j.posicao = ev.posicao;
    if (ev.etapa !== "fila" && !j.inicio) j.inicio = Date.now();
    if (ev.etaMs > 0) j.eta = Math.min(Math.max(ev.etaMs, 8000), 120000);
    abrir();
    escolher();
    andar();
    if (!timer) timer = setInterval(andar, 300);
  }
  Api.aoImagem(receber);
  // 🌐 Para o multiplayer: o anfitrião repassa as etapas e os convidados mostram a mesma barra
  window.ProgressoImg = { receber };
})();
