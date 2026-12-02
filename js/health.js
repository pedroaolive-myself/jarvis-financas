// === PAINEL CLÍNICO DO R.A.T.C.H.E.T. (MULTI-PERFIL, TELEMETRIA E DIÁRIO) ===
let perfisSaudeCache = [];
let diarioSaudeCache = [];
let activeHealthProfileId = localStorage.getItem('jarvis_health_profile') || '';

const HEALTH_CAT_META = {
  HIDRATACAO:    { ico: '💧', label: 'Hidratação',    unit: 'ml',    placeholder: 'Ex: Água, chá sem açúcar' },
  SONO:          { ico: '🌙', label: 'Sono',          unit: 'h',     placeholder: 'Ex: Sono noturno, cochilo' },
  ALIMENTACAO:   { ico: '🥗', label: 'Alimentação',   unit: 'kcal',  placeholder: 'Ex: Almoço equilibrado, excesso de açúcar' },
  TREINO:        { ico: '🏃', label: 'Exercício',     unit: 'min',   placeholder: 'Ex: Corrida 5km, musculação' },
  HABITO_MENTAL: { ico: '📖', label: 'Hábito/Leitura', unit: 'min',  placeholder: 'Ex: Leitura, meditação, pausa sem tela' },
  SINTOMA:       { ico: '🤒', label: 'Sintoma',       unit: '°C',    placeholder: 'Ex: Febre 38.2°C, dor de garganta, alergia' },
  MEDICACAO:     { ico: '💊', label: 'Medicação',     unit: 'mg',    placeholder: 'Ex: Dipirona 500mg, vitamina D' },
  EXAME:         { ico: '🧪', label: 'Exame',         unit: '',      placeholder: 'Ex: Hemograma, glicemia em jejum, TSH' },
  BIOIMPEDANCIA: { ico: '⚖️', label: 'Bioimpedância', unit: 'kg',    placeholder: 'Ex: Peso, % gordura, massa magra' },
  CONSULTA:      { ico: '🩺', label: 'Consulta',      unit: '',      placeholder: 'Ex: Clínico geral, nutricionista, dentista' }
};

let rotinasSaudeCache = [];

async function loadHealthData() {
  const [pRes, dRes, rRes] = await Promise.all([
    db.from('perfis_saude').select('*').eq('ativo', true).order('criado_em', { ascending: true }),
    db.from('diario_saude').select('*').order('data_registro', { ascending: false }).order('criado_em', { ascending: false }).limit(150),
    db.from('rotinas_proativas').select('*').order('criado_em', { ascending: true })
  ]);

  perfisSaudeCache = pRes.data || [];
  diarioSaudeCache = dRes.data || [];
  rotinasSaudeCache = rRes.data || [];

  if (!perfisSaudeCache.some((p) => p.id === activeHealthProfileId)) {
    activeHealthProfileId = perfisSaudeCache[0]?.id || '';
    if (activeHealthProfileId) localStorage.setItem('jarvis_health_profile', activeHealthProfileId);
  }
  renderHealthDashboard();
}

function getActiveHealthProfile() {
  return perfisSaudeCache.find((p) => p.id === activeHealthProfileId) || perfisSaudeCache[0] || null;
}

