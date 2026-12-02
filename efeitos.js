// 💥 Efeitos estilo anime (Sakuga VFX, licença MIT — pasta sakuga/).
// Se o arquivo do Sakuga não carregar, tudo aqui simplesmente não faz nada: o jogo continua igual.
const Efeitos = (() => {
  const fx = () => window.SakugaFX;
  const ligado = () => {
    if (!fx()) return false;
    try { return localStorage.getItem("rpgMestreIA.efeitos") !== "0"; } catch { return true; }
  };

  // Um efeito com erro nunca pode travar o jogo
  const seguro = f => (...a) => { try { return f(...a); } catch (e) { console.warn("efeito:", e); } };

  // Espera a tela terminar de desenhar antes de achar a posição dos elementos
  const depois = f => requestAnimationFrame(() => requestAnimationFrame(() => { try { f(); } catch (e) { console.warn("efeito:", e); } }));

  // Centro de um elemento (ou do meio da tela, se ele não existir)
  function ponto(el, fx_ = 0.5, fy = 0.5) {
    if (el && el.isConnected) return fx().at(el, fx_, fy);
    return { x: scrollX + innerWidth / 2, y: scrollY + innerHeight / 2, w: 0, h: 0 };
  }

  // 🎲 Quando o dado revela o resultado. nivel: 0 fracasso extremo … 4 extremo
  function dado(el, nivel) {
    if (!ligado() || !el) return;
    const F = fx(), d20 = el.querySelector(".d20") || el, c = ponto(d20);
    if (nivel === 4) {           // EXTREMO: impacto grande + ドン!
      F.burst(c.x, c.y, { r: 70, spikes: 15 });
      F.shards(c.x, c.y, { n: 11, speed: 260 });
      F.puff(c.x - 30, c.y + 10, { vx: -40, size: 15 });
      F.puff(c.x + 30, c.y + 10, { vx: 40, size: 15 });
      F.sfx("don", c.x + 70, c.y - 40, { size: 90 });
      F.later(250, () => F.kira(c.x + 28, c.y - 26, { r: 12 }));
    } else if (nivel === 3) {    // BOM: tracinhos + ポン
      F.ticks(c.x + 18, c.y - 18, { n: 4, r: 14, len: 14 });
      F.puff(c.x, c.y + 18, { n: 4, size: 10, vy: -10 });
      F.sfx("pon", c.x + 62, c.y - 30, { size: 56, ...F.hollow() });
    } else if (nivel === 2) {    // NORMAL: um "clique" discreto
      F.ticks(c.x + 16, c.y - 16, { n: 3, r: 10, len: 10 });
      F.sfx("kachi", c.x + 55, c.y - 26, { size: 44, ...F.hollow() });
    } else if (nivel === 1) {    // FRACASSO: tremidinha
      F.wob(c.x - c.w / 2 - 6, c.y, { dir: -1 });
      F.wob(c.x + c.w / 2 + 6, c.y, { dir: 1 });
    } else if (nivel === 0) {    // FRACASSO EXTREMO: fumaça caindo + ズザッ
      F.wob(c.x - c.w / 2 - 6, c.y, { dir: -1, r: 20 });
      F.wob(c.x + c.w / 2 + 6, c.y, { dir: 1, r: 20 });
      F.puff(c.x, c.y + 20, { n: 6, size: 16, vy: 25, life: 1 });
      F.sfx("zuza", c.x + 60, c.y + 10, { size: 64, ...F.dotted() });
    }
  }

  // ⚔️ Resultado de um ataque, desenhado em cima da última mensagem do chat
  // tipo: "dano" | "defesa" | "esquiva" | "contra" | "falhou"
  function golpe(tipo) {
    if (!ligado()) return;
    depois(() => {
      const F = fx(), log = document.querySelector("#log");
      const todas = log ? log.querySelectorAll(".msg") : [];
      const alvo = todas[todas.length - 1];
      const c = alvo ? ponto(alvo, 0.5, 0.5) : ponto(log, 0.5, 0.8);
      if (tipo === "dano") {
        F.burst(c.x, c.y, { r: 60 });
        F.shards(c.x, c.y, { n: 9 });
        F.lines(c.x - 80, c.y, { dir: Math.PI, n: 6 });
        F.sfx("don", c.x + 60, c.y - 30, { size: 80 });
      } else if (tipo === "defesa") {
        F.ring(c.x, c.y, { rx: 60, ry: 18 });
        F.ticks(c.x + 40, c.y - 14, { n: 3 });
        F.sfx("kachi", c.x + 70, c.y - 24, { size: 54, ...F.hollow() });
      } else if (tipo === "esquiva") {
        F.lines(c.x + 40, c.y, { dir: 0, n: 8, len: 70 });
        F.puff(c.x - 30, c.y + 10, { vx: -30, size: 12 });
        F.sfx("shu", c.x + 60, c.y - 24, { size: 60 });
      } else if (tipo === "contra") {
        F.slash(c.x, c.y, { len: 130 });
        F.later(180, () => F.burst(c.x + 30, c.y - 10, { r: 55 }));
        F.later(180, () => F.sfx("don", c.x + 80, c.y - 34, { size: 80 }));
      }
    });
  }

  // ❤️ Alguém perdeu vida: golpe em cima do cartão dele (quanto mais dano, maior)
  function danoFicha(el, n) {
    if (!ligado() || !el) return;
    const id = el.dataset.ficha;
    depois(() => {
      const alvo = el.isConnected ? el : document.querySelector(`[data-ficha="${id}"]`);
      if (!alvo) return;
      const F = fx(), foto = alvo.querySelector("img") || alvo, c = ponto(foto), forte = n >= 3;
      F.burst(c.x, c.y, { r: forte ? 56 : 38, spikes: forte ? 15 : 11 });
      F.shards(c.x, c.y, { n: forte ? 9 : 5, speed: 200 });
      F.slash(c.x + 10, c.y, { len: forte ? 90 : 60, ang: -0.6, life: 0.35 });
      if (forte) F.sfx("don", c.x + 70, c.y - 34, { size: 70 });
    });
  }

  // 💀 Morte: impacto, fumaça subindo (a "alma" indo embora) e ゴゴゴゴ
  function morte(el) {
    if (!ligado() || !el) return;
    const id = el.dataset.ficha;
    depois(() => {
      const alvo = el.isConnected ? el : document.querySelector(`[data-ficha="${id}"]`);
      if (!alvo) return;
      const F = fx(), foto = alvo.querySelector("img") || alvo, c = ponto(foto);
      F.burst(c.x, c.y, { r: 80, spikes: 17, life: 0.5 });
      F.shards(c.x, c.y, { n: 12, speed: 240 });
      F.later(250, () => {
        F.puff(c.x, c.y - 10, { n: 7, size: 18, vy: -60, life: 1.6 });
        F.donut(c.x + 10, c.y - 30, { r: 26, vx: 10, vy: -70, life: 1.6 });
      });
      F.later(500, () => F.donut(c.x - 6, c.y - 50, { r: 16, vx: -8, vy: -60, life: 1.4 }));
      F.sfx("gogo", c.x + 80, c.y - 20, { size: 110, life: 1.6, ...F.dotted() });
    });
  }

  // ➤ Botão "Enviar ação": um soquinho
  function enviar(el) {
    if (!ligado() || !el) return;
    const F = fx(), c = ponto(el);
    F.ticks(c.x, c.y - c.h / 2 - 4, { dir: -Math.PI / 2, n: 3, r: 4, len: 12, fan: 0.5 });
    F.lines(c.x - c.w / 2 - 6, c.y, { dir: Math.PI, n: 4, len: 26, spread: 14 });
    F.puff(c.x + c.w / 2, c.y + c.h / 2, { n: 3, size: 7, vx: 25 });
  }

  // ⭐ Subiu de nível: festa no meio da tela
  function nivel() {
    if (!ligado()) return;
    depois(() => {
      const F = fx(), c = ponto(null);
      F.burst(c.x, c.y, { r: 90, spikes: 16 });
      F.shards(c.x, c.y, { n: 14, speed: 300 });
      F.later(150, () => F.kira(c.x - 60, c.y - 50, { r: 14 }));
      F.later(300, () => F.kira(c.x + 70, c.y - 30, { r: 12 }));
      F.sfx("don", c.x, c.y - 70, { size: 110 });
    });
  }

  // 📢 Avisinho animado no canto da tela (um de cada vez, em fila)
  const fila = [];
  let mostrando = false;
  function aviso(texto) {
    const t = document.querySelector("#toast");
    if (!ligado() || !t || typeof t.show !== "function") return;
    fila.push(texto);
    if (!mostrando) proximo(t);
  }
  function proximo(t) {
    const texto = fila.shift();
    if (texto == null) { mostrando = false; return; }
    mostrando = true;
    t.show(texto);
    setTimeout(() => proximo(t), 2900);
  }

  // 🔘 Botões de cima: além da "mola" do próprio botão, um estalo embaixo dele
  function botaoTopo(el) {
    if (!ligado() || !el) return;
    const F = fx(), c = ponto(el);
    F.puff(c.x - c.w / 2, c.y + c.h / 2, { n: 3, size: 8, vx: -30, vy: 10, life: 0.6 });
    F.puff(c.x + c.w / 2, c.y + c.h / 2, { n: 3, size: 8, vx: 30, vy: 10, life: 0.6 });
    F.ticks(c.x + c.w / 2 - 4, c.y + c.h / 2 + 4, { dir: 0.9, n: 3, r: 5, len: 12 });
    F.sfx("kachi", c.x, c.y + c.h / 2 + 34, { size: 50, rot: 0.1, ...F.hollow() });
  }

  // 🗂️ Abas e menu (Mundo, Personagens, Jogar, abas do editor…).
  // A tela é redesenhada no clique, então: efeito no lugar do clique e, depois, a aba nova "pousa" com mola.
  function aba(b) {
    if (!ligado() || !b) return;
    const F = fx(), c = ponto(b), sel = `[data-a="${b.dataset.a}"][data-t="${b.dataset.t}"]`;
    F.lines(c.x - c.w / 2 - 4, c.y, { dir: Math.PI, n: 4, len: 22, spread: 12, life: 0.25 });
    depois(() => {
      const novo = document.querySelector(sel);
      if (!novo) return;
      const d = ponto(novo);
      if (novo.animate) novo.animate([
        { transform: "scale(1.18, 0.72)" },   // amassa (achatado e largo)
        { transform: "scale(0.9, 1.14)" },    // estica para cima
        { transform: "scale(1.04, 0.97)" },
        { transform: "scale(1)" },
      ], { duration: 420, easing: "ease-out" });
      F.ticks(d.x + d.w / 2 - 4, d.y - d.h / 2 + 2, { dir: -0.9, n: 3, r: 5, len: 14 });
      F.puff(d.x - d.w / 2, d.y + d.h / 2, { n: 3, size: 7, vx: -26, vy: 4, life: 0.55 });
      F.puff(d.x + d.w / 2, d.y + d.h / 2, { n: 3, size: 7, vx: 26, vy: 4, life: 0.55 });
      F.sfx("pon", d.x + d.w / 2 + 22, d.y - d.h / 2 - 8, { size: 40, ...F.hollow() });
    });
  }

  // ⌨️ Campos de texto: a caixa "cede" um pouquinho a cada tecla, como uma mola (sem fumacinha)
  const eCampo = el => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|search|email|url|)$/.test(el.type || "")));
  function digitar(el) {
    if (!ligado() || !eCampo(el) || !el.isConnected) return;
    if (el.animate) el.animate([{ transform: "scale(0.992)" }, { transform: "scale(1.003)" }, { transform: "scale(1)" }],
      { duration: 160, easing: "ease-out" });
  }
  function focar(el) {
    if (!ligado() || !eCampo(el)) return;
    const F = fx(), c = ponto(el, 1, 0);
    F.ticks(c.x - 6, c.y - 4, { dir: -1.05, n: 3, r: 5, len: 17, fan: 0.36, life: 0.5 });
  }
  document.addEventListener("input", ev => seguro(digitar)(ev.target));
  document.addEventListener("focusin", ev => seguro(focar)(ev.target));

  function setLigado(v) { try { localStorage.setItem("rpgMestreIA.efeitos", v ? "1" : "0"); } catch {} }

  // Botões de cima ganham o estalo quando clicados
  document.querySelectorAll("sakuga-button.sk-topo").forEach(b => b.addEventListener("click", () => seguro(botaoTopo)(b)));

  return { dado: seguro(dado), golpe: seguro(golpe), enviar: seguro(enviar), aba: seguro(aba), danoFicha: seguro(danoFicha), morte: seguro(morte), nivel: seguro(nivel), aviso: seguro(aviso),
    ligado, setLigado, disponivel: () => !!fx() };
})();
