let rankingPercentual = [];
let rankingEvolucao = [];
let listaSimulados = [];
let modoAtual = 'percentual'; // 'percentual' | 'evolucao'

const dEl = id => document.getElementById(id);
const dEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[c]));
const fmtPct = (a, t) => t ? ((a / t) * 100).toFixed(1).replace('.', ',') + '%' : '0,0%';
const fmtNum = v => Number(v || 0).toFixed(1).replace('.', ',');
const fmtEvo = v => (v > 0 ? '+' : '') + fmtNum(v) + ' p.p.';

async function buscarTodasRespostas() {
  const tamanho = 1000;
  let inicio = 0;
  const resultado = [];

  while (true) {
    const { data, error } = await db
      .from('respostas')
      .select('id,aluno_id,questao_id,resultado,dia,simulado')
      .order('id', { ascending: true })
      .range(inicio, inicio + tamanho - 1);

    if (error) throw error;
    const lote = data || [];
    resultado.push(...lote);
    if (lote.length < tamanho) break;
    inicio += tamanho;
  }
  return resultado;
}

function deduplicar(rows) {
  const mapa = new Map();
  rows.forEach(r => {
    const chave = [r.aluno_id, r.questao_id, r.simulado, r.dia].join('|');
    const anterior = mapa.get(chave);
    if (!anterior || Number(r.id) > Number(anterior.id)) {
      mapa.set(chave, r);
    }
  });
  return [...mapa.values()];
}

function atribuirPosicoes(listaOrdenada, extrairValor) {
  let posAtual = 0;
  let ultimoValor = null;

  return listaOrdenada.map((item, index) => {
    const val = extrairValor(item);
    const empatado = ultimoValor !== null && Math.abs(val - ultimoValor) < 0.0001;
    if (!empatado) posAtual = index + 1;
    ultimoValor = val;
    return { ...item, posicao: posAtual };
  });
}

function renderPodio(lista) {
  const top3 = lista.slice(0, 3);
  if (!top3.length) {
    dEl('podioDestaques').innerHTML = '';
    return;
  }

  const titulos = ['🥇 1º Lugar', '🥈 2º Lugar', '🥉 3º Lugar'];

  if (modoAtual === 'percentual') {
    dEl('podioDestaques').innerHTML = top3.map((aluno, idx) => `
      <article class="podium-card top-${idx + 1}">
        <span class="podium-badge">${titulos[idx]}</span>
        <h3>${dEsc(aluno.nome)}</h3>
        <div class="podium-score">${fmtPct(aluno.acertos, aluno.total)}</div>
        <div class="podium-meta">
          <strong>${aluno.acertos}</strong> acertos em <strong>${aluno.total}</strong> questões (${aluno.provasFeitas} simulado${aluno.provasFeitas === 1 ? '' : 's'})
        </div>
      </article>
    `).join('');
  } else {
    dEl('podioDestaques').innerHTML = top3.map((aluno, idx) => `
      <article class="podium-card top-${idx + 1}">
        <span class="podium-badge">${titulos[idx]}</span>
        <h3>${dEsc(aluno.nome)}</h3>
        <div class="podium-score">${fmtEvo(aluno.evolucao)}</div>
        <div class="podium-meta">
          De <strong>${fmtNum(aluno.pctInicial)}%</strong> (${dEsc(aluno.simInicialNome)}) para <strong>${fmtNum(aluno.pctFinal)}%</strong> (${dEsc(aluno.simFinalNome)})
        </div>
      </article>
    `).join('');
  }
}

function renderCabecalho() {
  if (modoAtual === 'percentual') {
    dEl('cabecalhoTabela').innerHTML = `
      <th>Posição</th>
      <th>Aluno</th>
      ${listaSimulados.map(s => `<th>${dEsc(s.nome)}</th>`).join('')}
      <th>Acertos Totais</th>
      <th>Questões</th>
      <th>Aproveitamento Geral</th>
    `;
  } else {
    dEl('cabecalhoTabela').innerHTML = `
      <th>Posição</th>
      <th>Aluno</th>
      <th>1º Simulado Feito</th>
      <th>Último Simulado Feito</th>
      <th>Evolução</th>
      <th>Aproveitamento Geral</th>
    `;
  }
}