function renderHealthDashboard() {
  const bar = document.getElementById('healthProfileBar');
  if (!bar) return;

  const active = getActiveHealthProfile();
  bar.innerHTML = perfisSaudeCache.map((p) => `
    <button type="button" class="chip health-pill ${active && p.id === active.id ? 'active' : ''}"
      onclick="selectHealthProfile('${p.id}')">
      ${esc(p.nome)} <span style="opacity:0.7">(${esc(p.relacao)})</span>
    </button>`).join('') +
    `<button type="button" class="chip" onclick="openHealthProfileModal()">+ Pessoa</button>`;

  if (!active) {
    document.getElementById('hTimelineList').innerHTML = '<p class="item-sub">Cadastre um perfil clínico acima para começar.</p>';
    return;
  }

  const hoje = todayISO();
  const registrosPerfil = diarioSaudeCache.filter((r) => r.perfil_saude_id === active.id);
  const deHoje = registrosPerfil.filter((r) => r.data_registro === hoje);
  const metas = active.metas_saude || { agua_ml_dia: 2500, sono_horas_dia: 7.5, leitura_min_dia: 30 };

  const aguaHoje = deHoje.filter((r) => r.categoria === 'HIDRATACAO').reduce((s, r) => s + Number(r.valor_numerico || 0), 0);
  const metaAgua = Number(metas.agua_ml_dia || 2500);
  const pctAgua = Math.min(100, Math.round((aguaHoje / Math.max(1, metaAgua)) * 100));

  const ultSono = registrosPerfil.find((r) => r.categoria === 'SONO');
  const sonoVal = ultSono ? Number(ultSono.valor_numerico || 0) : 0;
  const metaSono = Number(metas.sono_horas_dia || 7.5);
  const pctSono = Math.min(100, Math.round((sonoVal / Math.max(1, metaSono)) * 100));

  const leituraHoje = deHoje.filter((r) => r.categoria === 'HABITO_MENTAL').reduce((s, r) => s + Number(r.valor_numerico || 0), 0);
  const metaLeitura = Number(metas.leitura_min_dia || 30);
  const pctLeitura = Math.min(100, Math.round((leituraHoje / Math.max(1, metaLeitura)) * 100));

  const retornos = registrosPerfil
    .filter((r) => r.proximo_retorno_em && r.proximo_retorno_em >= hoje)
    .sort((a, b) => a.proximo_retorno_em.localeCompare(b.proximo_retorno_em));

  document.getElementById('hKpiAgua').textContent = `${aguaHoje} ml`;
  document.getElementById('hKpiAguaSub').textContent = `meta: ${metaAgua} ml (${pctAgua}%)`;
  document.getElementById('hAguaBar').style.width = `${pctAgua}%`;

  document.getElementById('hKpiSono').textContent = ultSono ? `${sonoVal}h` : '—';
  document.getElementById('hKpiSonoSub').textContent = ultSono ? `${brDate(ultSono.data_registro)} · meta ${metaSono}h` : `meta: ${metaSono}h`;
  document.getElementById('hSonoBar').style.width = `${pctSono}%`;

  document.getElementById('hKpiLeitura').textContent = `${leituraHoje} min`;
  document.getElementById('hKpiLeituraSub').textContent = `meta: ${metaLeitura} min (${pctLeitura}%)`;
  document.getElementById('hLeituraBar').style.width = `${pctLeitura}%`;

  document.getElementById('hKpiRetorno').textContent = retornos.length ? brDate(retornos[0].proximo_retorno_em) : 'Em dia';
  document.getElementById('hKpiRetornoSub').textContent = retornos.length ? retornos[0].titulo.slice(0, 26) : 'sem retornos pendentes';

  const fichaBox = document.getElementById('hProfileSummary');
  const infos = [
    active.tipo_sanguineo ? `Tipo ${esc(active.tipo_sanguineo)}` : null,
    active.altura_cm ? `${active.altura_cm} cm` : null,
    active.alergias ? `<strong>Alergias:</strong> ${esc(active.alergias)}` : null,
    active.condicoes_cronicas ? `<strong>Condições:</strong> ${esc(active.condicoes_cronicas)}` : null,
    active.medicamentos_uso_continuo ? `<strong>Uso contínuo:</strong> ${esc(active.medicamentos_uso_continuo)}` : null,
    active.historico_familiar ? `<strong>Hist. familiar:</strong> ${esc(active.historico_familiar)}` : null
  ].filter(Boolean);

  fichaBox.innerHTML = infos.length
    ? infos.join(' · ')
    : '<span class="hint">Prontuário básico ainda vazio. Toque em "Editar Prontuário" para registrar alergias, tipo sanguíneo e histórico familiar.</span>';

  const alertas = registrosPerfil.filter((r) => ['ALTA', 'CRITICA'].includes(r.gravidade)).slice(0, 3);
  const radarBox = document.getElementById('hRadarList');
  const radarHtml = [
    ...retornos.slice(0, 4).map((r) => `
      <div class="list-item">
        <div>
          <div class="item-title">📅 ${esc(r.titulo)} <span class="badge b-free">${brDate(r.proximo_retorno_em)}</span></div>
          <div class="item-sub">${esc(HEALTH_CAT_META[r.categoria]?.label || r.categoria)}${r.detalhes ? ' · ' + esc(r.detalhes) : ''}</div>
        </div>
      </div>`),
    ...alertas.map((r) => `
      <div class="list-item">
        <div>
          <div class="item-title">⚠️ ${esc(r.titulo)} <span class="badge ${r.gravidade === 'CRITICA' ? 'b-danger' : 'b-warn'}">${esc(r.gravidade)}</span></div>
          <div class="item-sub">${brDate(r.data_registro)}${r.detalhes ? ' · ' + esc(r.detalhes) : ''}</div>
        </div>
      </div>`)
  ].join('');
  radarBox.innerHTML = radarHtml || '<p class="item-sub">Nenhum retorno agendado ou sinal de alerta ativo.</p>';
  renderHealthRoutines();
  renderHealthTimeline(registrosPerfil);
}

