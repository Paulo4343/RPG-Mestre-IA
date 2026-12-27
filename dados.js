// Guarda os mundos no navegador (localStorage).
const Dados = {
  CHAVE: "rpgMestreIA.mundos.v1",
  mundos: [],

  novoId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  },

  carregar() {
    try {
      this.mundos = JSON.parse(localStorage.getItem(this.CHAVE)) || [];
    } catch {
      this.mundos = [];
    }
    // Completa campos que faltarem (útil quando o programa ganhar novidades).
    // escala100: mundos antigos (atributos de 1 a 10) são convertidos para 1 a 100 pelo app.js
    // habSozinha: habilidades valem sozinhas no teste (antes eram somadas ao atributo) — mundos antigos são ajustados pelo app.js
    this.mundos = this.mundos.map(m => {
      const e100 = !!m.escala100, hs = !!m.habSozinha, e20 = !!m.escala20;
      const w = Object.assign(this.novoMundo(), m);
      w.escala100 = e100; w.habSozinha = hs; w.escala20 = e20;
      return w;
    });
    // Mundos antigos ganham o atributo Constituição (ele aumenta a Vida)
    this.mundos.forEach(m => {
      const tem = m.atributos.some(a => a.id === "constituicao" || /constitu/i.test(a.nome.normalize("NFD").replace(/[̀-ͯ]/g, "")));
      if (!tem) m.atributos.push({ id: "constituicao", nome: "Constituição", descricao: "Vigor físico e resistência; aumenta a Vida" });
    });
  },

  salvar() {
    try {
      localStorage.setItem(this.CHAVE, JSON.stringify(this.mundos));
      return true;
    } catch (e) {
      alert(/quota/i.test(e.name + e.message)
        ? "A memória do jogo neste navegador está cheia, então isto não foi salvo.\n\nApague algumas fotos ou imagens (🗑️) ou um mundo que não usa mais. Antes, faça uma cópia em 📤 Exportar."
        : "Não consegui salvar no navegador: " + e.message);
      return false;
    }
  },

  novoMundo() {
    const atributos = [
      ["forca", "Força", "Poder físico e resistência"],
      ["destreza", "Destreza", "Agilidade, reflexos e precisão"],
      ["inteligencia", "Inteligência", "Raciocínio, memória e conhecimento"],
      ["carisma", "Carisma", "Presença, lábia e força de vontade"],
      ["constituicao", "Constituição", "Vigor físico e resistência; aumenta a Vida"],
    ].map(([id, nome, descricao]) => ({ id, nome, descricao }));

    const habilidades = [
      ["atletismo", "Atletismo", "forca"],
      ["luta", "Luta", "forca"],
      ["furtividade", "Furtividade", "destreza"],
      ["pontaria", "Pontaria", "destreza"],
      ["percepcao", "Percepção", "inteligencia"],
      ["conhecimento", "Conhecimento", "inteligencia"],
      ["persuasao", "Persuasão", "carisma"],
      ["intimidacao", "Intimidação", "carisma"],
    ].map(([id, nome, atributoId]) => ({ id, nome, atributoId, descricao: "" }));

    return {
      id: this.novoId(),
      criadoEm: Date.now(),
      nome: "Novo mundo",
      genero: "",
      descricao: "",
      historia: "",
      contexto: "",
      estiloImagem: "digital painting, fantasy art, detailed, dramatic lighting",
      capa: "", capaPrompt: "", // 🏰 imagem de capa do mundo
      escala100: true, // atributos de 1 a 100
      habSozinha: true, // o teste usa a habilidade OU o atributo (sem somar)
      escala20: true, // atributos e habilidades de 1 a 20
      lore: [],
      npcs: [],
      locais: [],
      atributos,
      habilidades,
      rastreadores: [
        { id: "vida", nome: "Vida", min: 0, max: 10, inicial: 10 },
        { id: "ouro", nome: "Ouro", min: 0, max: 9999, inicial: 10 },
      ],
      itens: [],
      personagens: [],
      sessao: { mensagens: [], ativo: 0 },
    };
  },

  novoPersonagem(m) {
    const p = {
      id: this.novoId(), nome: "", conceito: "", aparencia: "", historia: "", retrato: "",
      atributos: {}, habilidades: {}, rastreadores: {}, inventario: "",
      localInicial: "", localId: "", // 📍 rastreador de local
    };
    // Tudo começa no mínimo: o jogador distribui os pontos de criação
    const base = (m.criacao && m.criacao.atrBase) || 4; // atributos de 1 a 20: todos começam na base
    m.atributos.forEach(a => (p.atributos[a.id] = base));
    m.habilidades.forEach(h => (p.habilidades[h.id] = 0));
    m.rastreadores.forEach(r => (p.rastreadores[r.id] = r.inicial));
    return p;
  },

  novoItem(lista, m) {
    const id = this.novoId();
    switch (lista) {
      case "lore": return { id, titulo: "", chaves: "", texto: "" };
      case "locais": return { id, nome: "", descricao: "", detalhes: "" };
      case "npcs": {
        // NPCs também têm ficha (começa oculta para os jogadores)
        const n = { id, nome: "", papel: "", aparencia: "", personalidade: "", notas: "", retrato: "",
          atributos: {}, habilidades: {}, rastreadores: {}, revelado: false };
        m.atributos.forEach(a => (n.atributos[a.id] = 8)); // pessoa comum (escala 1 a 20)
        m.habilidades.forEach(h => (n.habilidades[h.id] = 0));
        m.rastreadores.forEach(r => (n.rastreadores[r.id] = r.inicial));
        return n;
      }
      case "atributos": return { id, nome: "Novo atributo", descricao: "" };
      case "habilidades": return { id, nome: "Nova habilidade", atributoId: m.atributos[0] ? m.atributos[0].id : "", descricao: "" };
      case "rastreadores": return { id, nome: "Novo rastreador", min: 0, max: 10, inicial: 10 };
      case "itens": return { id, nome: "", descricao: "" };
      case "personagens": return this.novoPersonagem(m);
    }
  },
};
