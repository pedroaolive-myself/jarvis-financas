// === PAINEL PRINCIPAL (KPIS, RADAR 30D, METAS E FLUXO) ===
function renderKPIs(saldos, fluxo, diasData) {
  const sumBy = (tipos) => saldos.filter((c) => tipos.includes(c.tipo)).reduce((a, c) => a + Number(c.saldo_disponivel || 0), 0);
  const mesAtual = todayISO().slice(0, 7) + '-01';
  const faturasMes = fluxo
    .filter((f) => f.tipo_carteira === 'CREDITO' && f.mes_fatura === mesAtual)
    .reduce((a, f) => a + Number(f.total_despesas || 0), 0);

  document.getElementById('kpiConta').textContent = fmtMoney(sumBy(['CONTA']));
  document.getElementById('kpiVA').textContent = fmtMoney(sumBy(['VA']));
  document.getElementById('kpiFatura').textContent = fmtMoney(faturasMes);
  document.getElementById('kpiPatrimonio').textContent = fmtMoney(sumBy(['RESERVA', 'INVESTIMENTO']));

  const dias = diasData ? Number(diasData.dias_no_plano_atual || 0) : 0;
  document.getElementById('diasPlanoBadge').textContent = `${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}

function renderRadar(items) {
  const box = document.getElementById('radarContainer');
  if (!box) return;
  if (!items.length) {
    box.innerHTML = '<p class="item-sub">Cadastre custos fixos no Menu → Custos Fixos & Metas (faturas entram automaticamente).</p>';
    return;
  }
  const bMap = {
    ATRASADO: ['b-danger', 'Atrasado'],
    ALERTA: ['b-warn', 'Vence em breve'],
    NO_PRAZO: ['b-free', 'No prazo'],
    PAGO: ['b-ok', 'Pago']
  };
  box.innerHTML = items.map((r) => {
    const [bClass, bText] = bMap[r.status_vencimento] || ['b-free', r.status_vencimento];
    const diaTxt = r.pago_mes ? 'Quitado'
      : r.dias_restantes < 0 ? `${Math.abs(r.dias_restantes)}d atraso`
      : r.dias_restantes === 0 ? 'Vence hoje'
      : `em ${r.dias_restantes}d`;
    const acaoBtn = r.pago_mes ? ''
      : r.origem_tipo === 'CUSTO_FIXO'
        ? `<button class="btn-ok" onclick="pagarFixo('${r.origem_id}')">Pagar</button>`
        : `<button class="btn-warn" onclick="prepararPgtoFatura('${r.origem_id}')">Lançar Pgto</button>`;
    const aprox = (!privacyMode && !r.valor_exato) ? '≈ ' : '';
    return `
      <div class="list-item">
        <div>
          <div class="item-title">${esc(r.titulo)} <span class="badge ${bClass}">${bText}</span></div>
          <div class="item-sub">Vence ${brDate(r.data_vencimento)} (${diaTxt}) · ${esc(r.forma_pagamento)}${r.carteira_padrao ? ' · ' + esc(r.carteira_padrao) : ''}</div>
        </div>
        <div class="actions-col">
          <strong style="font-size:0.86rem">${aprox}${fmtMoney(r.valor_previsto)}</strong>
          ${acaoBtn}
        </div>
      </div>`;
  }).join('');
}

window.pagarFixo = async (origemId) => {
  if (!currentProfile) return alert('Vincule seu usuário em public.usuarios primeiro.');
  const item = radarCache.find((r) => r.origem_id === origemId && r.origem_tipo === 'CUSTO_FIXO');
  if (!item) return;
  const raw = prompt(`Valor efetivamente pago em "${item.titulo}" (R$):`, Number(item.valor_previsto).toFixed(2).replace('.', ','));
  if (raw === null) return;
  const val = parseMoney(raw);
  if (!val || val <= 0) return alert('Valor inválido.');

  const fallbackConta = !item.carteira_padrao ? (carteirasCache.find((c) => c.tipo === 'CONTA')?.id || null) : null;
  const { error } = await db.rpc('pagar_compromisso_fixo', {
    p_usuario_id: currentProfile.id,
    p_compromisso_id: origemId,
    p_valor_pago: val,
    p_carteira_id: fallbackConta,
    p_data_pagamento: todayISO()
  });
  if (error) alert(`Erro ao dar baixa: ${error.message}`);
  else initSession();
};

window.prepararPgtoFatura = (cartaoId) => {
  const item = radarCache.find((r) => r.origem_id === cartaoId && r.origem_tipo === 'FATURA_CARTAO');
  if (!item) return;
  const contaOrigem = carteirasCache.find((c) => c.tipo === 'CONTA');
  document.getElementById('lTipo').value = 'PAGAMENTO_FATURA';
  if (contaOrigem) document.getElementById('lCarteira').value = contaOrigem.id;
  document.getElementById('lDestino').value = cartaoId;
  document.getElementById('lValor').value = Number(item.valor_previsto).toFixed(2);
  document.getElementById('lCategoria').value = 'Fatura';
  document.getElementById('lDesc').value = item.titulo;
  toggleLancFields();
  switchTab('lancar');
};

function renderMetas(metas) {
  const box = document.getElementById('metasContainer');
  if (!box) return;
  if (!metas.length) {
    box.innerHTML = '<p class="item-sub">Cadastre seus tetos mensais em Menu → Custos Fixos & Metas.</p>';
    return;
  }
  const colorMap = { VERDE: 'var(--ok)', AMARELO: 'var(--warn)', VERMELHO: 'var(--danger)', LIVRE_NO_PLANO: 'var(--free)' };
  const badgeMap = { VERDE: ['b-ok', 'No ritmo'], AMARELO: ['b-warn', 'Atenção'], VERMELHO: ['b-danger', 'Limite'], LIVRE_NO_PLANO: ['b-free', 'Livre s/ culpa'] };

  box.innerHTML = metas.map((m) => {
    const pct = Math.min(100, Number(m.pct_consumido || 0));
    const [bClass, bText] = badgeMap[m.status_alerta] || ['b-ok', m.status_alerta];
    const comp = privacyMode
      ? 'Modo privacidade'
      : m.dif_pct_vs_anterior !== null
        ? `${Number(m.dif_pct_vs_anterior) > 0 ? '+' : ''}${m.dif_pct_vs_anterior}% (${brl.format(m.dif_absoluta_vs_anterior)}) vs. mês ant.`
        : 'Sem base no mês anterior';
    return `
      <div class="meta-row">
        <div class="meta-top">
          <span><strong>${esc(m.categoria)}</strong> <span class="badge ${bClass}">${bText}</span></span>
          <span>${fmtMoney(m.gasto_atual)} / ${fmtMoney(m.teto_mensal)}</span>
        </div>
        <div class="bar-bg"><div class="bar-fill" style="width:${pct}%;background:${colorMap[m.status_alerta] || 'var(--ok)'}"></div></div>
        <div class="meta-sub"><span>Resta: ${fmtMoney(m.saldo_restante)}</span><span>${comp}</span></div>
      </div>`;
  }).join('');
}

function renderFluxoChart(fluxo) {
  const ctx = document.getElementById('fluxoChart');
  if (!ctx) return;
  const mesAtual = todayISO().slice(0, 7) + '-01';
  const porMes = {};
  fluxo.filter((f) => f.mes_fatura >= mesAtual).forEach((f) => {
    if (!porMes[f.mes_fatura]) porMes[f.mes_fatura] = { credito: 0, contaVa: 0 };
    if (f.tipo_carteira === 'CREDITO') porMes[f.mes_fatura].credito += Number(f.total_despesas || 0);
    else porMes[f.mes_fatura].contaVa += Number(f.total_despesas || 0);
  });
  const meses = Object.keys(porMes).sort().slice(0, 6);
  const styles = getComputedStyle(document.documentElement);
  const mutedColor = styles.getPropertyValue('--muted').trim() || '#94a3b8';
  const gridColor = styles.getPropertyValue('--border').trim() || '#334155';

  if (fluxoChartInstance) fluxoChartInstance.destroy();
  fluxoChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: meses.map(monthLabel),
      datasets: [
        { label: 'Faturas (Crédito)', data: meses.map((m) => porMes[m].credito), backgroundColor: '#f59e0b', borderRadius: 6 },
        { label: 'Conta / VA', data: meses.map((m) => porMes[m].contaVa), backgroundColor: '#3b82f6', borderRadius: 6 }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: mutedColor, font: { size: 10 } } },
        tooltip: { enabled: !privacyMode }
      },
      scales: {
        x: { stacked: true, ticks: { color: mutedColor, font: { size: 10 } }, grid: { display: false } },
        y: { stacked: true, ticks: { display: !privacyMode, color: mutedColor, font: { size: 10 } }, grid: { color: gridColor } }
      }
    }
  });
}

// === LANÇAMENTOS RECENTES & EXTRATO ===
function buildLancRowHtml(i) {
  const parc = i.total_parcelas > 1 ? ` (${i.parcela_atual}/${i.total_parcelas})` : '';
  const entrada = ['RECEITA', 'RENDIMENTO'].includes(i.tipo);
  const sinal = entrada ? '+ ' : '- ';
  const cor = entrada ? 'var(--ok)' : 'var(--text)';
  return `
    <div class="list-item">
      <div>
        <div class="item-title">${esc(i.categoria)}${parc} ${i.descricao ? '· ' + esc(i.descricao) : ''}</div>
        <div class="item-sub">${brDate(i.data_compra)} · ${esc(i.carteiras?.nome || '')} · ${esc(i.tipo)}</div>
      </div>
      <div class="actions-col">
        <div style="font-weight:700;color:${cor}">${fmtSignedMoney(i.valor, sinal)}</div>
        <div class="actions-row">
          <button class="btn-info" onclick="openEditLanc('${i.id}')">Editar</button>
          <button class="btn-danger" onclick="deleteLanc('${i.id}', '${i.grupo_parcelamento || ''}', ${i.total_parcelas})">Excluir</button>
        </div>
      </div>
    </div>`;
}

function renderRecent(items) {
  const box = document.getElementById('recentContainer');
  if (box) box.innerHTML = items.length ? items.map(buildLancRowHtml).join('') : '<p class="item-sub">Nenhum lançamento ainda.</p>';
}

function renderExtrato() {
  const box = document.getElementById('extratoList');
  if (!box) return;
  const fCart = document.getElementById('extFilterCart')?.value || '';
  const fTipo = document.getElementById('extFilterTipo')?.value || '';
  const filtered = lancamentosCache.filter((l) => (!fCart || l.carteira_id === fCart) && (!fTipo || l.tipo === fTipo));
  box.innerHTML = filtered.length ? filtered.map(buildLancRowHtml).join('') : '<p class="item-sub">Nenhum lançamento com esses filtros.</p>';
}

window.openEditLanc = (id) => {
  const l = lancamentosCache.find((x) => x.id === id);
  if (!l) return;
  document.getElementById('elId').value = l.id;
  document.getElementById('elData').value = (l.data_compra || '').slice(0, 10);
  document.getElementById('elMes').value = (l.mes_fatura || l.data_compra || todayISO()).slice(0, 7);
  document.getElementById('elCart').value = l.carteira_id || '';
  document.getElementById('elValor').value = Number(l.valor || 0).toFixed(2);
  document.getElementById('elCat').value = l.categoria || '';
  document.getElementById('elDesc').value = l.descricao || '';
  document.getElementById('elPlan').checked = l.planejado !== false;
  document.getElementById('elMsg').textContent = '';
  document.getElementById('editLancModal').classList.remove('hidden');
};

window.deleteLanc = async (id, grupo, totalParc) => {
  const msg = totalParc > 1 ? 'Excluir TODAS as parcelas desta compra?' : 'Excluir este lançamento?';
  if (!confirm(msg)) return;
  if (totalParc > 1 && grupo) await db.from('lancamentos').delete().eq('grupo_parcelamento', grupo);
  else await db.from('lancamentos').delete().eq('id', id);
  initSession();
};

// === DASHBOARD DE INVESTIMENTOS & MOTOR DE PROJEÇÃO ===
function calcMediaUltimos3Aportes() {
  const ult3 = aportesCache.slice(0, 3);
  if (!ult3.length) return 0;
  return ult3.reduce((acc, a) => acc + Number(a.valor || 0), 0) / ult3.length;
}

function effectiveAnnualRate(wallet, cdiAa, ipcaAa, usePostPromo) {
  const idx = wallet.indexador || 'CDI';
  const baseTaxa = usePostPromo
    ? Number(wallet.taxa_pos_promocao || (idx === 'CDI' || idx === 'SELIC' ? 100 : wallet.taxa_contratada || 100))
    : Number(wallet.taxa_contratada || 100);
  if (idx === 'CDI' || idx === 'SELIC') return (cdiAa / 100) * (baseTaxa / 100);
  if (idx === 'IPCA') return (1 + ipcaAa / 100) * (1 + baseTaxa / 100) - 1;
  return baseTaxa / 100;
}

function renderInvestDashboard() {
  const ctx = document.getElementById('investChart');
  if (!ctx) return;
  const invWallets = carteirasCache.filter((c) => ['RESERVA', 'INVESTIMENTO'].includes(c.tipo));
  const cdiAa = parseFloat(document.getElementById('simCdi').value || '13.65');
  const irRate = parseFloat(document.getElementById('simIr').value || '0.20');
  const meses = parseInt(document.getElementById('simMeses').value || '12', 10);
  const aporteMensal = Math.max(0, parseFloat(document.getElementById('simAporte').value || '0'));
  const ipcaAa = 4.63;

  const totalAtual = invWallets.reduce((s, w) => s + Number(w.saldo_disponivel || 0), 0);
  const media3 = calcMediaUltimos3Aportes();
  const hoje = new Date();

  let rendMesAtual = 0;
  invWallets.forEach((w) => {
    const saldo = Number(w.saldo_disponivel || 0);
    const dtFim = parseLocalISO(w.data_vencimento_ativo);
    const promoExpirada = dtFim && hoje > dtFim;
    const rPromo = effectiveAnnualRate(w, cdiAa, ipcaAa, promoExpirada);
    const rPos = effectiveAnnualRate(w, cdiAa, ipcaAa, true);
    const teto = w.teto_promocional ? Number(w.teto_promocional) : null;
    const p1 = (teto && !promoExpirada) ? Math.min(saldo, teto) : saldo;
    const p2 = (teto && !promoExpirada) ? Math.max(0, saldo - teto) : 0;
    rendMesAtual += (p1 * (Math.pow(1 + rPromo, 1 / 12) - 1) + p2 * (Math.pow(1 + rPos, 1 / 12) - 1)) * (1 - irRate);
  });

  const simState = invWallets.map((w) => ({
    ...w,
    saldo: Number(w.saldo_disponivel || 0),
    dtFim: parseLocalISO(w.data_vencimento_ativo),
    teto: w.teto_promocional ? Number(w.teto_promocional) : null
  }));

  const labels = ['Hoje'];
  const seriePatrimonio = [Number(totalAtual.toFixed(2))];
  const serieAportado = [Number(totalAtual.toFixed(2))];
  const eventos = [];
  let totalAportadoAcum = totalAtual;

  for (let m = 1; m <= meses; m++) {
    const simDate = new Date(hoje.getFullYear(), hoje.getMonth() + m, 15);
    const ym = `${simDate.getFullYear()}-${String(simDate.getMonth() + 1).padStart(2, '0')}`;
    labels.push(monthLabel(ym));

    simState.forEach((w) => {
      const expirada = w.dtFim && simDate > w.dtFim;
      if (expirada && !w._avisouVirada) {
        w._avisouVirada = true;
        eventos.push(`${w.nome} cai p/ ${w.taxa_pos_promocao || 100}% em ${monthLabel(ym)}`);
      }
      const rPromo = effectiveAnnualRate(w, cdiAa, ipcaAa, expirada);
      const rPos = effectiveAnnualRate(w, cdiAa, ipcaAa, true);
      const p1 = (w.teto && !expirada) ? Math.min(w.saldo, w.teto) : w.saldo;
      const p2 = (w.teto && !expirada) ? Math.max(0, w.saldo - w.teto) : 0;
      w.saldo += (p1 * (Math.pow(1 + rPromo, 1 / 12) - 1) + p2 * (Math.pow(1 + rPos, 1 / 12) - 1)) * (1 - irRate);
    });

    if (aporteMensal > 0) {
      totalAportadoAcum += aporteMensal;
      if (simState.length) {
        let melhor = simState[0];
        let melhorTaxa = -1;
        simState.forEach((w) => {
          const expirada = w.dtFim && simDate > w.dtFim;
          const cabeNoTeto = !w.teto || w.saldo < w.teto;
          const rEfetiva = effectiveAnnualRate(w, cdiAa, ipcaAa, expirada || !cabeNoTeto);
          if (rEfetiva > melhorTaxa) { melhorTaxa = rEfetiva; melhor = w; }
        });
        melhor.saldo += aporteMensal;
      } else {
        const rm = Math.pow(1 + cdiAa / 100, 1 / 12) - 1;
        const prev = seriePatrimonio[seriePatrimonio.length - 1];
        seriePatrimonio.push(Number((prev * (1 + rm * (1 - irRate)) + aporteMensal).toFixed(2)));
        serieAportado.push(Number(totalAportadoAcum.toFixed(2)));
        continue;
      }
    }

    seriePatrimonio.push(Number(simState.reduce((s, w) => s + w.saldo, 0).toFixed(2)));
    serieAportado.push(Number(totalAportadoAcum.toFixed(2)));
  }

  const finalSaldo = seriePatrimonio[seriePatrimonio.length - 1] || 0;
  const finalJuros = Math.max(0, finalSaldo - totalAportadoAcum);

  document.getElementById('invKpiTotal').textContent = fmtMoney(totalAtual);
  document.getElementById('invKpiQtd').textContent = `${invWallets.length} ${invWallets.length === 1 ? 'carteira' : 'carteiras'}`;
  document.getElementById('invKpiRendMes').textContent = fmtMoney(rendMesAtual);
  document.getElementById('invKpiTaxaMedia').textContent = `CDI ${cdiAa.toFixed(2)}% · IR ${(irRate * 100).toFixed(1)}%`;
  document.getElementById('invKpiAporte3').textContent = fmtMoney(media3);
  document.getElementById('invKpiAporteBase').textContent = aportesCache.length ? `base: ${Math.min(3, aportesCache.length)} aporte(s)` : 'sem aportes lançados';
  document.getElementById('invKpiProjLabel').textContent = `Saldo em ${meses} meses`;
  document.getElementById('invKpiProjTotal').textContent = fmtMoney(finalSaldo);
  document.getElementById('invKpiProjJuros').textContent = privacyMode ? 'juros ocultos' : `+${brl.format(finalJuros)} juros líq.`;

  document.getElementById('simObs').textContent = eventos.length
    ? `Viradas consideradas: ${eventos.join(' · ')}. Novos aportes simulados vão para a maior taxa disponível abaixo do teto.`
    : 'Novos aportes simulados vão para a maior taxa vigente. Edite datas limite em Carteiras para simular viradas.';

  const styles = getComputedStyle(document.documentElement);
  const mutedColor = styles.getPropertyValue('--muted').trim() || '#94a3b8';
  const gridColor = styles.getPropertyValue('--border').trim() || '#334155';
  if (investChartInstance) investChartInstance.destroy();
  investChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Patrimônio Projetado (Líq.)', data: seriePatrimonio, borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.14)', fill: true, tension: 0.25, pointRadius: 2 },
        { label: 'Capital Aportado (s/ juros)', data: serieAportado, borderColor: '#94a3b8', borderDash: [5, 4], fill: false, tension: 0.1, pointRadius: 0 }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: mutedColor, font: { size: 10 } } }, tooltip: { enabled: !privacyMode } },
      scales: {
        x: { ticks: { color: mutedColor, font: { size: 10 }, maxRotation: 0, autoSkip: true }, grid: { display: false } },
        y: { ticks: { display: !privacyMode, color: mutedColor, font: { size: 10 } }, grid: { color: gridColor } }
      }
    }
  });

  const marcos = [3, 6, 12, 24].filter((x) => x <= meses);
  document.getElementById('invProjTableWrap').innerHTML = `
    <table class="proj-table">
      <thead><tr><th>Marco</th><th class="num">Aportado</th><th class="num">Juros Líq.</th><th class="num">Saldo Final</th></tr></thead>
      <tbody>
        ${marcos.map((k) => {
          const s = seriePatrimonio[k] || 0;
          const a = serieAportado[k] || 0;
          return `<tr><td>${k} meses (${labels[k]})</td><td class="num">${fmtMoney(a)}</td><td class="num" style="color:var(--ok)">${fmtSignedMoney(Math.max(0, s - a), '+')}</td><td class="num"><strong>${fmtMoney(s)}</strong></td></tr>`;
        }).join('')}
      </tbody>
    </table>`;

  const wBox = document.getElementById('invWalletsList');
  wBox.innerHTML = !invWallets.length
    ? '<p class="item-sub">Nenhuma carteira de Reserva ou Investimento ativa.</p>'
    : invWallets.map((w) => {
        const cor = safeColor(w.cor_card, '#10b981');
        const diasFim = w.dias_para_fim_taxa;
        const badgeFim = diasFim == null ? ''
          : diasFim < 0 ? '<span class="badge b-danger">Promo encerrada</span>'
          : diasFim <= 35 ? `<span class="badge b-warn">Fim taxa em ${diasFim}d (${brDate(w.data_vencimento_ativo)})</span>`
          : `<span class="badge b-free">Até ${brDate(w.data_vencimento_ativo)}</span>`;
        const posTxt = w.taxa_pos_promocao ? ` → após: ${w.taxa_pos_promocao}%` : '';
        return `
          <div class="list-item" style="border-left:4px solid ${cor};padding-left:9px">
            <div>
              <div class="item-title">${esc(w.nome)} <span class="badge b-free">${esc(w.instituicao)}</span> ${badgeFim}</div>
              <div class="item-sub">${w.taxa_contratada ? w.taxa_contratada + '% ' + esc(w.indexador || 'CDI') : 'Taxa padrão'}${posTxt}${w.teto_promocional ? ' · Teto: ' + fmtMoney(w.teto_promocional) + (privacyMode ? '' : ` (${w.pct_teto_promocional || 0}%)`) : ''}</div>
            </div>
            <div class="actions-col">
              <strong>${fmtMoney(w.saldo_disponivel)}</strong>
              <button class="btn-info" onclick="openEditWallet('${w.id}')">Editar</button>
            </div>
          </div>`;
      }).join('');

  const apBox = document.getElementById('invAportesList');
  apBox.innerHTML = !aportesCache.length
    ? '<p class="item-sub">Nenhum aporte registrado ainda (use Lançar → Aporte Reserva/Investimento).</p>'
    : aportesCache.slice(0, 5).map((a, idx) => `
        <div class="list-item">
          <div>
            <div class="item-title">${esc(a.dest?.nome || a.carteiras?.nome || 'Aporte')} ${idx < 3 ? '<span class="badge b-ok">Na média</span>' : ''}</div>
            <div class="item-sub">${brDate(a.data_compra)} · ${esc(a.tipo)} ${a.descricao ? '· ' + esc(a.descricao) : ''}</div>
          </div>
          <strong>${fmtMoney(a.valor)}</strong>
        </div>`).join('');
}

// === CARTEIRAS (ACORDEÃO, COR DO BANCO, EDITAR, ARQUIVADAS) ===
function renderCarteiras(list) {
  const box = document.getElementById('carteirasList');
  if (!box) return;
  if (!list.length) { box.innerHTML = '<p class="item-sub">Nenhuma carteira cadastrada.</p>'; return; }
  box.innerHTML = list.map((c) => {
    const cor = safeColor(c.cor_card, '#334155');
    const isOpen = expandedWallets.has(c.id);
    const titularBadge = c.titular_nome ? `<span class="badge b-ok">${esc(c.titular_nome)}</span>` : '';
    const taxaBadge = c.indexador && c.taxa_contratada ? `<span class="badge b-warn">${c.taxa_contratada}% ${esc(c.indexador)}</span>` : '';
    const valorResumo = c.tipo === 'CREDITO' ? `Disp. ${fmtMoney(c.limite_disponivel)}` : fmtMoney(c.saldo_disponivel);

    let detalhes = '';
    if (c.tipo === 'CREDITO') {
      detalhes = `Limite Total: <strong>${fmtMoney(c.limite_credito)}</strong> · Utilizado: ${fmtMoney(c.limite_utilizado)}<br>Fechamento dia ${c.dia_fechamento || '-'} · Vencimento dia ${c.dia_vencimento || '-'}`;
    } else {
      const tetoTxt = c.teto_promocional ? `<br>Teto promocional: ${fmtMoney(c.teto_promocional)} (${privacyMode ? '••%' : (c.pct_teto_promocional || 0) + '%'})` : '';
      const vencTxt = c.data_vencimento_ativo ? `<br>Taxa válida até: <strong>${brDate(c.data_vencimento_ativo)}</strong>${c.taxa_pos_promocao ? ` (após: ${c.taxa_pos_promocao}%)` : ''}` : '';
      detalhes = `Tipo: ${esc(c.tipo)} · Liquidez: ${esc(c.liquidez)} · Saldo inicial: ${fmtMoney(c.saldo_inicial)}${tetoTxt}${vencTxt}`;
    }

    const conciliarBtn = c.tipo !== 'CREDITO' ? `<button class="btn-ok" onclick="conciliarSaldo('${c.id}')">Conciliar</button>` : '';
    return `
      <div class="wallet-card ${isOpen ? 'expanded' : ''}" style="border-left-color:${cor}">
        <div class="wallet-head" style="background:${tintBg(cor, 0.17)}" onclick="toggleWalletCard('${c.id}')">
          <div class="wallet-head-left">
            <div class="item-title">${esc(c.nome)} <span class="badge b-free">${esc(c.instituicao)}</span> ${titularBadge} ${taxaBadge}</div>
            <div class="item-sub">${esc(c.tipo)}</div>
          </div>
          <div class="wallet-head-right">
            <strong style="font-size:0.86rem">${valorResumo}</strong>
            <span class="wallet-chevron">▼</span>
          </div>
        </div>
        <div class="wallet-body">
          <div class="wallet-details">${detalhes}</div>
          <div class="actions-row" style="justify-content:flex-start">
            <button class="btn-info" onclick="openEditWallet('${c.id}')">Editar</button>
            ${conciliarBtn}
            <button class="btn-danger" onclick="arquivarCarteira('${c.id}')">Arquivar</button>
          </div>
        </div>
      </div>`;
  }).join('');

  const allOpen = list.length > 0 && list.every((c) => expandedWallets.has(c.id));
  const btn = document.getElementById('btnToggleAllWallets');
  if (btn) btn.textContent = allOpen ? 'Recolher tudo' : 'Expandir tudo';
}

window.toggleWalletCard = (id) => {
  if (expandedWallets.has(id)) expandedWallets.delete(id);
  else expandedWallets.add(id);
  renderCarteiras(carteirasCache);
};

function renderArquivadas(list) {
  const btn = document.getElementById('btnToggleArchived');
  if (btn) btn.textContent = `Arquivadas (${list.length})`;
  const box = document.getElementById('archivedList');
  if (!box) return;
  box.innerHTML = !list.length
    ? '<p class="item-sub">Nenhuma carteira arquivada.</p>'
    : list.map((c) => `
        <div class="list-item">
          <div>
            <div class="item-title">${esc(c.nome)} <span class="badge b-free">${esc(c.instituicao)}</span></div>
            <div class="item-sub">${esc(c.tipo)} · Saldo inicial: ${fmtMoney(c.saldo_inicial)}</div>
          </div>
          <div class="actions-row">
            <button class="btn-info" onclick="openEditWallet('${c.id}', true)">Editar</button>
            <button class="btn-ok" onclick="restaurarCarteira('${c.id}')">Restaurar</button>
          </div>
        </div>`).join('');
}

window.restaurarCarteira = async (id) => {
  await db.from('carteiras').update({ ativa: true }).eq('id', id);
  initSession();
};

window.openEditWallet = (id, isArchived = false) => {
  const c = (isArchived ? arquivadasCache : carteirasCache).find((x) => x.id === id);
  if (!c) return;
  document.getElementById('ewId').value = c.id;
  document.getElementById('ewInst').value = c.instituicao || '';
  document.getElementById('ewNome').value = c.nome || '';
  document.getElementById('ewTitular').value = c.titular_id || '';
  document.getElementById('ewLiq').value = c.liquidez || 'IMEDIATA';
  document.getElementById('ewCor').value = safeColor(c.cor_card, '#334155');
  document.getElementById('ewOrdem').value = c.ordem_exibicao ?? 10;
  document.getElementById('ewSaldo').value = Number(c.saldo_inicial || 0);

  const isCred = c.tipo === 'CREDITO';
  const isInv = ['RESERVA', 'INVESTIMENTO'].includes(c.tipo);
  document.getElementById('ewCredWrap').classList.toggle('hidden', !isCred);
  document.getElementById('ewInvWrap').classList.toggle('hidden', !isInv);

  document.getElementById('ewLimite').value = c.limite_credito ?? '';
  document.getElementById('ewFech').value = c.dia_fechamento ?? '';
  document.getElementById('ewVenc').value = c.dia_vencimento ?? '';
  document.getElementById('ewIndex').value = c.indexador || '';
  document.getElementById('ewTaxa').value = c.taxa_contratada ?? '';
  document.getElementById('ewTeto').value = c.teto_promocional ?? '';
  document.getElementById('ewVencTaxa').value = (c.data_vencimento_ativo || '').slice(0, 10);
  document.getElementById('ewTaxaPos').value = c.taxa_pos_promocao ?? '';
  document.getElementById('ewLiqDias').value = c.liquidez_dias ?? 0;

  document.getElementById('ewMsg').textContent = '';
  document.getElementById('editWalletModal').classList.remove('hidden');
};

window.conciliarSaldo = async (id) => {
  if (!currentProfile) return alert('Vincule seu usuário em public.usuarios primeiro.');
  const c = carteirasCache.find((x) => x.id === id);
  if (!c) return;
  const raw = prompt(
    `Saldo líquido atual no app (${c.instituicao} — ${c.nome})?\nSaldo no J.A.R.V.I.S.: ${brl.format(c.saldo_disponivel)}`,
    Number(c.saldo_disponivel || 0).toFixed(2).replace('.', ',')
  );
  if (raw === null) return;
  const real = parseMoney(raw);
  if (isNaN(real) || real < 0) return alert('Valor inválido.');

  const { data: diff, error } = await db.rpc('conciliar_saldo_carteira', {
    p_usuario_id: currentProfile.id,
    p_carteira_id: id,
    p_saldo_real: real,
    p_data: todayISO()
  });
  if (error) alert(`Erro na conciliação: ${error.message}`);
  else {
    const d = Number(diff || 0);
    alert(d === 0 ? 'Saldo já estava 100% batido!'
      : d > 0 ? `Rendimento líquido registrado: +${brl.format(d)}`
      : `Ajuste registrado: ${brl.format(d)}`);
    initSession();
  }
};

window.arquivarCarteira = async (id) => {
  if (!confirm('Arquivar esta carteira? Você poderá vê-la e restaurá-la em "Arquivadas".')) return;
  await db.from('carteiras').update({ ativa: false }).eq('id', id);
  initSession();
};

// === FORMULÁRIOS FINANCEIROS & LEITOR IA ===
function toggleLancFields() {
  const tipo = document.getElementById('lTipo').value;
  const sel = document.getElementById('lCarteira');
  const tipoCart = sel.options[sel.selectedIndex]?.dataset?.tipo;
  const usaDestino = ['PAGAMENTO_FATURA', 'APORTE_RESERVA', 'APORTE_INVESTIMENTO', 'TRANSFERENCIA', 'RESGATE'].includes(tipo);
  document.getElementById('destinoWrap').classList.toggle('hidden', !usaDestino);
  document.getElementById('parcelasWrap').classList.toggle('hidden', !(tipo === 'DESPESA' && tipoCart === 'CREDITO'));
}

function fileToPayload(file) {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      if (file.size > 4 * 1024 * 1024) return reject(new Error('PDF acima de 4 MB.'));
      const reader = new FileReader();
      reader.onload = () => resolve({ base64: String(reader.result).split(',')[1], mime: 'application/pdf' });
      reader.onerror = () => reject(new Error('Falha ao ler PDF.'));
      reader.readAsDataURL(file);
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 1400;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve({ base64: canvas.toDataURL('image/jpeg', 0.82).split(',')[1], mime: 'image/jpeg' });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imagem inválida.')); };
    img.src = url;
  });
}
async function processarComprovanteIA(file) {
  if (!file) return showMsg('compMsg', 'Selecione uma imagem ou PDF primeiro.', false);
  const btn = document.getElementById('btnLerComp');
  if (btn) { btn.disabled = true; btn.textContent = 'Lendo comprovante...'; }
  showMsg('compMsg', `Enviando "${file.name}" para o cérebro do J.A.R.V.I.S....`, true);
  try {
    const { base64, mime } = await fileToPayload(file);
    const res = await callJarvisBrain({ acao: 'ler_comprovante', arquivo_base64: base64, mime_type: mime });
    const ex = res.extraido || {};
    if (ex.carteira_id) document.getElementById('lCarteira').value = ex.carteira_id;
    if (ex.tipo) document.getElementById('lTipo').value = ex.tipo;
    if (ex.valor) document.getElementById('lValor').value = Number(ex.valor).toFixed(2);
    if (ex.data_compra) document.getElementById('lData').value = ex.data_compra;
    if (ex.categoria) document.getElementById('lCategoria').value = ex.categoria;
    if (ex.descricao) document.getElementById('lDesc').value = ex.descricao;
    if (ex.total_parcelas) document.getElementById('lParcelas').value = ex.total_parcelas;
    toggleLancFields();

    if (ex.modo_leitura === 'SALDO_ATUAL' && typeof ex.diferenca_calculada === 'number') {
      const d = ex.diferenca_calculada;
      const infoSaldo = `Print de saldo (${ex.banco_detectado || ex.carteira_nome || 'carteira'}): Banco ${brl.format(ex.saldo_visivel)} vs. Sistema ${brl.format(ex.saldo_sistema)} (dif.: ${d >= 0 ? '+' : ''}${brl.format(d)}).`;
      showMsg('compMsg', d === 0 ? `${infoSaldo} Saldo já está 100% batido!` : `${infoSaldo} Só confirme se não houver despesas sem lançar neste período.`, true);
    } else {
      showMsg('compMsg', `Comprovante lido${ex.banco_detectado ? ' (' + ex.banco_detectado + ')' : ''}! Revise abaixo e clique em Registrar.${ex.observacao ? ' Nota: ' + ex.observacao : ''}`, true);
    }
  } catch (err) {
    showMsg('compMsg', `Erro na leitura: ${err.message}`, false);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Ler Comprovante com IA'; }
  }
}

async function checkSharedInbox() {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open('jarvis-share-inbox');
    const key = new URL('./__shared_file__', window.location.href).href;
    const res = await cache.match(key);
    if (!res) return;

    const blob = await res.blob();
    const mime = res.headers.get('Content-Type') || blob.type || 'image/jpeg';
    const rawName = res.headers.get('X-File-Name') || 'comprovante.jpg';
    const fileName = decodeURIComponent(rawName);
    await cache.delete(key);

    if (window.location.search.includes('shared=1')) {
      history.replaceState({}, '', './index.html');
    }

    const file = new File([blob], fileName, { type: mime });
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('compFile');
      if (input) input.files = dt.files;
    } catch {}

    switchTab('lancar');
    await processarComprovanteIA(file);
  } catch (err) {
    console.error('Erro ao ler arquivo compartilhado:', err);
  }
                           }
  
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('extFilterCart')?.addEventListener('change', renderExtrato);
  document.getElementById('extFilterTipo')?.addEventListener('change', renderExtrato);

  ['simCdi', 'simIr', 'simMeses', 'simAporte'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', renderInvestDashboard);
  });
  document.getElementById('btnResetAporte3')?.addEventListener('click', () => {
    document.getElementById('simAporte').value = calcMediaUltimos3Aportes().toFixed(2);
    renderInvestDashboard();
  });

  document.getElementById('btnToggleAllWallets')?.addEventListener('click', () => {
    const allOpen = carteirasCache.length > 0 && carteirasCache.every((c) => expandedWallets.has(c.id));
    if (allOpen) expandedWallets.clear();
    else carteirasCache.forEach((c) => expandedWallets.add(c.id));
    renderCarteiras(carteirasCache);
  });

  document.getElementById('btnToggleArchived')?.addEventListener('click', () => {
    document.getElementById('archivedCard')?.classList.toggle('hidden');
  });

  document.getElementById('lTipo')?.addEventListener('change', toggleLancFields);
  document.getElementById('lCarteira')?.addEventListener('change', toggleLancFields);

  document.getElementById('cTipo')?.addEventListener('change', (e) => {
    const t = e.target.value;
    document.getElementById('creditoFields').classList.toggle('hidden', t !== 'CREDITO');
    document.getElementById('investFields').classList.toggle('hidden', !['RESERVA', 'INVESTIMENTO'].includes(t));
  });

  document.getElementById('editLancForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('elId').value;
    const mesYm = document.getElementById('elMes').value;
    const { error } = await db.from('lancamentos').update({
      data_compra: document.getElementById('elData').value,
      mes_fatura: mesYm ? `${mesYm}-01` : undefined,
      carteira_id: document.getElementById('elCart').value,
      valor: parseFloat(document.getElementById('elValor').value),
      categoria: document.getElementById('elCat').value.trim(),
      descricao: document.getElementById('elDesc').value.trim() || null,
      planejado: document.getElementById('elPlan').checked
    }).eq('id', id);
    if (error) showMsg('elMsg', `Erro: ${error.message}`, false);
    else { closeModal('editLancModal'); initSession(); }
  });

  document.getElementById('editWalletForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('ewId').value;
    const isCred = !document.getElementById('ewCredWrap').classList.contains('hidden');
    const isInv = !document.getElementById('ewInvWrap').classList.contains('hidden');

    const payload = {
      instituicao: document.getElementById('ewInst').value.trim(),
      nome: document.getElementById('ewNome').value.trim(),
      titular_id: document.getElementById('ewTitular').value || null,
      liquidez: document.getElementById('ewLiq').value,
      cor_card: document.getElementById('ewCor').value,
      ordem_exibicao: parseInt(document.getElementById('ewOrdem').value || '10', 10),
      saldo_inicial: parseFloat(document.getElementById('ewSaldo').value || '0')
    };
    if (isCred) {
      payload.limite_credito = document.getElementById('ewLimite').value ? parseFloat(document.getElementById('ewLimite').value) : null;
      payload.dia_fechamento = document.getElementById('ewFech').value ? parseInt(document.getElementById('ewFech').value, 10) : null;
      payload.dia_vencimento = document.getElementById('ewVenc').value ? parseInt(document.getElementById('ewVenc').value, 10) : null;
    }
    if (isInv) {
      payload.indexador = document.getElementById('ewIndex').value || null;
      payload.taxa_contratada = document.getElementById('ewTaxa').value ? parseFloat(document.getElementById('ewTaxa').value) : null;
      payload.teto_promocional = document.getElementById('ewTeto').value ? parseFloat(document.getElementById('ewTeto').value) : null;
      payload.data_vencimento_ativo = document.getElementById('ewVencTaxa').value || null;
      payload.taxa_pos_promocao = document.getElementById('ewTaxaPos').value ? parseFloat(document.getElementById('ewTaxaPos').value) : null;
      payload.liquidez_dias = parseInt(document.getElementById('ewLiqDias').value || '0', 10);
    }

    const { error } = await db.from('carteiras').update(payload).eq('id', id);
    if (error) showMsg('ewMsg', `Erro: ${error.message}`, false);
    else { closeModal('editWalletModal'); initSession(); }
  });

  document.getElementById('btnLerComp')?.addEventListener('click', () => {
  processarComprovanteIA(document.getElementById('compFile').files?.[0]);
});


  document.getElementById('lancamentoForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentProfile) return showMsg('lMsg', 'Vincule seu usuário em public.usuarios primeiro.', false);
    const tipo = document.getElementById('lTipo').value;
    const usaDestino = ['PAGAMENTO_FATURA', 'APORTE_RESERVA', 'APORTE_INVESTIMENTO', 'TRANSFERENCIA', 'RESGATE'].includes(tipo);
    const parcelas = document.getElementById('parcelasWrap').classList.contains('hidden') ? 1 : parseInt(document.getElementById('lParcelas').value || '1', 10);

    const { error } = await db.rpc('registrar_lancamento', {
      p_usuario_id: currentProfile.id,
      p_carteira_id: document.getElementById('lCarteira').value,
      p_tipo: tipo,
      p_categoria: document.getElementById('lCategoria').value.trim(),
      p_descricao: document.getElementById('lDesc').value.trim() || null,
      p_valor_total: parseFloat(document.getElementById('lValor').value),
      p_data_compra: document.getElementById('lData').value,
      p_total_parcelas: parcelas,
      p_planejado: document.getElementById('lPlanejado').checked,
      p_carteira_destino_id: usaDestino ? document.getElementById('lDestino').value : null,
      p_hash_base: null
    });
    if (error) showMsg('lMsg', `Erro: ${error.message}`, false);
    else {
      showMsg('lMsg', 'Lançamento gravado com sucesso!');
      document.getElementById('lValor').value = '';
      document.getElementById('lDesc').value = '';
      document.getElementById('lParcelas').value = '1';
      document.getElementById('compFile').value = '';
      initSession();
    }
  });

  document.getElementById('carteiraForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tipo = document.getElementById('cTipo').value;
    const isInv = ['RESERVA', 'INVESTIMENTO'].includes(tipo);
    const payload = {
      instituicao: document.getElementById('cInst').value.trim(),
      nome: document.getElementById('cNome').value.trim(),
      tipo,
      titular_id: document.getElementById('cTitular').value || null,
      cor_card: document.getElementById('cCor').value || '#334155',
      liquidez: document.getElementById('cLiq').value,
      saldo_inicial: parseFloat(document.getElementById('cSaldo').value || '0'),
      ordem_exibicao: parseInt(document.getElementById('cOrdem').value || '10', 10),
      limite_credito: tipo === 'CREDITO' ? parseFloat(document.getElementById('cLimite').value || '0') : null,
      dia_fechamento: tipo === 'CREDITO' ? parseInt(document.getElementById('cFech').value || '1', 10) : null,
      dia_vencimento: tipo === 'CREDITO' ? parseInt(document.getElementById('cVenc').value || '10', 10) : null,
      indexador: isInv ? (document.getElementById('cIndex').value || null) : null,
      taxa_contratada: isInv && document.getElementById('cTaxa').value ? parseFloat(document.getElementById('cTaxa').value) : null,
      teto_promocional: isInv && document.getElementById('cTeto').value ? parseFloat(document.getElementById('cTeto').value) : null,
      data_vencimento_ativo: isInv && document.getElementById('cVencTaxa').value ? document.getElementById('cVencTaxa').value : null,
      taxa_pos_promocao: isInv && document.getElementById('cTaxaPos').value ? parseFloat(document.getElementById('cTaxaPos').value) : null,
      liquidez_dias: isInv ? parseInt(document.getElementById('cLiqDias').value || '0', 10) : 0
    };
    const { error } = await db.from('carteiras').insert(payload);
    if (error) showMsg('cMsg', `Erro: ${error.message}`, false);
    else {
      showMsg('cMsg', 'Carteira cadastrada!');
      e.target.reset();
      document.getElementById('creditoFields').classList.add('hidden');
      document.getElementById('investFields').classList.add('hidden');
      initSession();
    }
  });

  document.getElementById('fixoForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await db.from('compromissos_fixos').insert({
      titulo: document.getElementById('fTitulo').value.trim(),
      categoria: document.getElementById('fCat').value.trim(),
      valor_estimado: parseFloat(document.getElementById('fValor').value),
      valor_exato: document.getElementById('fExato').checked,
      dia_vencimento: parseInt(document.getElementById('fDia').value, 10),
      forma_pagamento: document.getElementById('fForma').value,
      carteira_padrao_id: document.getElementById('fCarteira').value || null,
      responsavel_id: document.getElementById('fResp').value || null,
      dias_antecedencia_alerta: parseInt(document.getElementById('fAntec').value || '3', 10)
    });
    if (error) showMsg('fMsg', `Erro: ${error.message}`, false);
    else { showMsg('fMsg', 'Custo fixo adicionado ao Radar!'); e.target.reset(); initSession(); }
  });

  document.getElementById('metaForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await db.from('metas').insert({
      tipo: 'TETO_MENSAL',
      categoria: document.getElementById('mCat').value.trim(),
      valor_alvo: parseFloat(document.getElementById('mAlvo').value),
      uso_livre_sem_culpa: document.getElementById('mLivre').checked
    });
    if (error) showMsg('mMsg', `Erro: ${error.message}`, false);
    else { showMsg('mMsg', 'Teto mensal salvo!'); e.target.reset(); initSession(); }
  });
});