function renderHealthTimeline(registrosPerfil) {
  const box = document.getElementById('hTimelineList');
  if (!box) return;
  const active = getActiveHealthProfile();
  const base = registrosPerfil || diarioSaudeCache.filter((r) => active && r.perfil_saude_id === active.id);
  const fCat = document.getElementById('hFilterCat')?.value || '';
  const list = base.filter((r) => !fCat || r.categoria === fCat).slice(0, 40);

  if (!list.length) {
    box.innerHTML = '<p class="item-sub">Nenhum registro clínico neste filtro ainda.</p>';
    return;
  }

  const gravBadge = { BAIXA: 'b-ok', MEDIA: 'b-warn', ALTA: 'b-danger', CRITICA: 'b-danger' };
  box.innerHTML = list.map((r) => {
    const meta = HEALTH_CAT_META[r.categoria] || { ico: '🩺', label: r.categoria };
    const valTxt = r.valor_numerico !== null && r.valor_numerico !== undefined
      ? `<strong>${r.valor_numerico}${r.unidade ? ' ' + esc(r.unidade) : ''}</strong>`
      : '';
    return `
      <div class="list-item">
        <div>
          <div class="item-title">
            ${meta.ico} ${esc(r.titulo)}
            <span class="badge b-free">${esc(meta.label)}</span>
            ${r.gravidade !== 'BAIXA' ? `<span class="badge ${gravBadge[r.gravidade] || 'b-warn'}">${esc(r.gravidade)}</span>` : ''}
          </div>
          <div class="item-sub">
            ${brDate(r.data_registro)}${r.detalhes ? ' · ' + esc(r.detalhes) : ''}
            ${r.proximo_retorno_em ? ` · Retorno: <strong>${brDate(r.proximo_retorno_em)}</strong>` : ''}
          </div>
        </div>
        <div class="actions-col">
          ${valTxt}
          <button type="button" class="btn-danger" onclick="deleteHealthLog('${r.id}')">Excluir</button>
        </div>
      </div>`;
  }).join('');
}

window.selectHealthProfile = (id) => {
  activeHealthProfileId = id;
  localStorage.setItem('jarvis_health_profile', id);
  renderHealthDashboard();
};

window.quickLogHealth = async (categoria, titulo, valor, unidade) => {
  const active = getActiveHealthProfile();
  if (!active) return alert('Selecione ou cadastre um perfil primeiro.');

  let valFinal = valor;
  if (valFinal === null) {
    const raw = prompt(`${titulo} (${unidade || 'valor'}):`, '');
    if (raw === null) return;
    valFinal = parseFloat(String(raw).replace(',', '.'));
    if (isNaN(valFinal) || valFinal <= 0) return alert('Valor inválido.');
  }

  const { error } = await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: todayISO(),
    categoria,
    titulo,
    valor_numerico: valFinal,
    unidade: unidade || null,
    gravidade: 'BAIXA'
  });

  if (error) return alert(`Erro ao registrar: ${error.message}`);
  window.VoiceHub?.showHandoffToast('🩺 R.A.T.C.H.E.T.', `${active.nome}: ${titulo} (${valFinal} ${unidade || ''}) registrado.`, '#06b6d4');
  await loadHealthData();
};

window.deleteHealthLog = async (id) => {
  if (!confirm('Excluir este registro do diário clínico?')) return;
  const { error } = await db.from('diario_saude').delete().eq('id', id);
  if (error) return alert(`Erro: ${error.message}`);
  await loadHealthData();
};

window.consultRatchetFromPanel = async () => {
  const active = getActiveHealthProfile();
  switchTab('jarvis');
  if (typeof selectAgent === 'function') await selectAgent('ratchet');
  const input = document.getElementById('chatInput');
  if (input && active) {
    input.value = `R.A.T.C.H.E.T., avalie os registros clínicos recentes e as metas de hoje de ${active.nome}. Há algum ponto de atenção ou ajuste prioritário?`;
    input.focus();
  }
};