function renderTabela(filtro = '') {
  const termo = filtro.trim().toLowerCase();
  const base = modoAtual === 'percentual' ? rankingPercentual : rankingEvolucao;
  const filtrados = termo
    ? base.filter(x => x.nome.toLowerCase().includes(termo))
    : base;

  if (modoAtual === 'percentual') {
    const colSpan = 5 + listaSimulados.length;
    if (!filtrados.length) {
      dEl('tabelaDestaques').innerHTML = `<tr><td colspan="${colSpan}">Nenhum aluno encontrado com resultado registrado.</td></tr>`;
      return;
    }

    dEl('tabelaDestaques').innerHTML = filtrados.map(x => {
      const classeRank = x.posicao <= 3 ? `rank-${x.posicao}` : '';
      const colunasSimulados = listaSimulados.map(s => {
        const st = x.porSimulado[s.codigo];
        if (!st || !st.total) return `<td><span style="opacity:.45">—</span></td>`;
        return `<td>${st.acertos}/${st.total} <small style="opacity:.7">(${fmtPct(st.acertos, st.total)})</small></td>`;
      }).join('');

      return `
        <tr>
          <td><span class="rank-pill ${classeRank}">${x.posicao}º</span></td>
          <td><strong>${dEsc(x.nome)}</strong></td>
          ${colunasSimulados}
          <td><strong>${x.acertos}</strong></td>
          <td>${x.total}</td>
          <td><strong style="color:#38bdf8">${fmtPct(x.acertos, x.total)}</strong></td>
        </tr>
      `;
    }).join('');
  } else {
    if (!filtrados.length) {
      dEl('tabelaDestaques').innerHTML = `<tr><td colspan="6">Nenhum aluno encontrado com pelo menos 2 simulados realizados.</td></tr>`;
      return;
    }

    dEl('tabelaDestaques').innerHTML = filtrados.map(x => {
      const classeRank = x.posicao <= 3 ? `rank-${x.posicao}` : '';
      const classeEvo = x.evolucao > 0 ? 'evo-pos' : (x.evolucao < 0 ? 'evo-neg' : '');

      return `
        <tr>
          <td><span class="rank-pill ${classeRank}">${x.posicao}º</span></td>
          <td><strong>${dEsc(x.nome)}</strong></td>
          <td>${fmtNum(x.pctInicial)}% <small style="opacity:.7">(${dEsc(x.simInicialNome)})</small></td>
          <td>${fmtNum(x.pctFinal)}% <small style="opacity:.7">(${dEsc(x.simFinalNome)})</small></td>
          <td><span class="${classeEvo}">${fmtEvo(x.evolucao)}</span></td>
          <td><strong style="color:#38bdf8">${fmtPct(x.acertos, x.total)}</strong></td>
        </tr>
      `;
    }).join('');
  }
}

function atualizarVisao() {
  const filtro = dEl('buscaDestaque').value || '';
  renderCabecalho();

  if (modoAtual === 'percentual') {
    dEl('tituloCategoria').textContent = 'Maior aproveitamento geral';
    dEl('statusDestaques').textContent =
      `${rankingPercentual.length} alunos avaliados em ${listaSimulados.length} simulado(s) • Ordenado do maior para o menor aproveitamento`;
    renderPodio(rankingPercentual);
  } else {
    dEl('tituloCategoria').textContent = 'Melhor evolução entre simulados';
    dEl('statusDestaques').textContent =
      `${rankingEvolucao.length} alunos com 2 ou mais simulados • Ordenado pela maior evolução em pontos percentuais`;
    renderPodio(rankingEvolucao);
  }

  renderTabela(filtro);
}

