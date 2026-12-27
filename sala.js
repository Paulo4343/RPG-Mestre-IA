// 🌐 Salas online (multiplayer do modo duelo).
// O ANFITRIÃO roda o jogo de verdade (IA, dados, fichas) e publica o "estado" da partida;
// os CONVIDADOS só mostram esse estado e mandam as ações deles. Tudo passa por um canal MQTT público:
// quem souber o código da sala consegue ver a partida — não escreva nada pessoal.
const Sala = (() => {
  const BROKER = "wss://broker.emqx.io:8084/mqtt";
  const BASE = "rpgmestreia/v1/sala/";
  let cli = null, codigo = null, papel = null, jogadorId = null;
  let fnEstado = () => {}, fnAcao = () => {}, fnAviso = () => {}, fnStatus = () => {}, fnImg = () => {}, fnFoto = () => {};
  const topico = (k, extra) => BASE + codigo + "/" + k + (extra ? "/" + extra : "");

  // Código fácil de ditar: 4 letras + 4 números (sem letras que confundem, como I e O)
  function gerarCodigo() {
    const L = "ABCDEFGHJKLMNPQRSTUVWXYZ", r = crypto.getRandomValues(new Uint32Array(8));
    let s = "";
    for (let i = 0; i < 4; i++) s += L[r[i] % L.length];
    s += "-";
    for (let i = 4; i < 8; i++) s += r[i] % 10;
    return s;
  }
  const limparCodigo = c => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^([A-Z]{4})(\d{4})$/, "$1-$2");

  function conectar() {
    if (cli) { try { cli.end(true); } catch {} }
    cli = mqtt.connect(BROKER, { reconnectPeriod: 3000, clientId: "rpgsala_" + Math.random().toString(36).slice(2, 10) });
    cli.on("connect", () => {
      if (!cli) return; // a sala foi fechada antes de terminar de conectar
      // (re)assina sempre que conecta: a conexão pode cair e voltar
      if (papel === "anfitriao") cli.subscribe(topico("acoes"));
      else { cli.subscribe(topico("estado")); cli.subscribe(topico("aviso", jogadorId)); cli.subscribe(topico("img")); cli.subscribe(topico("foto", "+")); }
      fnStatus("conectado");
    });
    cli.on("offline", () => fnStatus("desconectado"));
    cli.on("error", e => fnStatus("erro", e && e.message));
    cli.on("message", (top, buf) => {
      const txt = buf.toString();
      if (!txt) return; // mensagem vazia = estado apagado
      let d;
      try { d = JSON.parse(txt); } catch { return; }
      if (top.endsWith("/acoes")) fnAcao(d);
      else if (top.endsWith("/estado")) fnEstado(d);
      else if (top.includes("/aviso/")) fnAviso(d);
      else if (top.endsWith("/img")) fnImg(d);
      else if (top.includes("/foto/")) fnFoto(top.split("/").pop(), d);
    });
  }

  // Anfitrião: cria a sala e devolve o código
  function criar() {
    papel = "anfitriao";
    codigo = gerarCodigo();
    conectar();
    return codigo;
  }
  // Convidado: entra numa sala com o código
  function entrar(cod, idJogador) {
    papel = "convidado";
    codigo = limparCodigo(cod);
    jogadorId = idJogador;
    conectar();
    return codigo;
  }
  function sair() {
    if (cli && codigo && papel === "anfitriao") {
      try {
        cli.publish(topico("estado"), JSON.stringify({ fechada: true }), { qos: 0 });
        cli.publish(topico("estado"), "", { retain: true, qos: 0 }); // apaga o estado guardado no canal
      } catch {}
    }
    const c = cli;
    setTimeout(() => { try { c && c.end(); } catch {} }, 600);
    cli = null; codigo = null; papel = null;
  }
  const publicar = (top, obj, opc) => { if (cli && codigo) try { cli.publish(top, typeof obj === "string" ? obj : JSON.stringify(obj), opc); } catch {} };
  // O estado fica "guardado" no canal (retain): quem entra depois recebe na hora
  const publicarEstado = txt => publicar(topico("estado"), txt, { retain: true, qos: 0 });
  const enviarAcao = obj => publicar(topico("acoes"), obj, { qos: 1 });
  const avisar = (idJogador, texto) => publicar(topico("aviso", idJogador), { texto }, { qos: 1 });
  // Resposta só para um jogador (ex.: a ficha que a IA sugeriu)
  const responder = (idJogador, obj) => publicar(topico("aviso", idJogador), obj, { qos: 1 });
  // Etapas das imagens sendo geradas (para a barra de progresso dos convidados)
  const publicarImg = ev => { if (papel === "anfitriao") publicar(topico("img"), ev, { qos: 0 }); };

  // Fotos enviadas do computador: vão separadas do estado, para a partida não ficar pesada.
  // NÃO ficam guardadas no canal (sem retain): quem entra depois pede ao anfitrião as que faltam.
  const publicarFoto = (ref, url) => { if (papel === "anfitriao") publicar(topico("foto", ref), { url }, { qos: 1 }); };

  return {
    publicarFoto, aoFoto: f => (fnFoto = f),
    criar, entrar, sair, publicarEstado, enviarAcao, avisar, responder, publicarImg, gerarCodigo, limparCodigo,
    aoEstado: f => (fnEstado = f), aoAcao: f => (fnAcao = f), aoAviso: f => (fnAviso = f), aoStatus: f => (fnStatus = f), aoImg: f => (fnImg = f),
    codigo: () => codigo, papel: () => papel,
  };
})();