window.openHealthProfileModal = (editActive = false) => {
  const p = editActive ? getActiveHealthProfile() : null;
  const metas = p?.metas_saude || { agua_ml_dia: 2500, sono_horas_dia: 7.5, leitura_min_dia: 30 };

  document.getElementById('hpModalTitle').textContent = p ? `Prontuário de ${p.nome}` : 'Novo Perfil de Saúde';
  document.getElementById('hpId').value = p?.id || '';
  document.getElementById('hpNome').value = p?.nome || '';
  document.getElementById('hpRelacao').value = p?.relacao || 'FAMILIAR';
  document.getElementById('hpNasc').value = (p?.data_nascimento || '').slice(0, 10);
  document.getElementById('hpSexo').value = p?.sexo_biologico || '';
  document.getElementById('hpAltura').value = p?.altura_cm ?? '';
  document.getElementById('hpSangue').value = p?.tipo_sanguineo || '';
  document.getElementById('hpAlergias').value = p?.alergias || '';
  document.getElementById('hpCronicas').value = p?.condicoes_cronicas || '';
  document.getElementById('hpMeds').value = p?.medicamentos_uso_continuo || '';
  document.getElementById('hpHistFam').value = p?.historico_familiar || '';
  document.getElementById('hpMetaAgua').value = metas.agua_ml_dia ?? 2500;
  document.getElementById('hpMetaSono').value = metas.sono_horas_dia ?? 7.5;
  document.getElementById('hpMetaLeitura').value = metas.leitura_min_dia ?? 30;
  document.getElementById('hpMsg').textContent = '';
  document.getElementById('healthProfileModal').classList.remove('hidden');
};

function syncHealthCatDefaults() {
  const cat = document.getElementById('hCat')?.value;
  const meta = HEALTH_CAT_META[cat];
  if (!meta) return;
  const uEl = document.getElementById('hUnidade');
  const tEl = document.getElementById('hTitulo');
  if (uEl) uEl.value = meta.unit;
  if (tEl) tEl.placeholder = meta.placeholder;
}

function renderHealthRoutines() {
  const box = document.getElementById('hRoutinesList');
  if (!box) return;
  const active = getActiveHealthProfile();
  if (!active) { box.innerHTML = ''; return; }

  const list = rotinasSaudeCache.filter((r) =>
    r.perfil_saude_id === active.id || (!r.perfil_saude_id && r.usuario_id === currentProfile?.id)
  );

  if (!list.length) {
    box.innerHTML = `<p class="item-sub">Nenhuma rotina automática vinculada a ${esc(active.nome)}. Peça ao R.A.T.C.H.E.T. no chat para criar seus lembretes.</p>`;
    return;
  }

  box.innerHTML = list.map((r) => {
    const pa = r.payload_acao || {};
    const doseTxt = pa.valor ? ` · <strong>${pa.valor} ${esc(pa.unidade || '')}</strong> por aviso` : '';
    const proxTxt = r.proximo_disparo_em ? ` · Próximo: ${brDateTime(r.proximo_disparo_em)}` : '';
    return `
      <div class="list-item">
        <div>
          <div class="item-title">
            ${esc(r.titulo)}
            <span class="badge ${r.ativa ? 'b-ok' : 'b-warn'}">${r.ativa ? 'Ativa' : 'Pausada'}</span>
          </div>
          <div class="item-sub">
            Janela: <strong>${String(r.janela_inicio || '08:00').slice(0, 5)} às ${String(r.janela_fim || '21:30').slice(0, 5)}</strong>
            · A cada <strong>${r.intervalo_minutos} min</strong>${doseTxt}${proxTxt}
          </div>
        </div>
        <div class="actions-row">
          <button type="button" class="btn-info" onclick="editHealthRoutine('${r.id}')">Ajustar</button>
          <button type="button" class="btn-ghost" onclick="toggleHealthRoutine('${r.id}', ${r.ativa ? 'false' : 'true'})">${r.ativa ? 'Pausar' : 'Ativar'}</button>
        </div>
      </div>`;
  }).join('');
}

window.toggleHealthRoutine = async (id, nextState) => {
  const { error } = await db.from('rotinas_proativas').update({ ativa: nextState }).eq('id', id);
  if (error) return alert(`Erro: ${error.message}`);
  await loadHealthData();
};