async function init() {
  try {
    const menuBtn = dEl('menuBtn');
    const sidebar = dEl('sidebar');
    if (menuBtn && sidebar) {
      menuBtn.addEventListener('click', () => sidebar.classList.toggle('open'));
    }

    const [simRes, alunosRes, respostasRaw] = await Promise.all([
      db.from('simulados').select('id,codigo,nome').order('id'),
      db.from('alunos').select('id,nome,presente_na_aba_alunos'),
      buscarTodasRespostas()
    ]);

    if (simRes.error || alunosRes.error) {
      throw (simRes.error || alunosRes.error);
    }

    listaSimulados = simRes.data || [];
    const mapaNomeSim = new Map(listaSimulados.map(s => [s.codigo, s.nome]));
    const alunosAtivos = (alunosRes.data || []).filter(a => a.presente_na_aba_alunos !== false);
    const mapaAlunos = new Map(alunosAtivos.map(a => [Number(a.id), a.nome]));

    const respostas = deduplicar(respostasRaw).filter(r => mapaAlunos.has(Number(r.aluno_id)));

    const agrupado = new Map();
    alunosAtivos.forEach(a => {
      agrupado.set(Number(a.id), {
        id: Number(a.id),
        nome: a.nome,
        acertos: 0,
        total: 0,
        porSimulado: {}
      });
    });

    respostas.forEach(r => {
      const id = Number(r.aluno_id);
      const item = agrupado.get(id);
      if (!item) return;

      item.total += 1;
      if (r.resultado === 'Acerto') item.acertos += 1;

      if (r.simulado) {
        if (!item.porSimulado[r.simulado]) {
          item.porSimulado[r.simulado] = { acertos: 0, total: 0 };
        }
        item.porSimulado[r.simulado].total += 1;
        if (r.resultado === 'Acerto') {
          item.porSimulado[r.simulado].acertos += 1;
        }
      }
    });

    // 1) Ranking por maior percentual geral
    const basePercentual = [...agrupado.values()]
      .filter(x => x.total > 0)
      .map(x => ({
        ...x,
        percentual: (x.acertos / x.total) * 100,
        provasFeitas: Object.values(x.porSimulado).filter(s => s.total > 0).length
      }))
      .sort((a, b) =>
        b.percentual - a.percentual ||
        b.acertos - a.acertos ||
        a.nome.localeCompare(b.nome)
      );

    rankingPercentual = atribuirPosicoes(basePercentual, x => x.percentual);

    // 2) Ranking por melhor evolução (do primeiro simulado feito até o último simulado feito)
    const ordemCodigosSimulados = listaSimulados.map(s => s.codigo);
    const baseEvolucao = [...agrupado.values()]
      .map(x => {
        const feitos = ordemCodigosSimulados
          .filter(cod => x.porSimulado[cod] && x.porSimulado[cod].total > 0)
          .map(cod => ({
            codigo: cod,
            nome: mapaNomeSim.get(cod) || cod,
            pct: (x.porSimulado[cod].acertos / x.porSimulado[cod].total) * 100
          }));

        if (feitos.length < 2) return null;

        const primeiro = feitos[0];
        const ultimo = feitos[feitos.length - 1];
        const evolucao = ultimo.pct - primeiro.pct;

        return {
          ...x,
          simInicialNome: primeiro.nome,
          pctInicial: primeiro.pct,
          simFinalNome: ultimo.nome,
          pctFinal: ultimo.pct,
          evolucao,
          percentualGeral: x.total ? (x.acertos / x.total) * 100 : 0
        };
      })
      .filter(Boolean)
      .sort((a, b) =>
        b.evolucao - a.evolucao ||
        b.pctFinal - a.pctFinal ||
        a.nome.localeCompare(b.nome)
      );

    rankingEvolucao = atribuirPosicoes(baseEvolucao, x => x.evolucao);

    dEl('btnMaiorPct').addEventListener('click', () => {
      modoAtual = 'percentual';
      dEl('btnMaiorPct').classList.add('active');
      dEl('btnMelhorEvo').classList.remove('active');
      atualizarVisao();
    });

    dEl('btnMelhorEvo').addEventListener('click', () => {
      modoAtual = 'evolucao';
      dEl('btnMelhorEvo').classList.add('active');
      dEl('btnMaiorPct').classList.remove('active');
      atualizarVisao();
    });

    dEl('buscaDestaque').addEventListener('input', e => renderTabela(e.target.value));

    atualizarVisao();
  } catch (err) {
    console.error(err);
    dEl('statusDestaques').textContent = 'Erro ao carregar os dados do Supabase.';
    dEl('tabelaDestaques').innerHTML = '<tr><td colspan="5">Não foi possível carregar o Quadro de Honra.</td></tr>';
  }
}

init();
