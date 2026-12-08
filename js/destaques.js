let classificacaoCompleta = [];
let listaSimulados = [];

const el = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[c]));
const fmtPct = (a, t) => t ? ((a / t) * 100).toFixed(1).replace('.', ',') + '%' : '0,0%';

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

function renderPodio(lista) {
  const top3 = lista.slice(0, 3);
  if (!top3.length) {
    el('podioDestaques').innerHTML = '';
    return;
  }

  const titulos = ['🥇 1º Lugar', '🥈 2º Lugar', '🥉 3º Lugar'];
  el('podioDestaques').innerHTML = top3.map((aluno, idx) => `
    <article class="podium-card top-${idx + 1}">
      <span class="podium-badge">${titulos[idx]}</span>
      <h3>${esc(aluno.nome)}</h3>
      <div class="podium-score">${fmtPct(aluno.acertos, aluno.total)}</div>
      <div class="podium-meta">
        <strong>${aluno.acertos}</strong> acertos em <strong>${aluno.total}</strong> questões (${aluno.provasFeitas} simulado${aluno.provasFeitas === 1 ? '' : 's'})
      </div>
    </article>
  `).join('');
}

function renderTabela(filtro = '') {
  const termo = filtro.trim().toLowerCase();
  const filtrados = termo
    ? classificacaoCompleta.filter(x => x.nome.toLowerCase().includes(termo))
    : classificacaoCompleta;

  const colSpan = 5 + listaSimulados.length;

  if (!filtrados.length) {
    el('tabelaDestaques').innerHTML = `<tr><td colspan="${colSpan}">Nenhum aluno encontrado com resultado registrado.</td></tr>`;
    return;
  }

  el('tabelaDestaques').innerHTML = filtrados.map(x => {
    const classeRank = x.posicao <= 3 ? `rank-${x.posicao}` : '';
    const colunasSimulados = listaSimulados.map(s => {
      const st = x.porSimulado[s.codigo];
      if (!st || !st.total) return `<td><span style="opacity:.45">—</span></td>`;
      return `<td>${st.acertos}/${st.total} <small style="opacity:.7">(${fmtPct(st.acertos, st.total)})</small></td>`;
    }).join('');

    return `
      <tr>
        <td><span class="rank-pill ${classeRank}">${x.posicao}º</span></td>
        <td><strong>${esc(x.nome)}</strong></td>
        ${colunasSimulados}
        <td><strong>${x.acertos}</strong></td>
        <td>${x.total}</td>
        <td><strong style="color:#38bdf8">${fmtPct(x.acertos, x.total)}</strong></td>
      </tr>
    `;
  }).join('');
}

async function init() {
  try {
    const menuBtn = el('menuBtn');
    const sidebar = el('sidebar');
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
    const alunosAtivos = (alunosRes.data || []).filter(a => a.presente_na_aba_alunos !== false);
    const mapaAlunos = new Map(alunosAtivos.map(a => [Number(a.id), a.nome]));

    // Monta cabeçalho dinâmico com cada simulado
    el('cabecalhoTabela').innerHTML = `
      <th>Posição</th>
      <th>Aluno</th>
      ${listaSimulados.map(s => `<th>${esc(s.nome)}</th>`).join('')}
      <th>Acertos Totais</th>
      <th>Questões</th>
      <th>Aproveitamento Geral</th>
    `;

    const respostas = deduplicar(respostasRaw).filter(r => mapaAlunos.has(Number(r.aluno_id)));

    const agrupado = new Map();
    alunosAtivos.forEach(a => {
      agrupado.set(Number(a.id), {
        id: Number(a.id),
        nome: a.nome,
        acertos: 0,
        total: 0,
        simuladosSet: new Set(),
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
        item.simuladosSet.add(r.simulado);
        if (!item.porSimulado[r.simulado]) {
          item.porSimulado[r.simulado] = { acertos: 0, total: 0 };
        }
        item.porSimulado[r.simulado].total += 1;
        if (r.resultado === 'Acerto') {
          item.porSimulado[r.simulado].acertos += 1;
        }
      }
    });

    // Filtra quem fez pelo menos 1 questão e ordena do MAIOR para o MENOR aproveitamento
    const ordenados = [...agrupado.values()]
      .filter(x => x.total > 0)
      .map(x => ({
        ...x,
        percentual: (x.acertos / x.total) * 100,
        provasFeitas: x.simuladosSet.size
      }))
      .sort((a, b) =>
        b.percentual - a.percentual ||
        b.acertos - a.acertos ||
        a.nome.localeCompare(b.nome)
      );

    // Atribui posições (respeitando empate exato)
    let posAtual = 0;
    let ultimoPct = null;
    classificacaoCompleta = ordenados.map((item, index) => {
      const empatado = ultimoPct !== null && Math.abs(item.percentual - ultimoPct) < 0.0001;
      if (!empatado) posAtual = index + 1;
      ultimoPct = item.percentual;
      return { ...item, posicao: posAtual };
    });

    el('statusDestaques').textContent =
      `${classificacaoCompleta.length} alunos avaliados em ${listaSimulados.length} simulado(s) • Ordenado do maior para o menor aproveitamento`;

    renderPodio(classificacaoCompleta);
    renderTabela();

    el('buscaDestaque').addEventListener('input', e => renderTabela(e.target.value));
  } catch (err) {
    console.error(err);
    el('statusDestaques').textContent = 'Erro ao carregar os dados do Supabase.';
    el('tabelaDestaques').innerHTML = '<tr><td colspan="5">Não foi possível carregar o Quadro de Honra.</td></tr>';
  }
}

init();