window.editHealthRoutine = async (id) => {
  const r = rotinasSaudeCache.find((x) => x.id === id);
  if (!r) return;
  const intervalo = prompt('Intervalo entre lembretes (em minutos):', String(r.intervalo_minutos || 120));
  if (intervalo === null) return;
  const janela = prompt('Janela de horário (ex: 08:00-21:30):', `${String(r.janela_inicio || '08:00').slice(0, 5)}-${String(r.janela_fim || '21:30').slice(0, 5)}`);
  if (janela === null) return;

  const mins = Math.max(15, parseInt(intervalo, 10) || 120);
  const [iniRaw, fimRaw] = janela.split('-').map((s) => s.trim());
  const pa = { ...(r.payload_acao || {}) };

  if (pa.valor != null) {
    const novaDose = prompt(`Quantidade por lembrete (${pa.unidade || 'ml'}):`, String(pa.valor));
    if (novaDose !== null && !isNaN(parseFloat(novaDose))) pa.valor = parseFloat(novaDose);
  }

  const { error } = await db.from('rotinas_proativas').update({
    intervalo_minutos: mins,
    janela_inicio: iniRaw || r.janela_inicio,
    janela_fim: fimRaw || r.janela_fim,
    payload_acao: pa
  }).eq('id', id);

  if (error) return alert(`Erro: ${error.message}`);
  await loadHealthData();
};

document.addEventListener('DOMContentLoaded', () => {
  const dEl = document.getElementById('hData');
  if (dEl) dEl.value = todayISO();
  syncHealthCatDefaults();

  document.getElementById('hCat')?.addEventListener('change', syncHealthCatDefaults);
  document.getElementById('hFilterCat')?.addEventListener('change', () => renderHealthTimeline());

  document.getElementById('hForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const active = getActiveHealthProfile();
    if (!active) return showMsg('hMsg', 'Cadastre um perfil clínico primeiro.', false);

    const valRaw = document.getElementById('hValor').value;
    const payload = {
      perfil_saude_id: active.id,
      registrado_por_usuario_id: currentProfile?.id || null,
      data_registro: document.getElementById('hData').value || todayISO(),
      categoria: document.getElementById('hCat').value,
      titulo: document.getElementById('hTitulo').value.trim(),
      detalhes: document.getElementById('hDetalhes').value.trim() || null,
      valor_numerico: valRaw !== '' ? parseFloat(valRaw) : null,
      unidade: document.getElementById('hUnidade').value.trim() || null,
      gravidade: document.getElementById('hGrav').value,
      proximo_retorno_em: document.getElementById('hRetorno').value || null
    };

    const { error } = await db.from('diario_saude').insert(payload);
    if (error) showMsg('hMsg', `Erro: ${error.message}`, false);
    else {
      showMsg('hMsg', `Registro salvo no prontuário de ${active.nome}!`);
      document.getElementById('hTitulo').value = '';
      document.getElementById('hValor').value = '';
      document.getElementById('hDetalhes').value = '';
      document.getElementById('hRetorno').value = '';
      await loadHealthData();
    }
  });

  document.getElementById('hpForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('hpId').value;
    const altRaw = document.getElementById('hpAltura').value;
    const payload = {
      nome: document.getElementById('hpNome').value.trim(),
      relacao: document.getElementById('hpRelacao').value,
      data_nascimento: document.getElementById('hpNasc').value || null,
      sexo_biologico: document.getElementById('hpSexo').value || null,
      altura_cm: altRaw ? parseFloat(altRaw) : null,
      tipo_sanguineo: document.getElementById('hpSangue').value.trim() || null,
      alergias: document.getElementById('hpAlergias').value.trim() || null,
      condicoes_cronicas: document.getElementById('hpCronicas').value.trim() || null,
      medicamentos_uso_continuo: document.getElementById('hpMeds').value.trim() || null,
      historico_familiar: document.getElementById('hpHistFam').value.trim() || null,
      metas_saude: {
        agua_ml_dia: parseInt(document.getElementById('hpMetaAgua').value || '2500', 10),
        sono_horas_dia: parseFloat(document.getElementById('hpMetaSono').value || '7.5'),
        leitura_min_dia: parseInt(document.getElementById('hpMetaLeitura').value || '30', 10)
      },
      atualizado_em: new Date().toISOString()
    };

    const res = id
      ? await db.from('perfis_saude').update(payload).eq('id', id).select('id').maybeSingle()
      : await db.from('perfis_saude').insert(payload).select('id').maybeSingle();

    if (res.error) showMsg('hpMsg', `Erro: ${res.error.message}`, false);
    else {
      if (res.data?.id) {
        activeHealthProfileId = res.data.id;
        localStorage.setItem('jarvis_health_profile', activeHealthProfileId);
      }
      closeModal('healthProfileModal');
      await loadHealthData();
    }
  });
});
    
