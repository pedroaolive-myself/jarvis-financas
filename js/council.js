// === HUB DO CONSELHO, CHAT MULTIAGENTE, PASTAS, AKÁSHICA & AÇÃO UI ===
const chatMsgStore = new Map();
let chatMsgSeq = 0;
let pendingEditAuditId = null;

function getAgentMeta(slug) {
  if (slug === 'conselho') {
    return {
      slug: 'conselho',
      nome: 'Conselho Completo',
      acronimo: 'Deliberação Integrada dos 5 Agentes sob sua Soberania',
      dominio: 'Pareceres individuais, teste de estresse e voto humano',
      visual_config: { cor_primaria: '#d4af37', cor_glow: '#38bdf8', animacao: 'council_prism', avatar_2d_url: '' }
    };
  }
  return agentesCache.find((a) => a.slug === slug)
    || AGENT_FALLBACKS.find((a) => a.slug === slug)
    || AGENT_FALLBACKS[0];
}

function getFolderKey(slug) { return `jarvis_folders_${slug}`; }

function getAgentFolders(slug) {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(getFolderKey(slug)) || '[]'); } catch {}
  const fromDb = auditoriaCache
    .filter((r) => r.agente_principal === slug && r.pasta)
    .map((r) => r.pasta);
  return Array.from(new Set(['Geral', activeFolder, ...saved, ...fromDb].filter(Boolean)));
}

function renderFolderSelector() {
  const sel = document.getElementById('chatFolderSelect');
  if (!sel) return;
  const folders = getAgentFolders(activeAgent);
  if (!folders.includes(activeFolder)) activeFolder = 'Geral';
  sel.innerHTML = folders.map((f) => `<option value="${esc(f)}" ${f === activeFolder ? 'selected' : ''}>📁 ${esc(f)}</option>`).join('');
}

function registerChatMsg(meta) {
  const mid = `m_${++chatMsgSeq}`;
  chatMsgStore.set(mid, meta);
  return mid;
}

function formatCouncilPlainText(c = {}) {
  const parts = ['⚖️ DELIBERAÇÃO DO CONSELHO'];
  if (c.parecer_jarvis) parts.push(`\n[J.A.R.V.I.S.]\n${c.parecer_jarvis}`);
  if (c.parecer_ratchet) parts.push(`\n[R.A.T.C.H.E.T.]\n${c.parecer_ratchet}`);
  if (c.parecer_alfred) parts.push(`\n[A.L.F.R.E.D.]\n${c.parecer_alfred}`);
  if (c.athena_autorizou_poseidon && c.ataque_poseidon) parts.push(`\n[P.O.S.E.I.D.O.N.]\n${c.ataque_poseidon}`);
  if (c.parecer_athena) parts.push(`\n[A.T.H.E.N.A.]\n${c.parecer_athena}`);
  if (c.sintese_final) parts.push(`\n[SÍNTESE FINAL]\n${c.sintese_final}`);
  return parts.join('\n');
}

async function copyToClipboard(text, btnEl) {
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {}
  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  if (btnEl && ok) {
    const orig = btnEl.textContent;
    btnEl.textContent = '✓ Copiado';
    setTimeout(() => { btnEl.textContent = orig; }, 1400);
  }
}

function buildMsgActionsEl(meta) {
  const mid = registerChatMsg(meta);
  const wrap = document.createElement('div');
  wrap.className = 'wa-actions-wrap';
  wrap.style.position = 'relative';
  wrap.style.display = 'inline-flex';
  wrap.style.alignSelf = meta.role === 'user' ? 'flex-end' : 'flex-start';

  const dots = document.createElement('button');
  dots.type = 'button';
  dots.className = 'wa-dots-btn';
  dots.title = 'Opções da mensagem';
  dots.textContent = '⋮';

  const pop = document.createElement('div');
  pop.className = 'wa-actions-popover';
  if (meta.role === 'user') {
    pop.innerHTML = `
      <button type="button" class="msg-act-btn" onclick="copyChatMsg('${mid}', this)">📋 Copiar</button>
      <button type="button" class="msg-act-btn" onclick="editChatMsg('${mid}')">✎ Editar</button>`;
  } else {
    pop.innerHTML = `
      <button type="button" class="msg-act-btn" onclick="speakChatMsg('${mid}', this)">🔊 Ouvir</button>
      <button type="button" class="msg-act-btn" onclick="copyChatMsg('${mid}', this)">📋 Copiar</button>
      <button type="button" class="msg-act-btn" onclick="shareChatMsg('${mid}', this)">↗ Compartilhar</button>
      ${meta.userText ? `<button type="button" class="msg-act-btn" onclick="retryChatMsg('${mid}')">↻ Tentar novamente</button>` : ''}`;
  }

  dots.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasOpen = pop.classList.contains('open');
    document.querySelectorAll('.wa-actions-popover.open').forEach((p) => p.classList.remove('open'));
    if (!wasOpen) {
      const box = document.getElementById('chatHistory');
      const btnRect = dots.getBoundingClientRect();
      const boxRect = box ? box.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth };
      const isLeftHalf = (btnRect.left - boxRect.left) < (boxRect.width / 2);
      const nearTop = (btnRect.top - boxRect.top) < 170;
      pop.classList.toggle('open-right', isLeftHalf);
      pop.classList.toggle('open-left', !isLeftHalf);
      pop.classList.toggle('open-down', nearTop);
      pop.classList.add('open');
    }
  });

  pop.addEventListener('click', () => {
    setTimeout(() => pop.classList.remove('open'), 120);
  });

  wrap.appendChild(dots);
  wrap.appendChild(pop);
  return wrap;
}

window.copyChatMsg = async (mid, btnEl) => {
  const item = chatMsgStore.get(mid);
  if (item) await copyToClipboard(item.text || '', btnEl);
};

let activeSpeakMid = null;

function clearMsgStopBtn(btnEl) {
  const bar = btnEl?.parentElement;
  bar?.querySelector('.msg-stop-btn')?.remove();
}

window.stopChatMsg = () => {
  window.VoiceHub?.stop?.();
};

window.speakChatMsg = async (mid, btnEl) => {
  const item = chatMsgStore.get(mid);
  if (!item || !item.text) return;

  const currentState = btnEl?.dataset?.state || 'idle';

  // Se clicou no mesmo botão enquanto reproduz: pausa
  if (activeSpeakMid === mid && currentState === 'playing') {
    window.VoiceHub?.pause?.();
    return;
  }

  // Se clicou no mesmo botão enquanto pausado: retoma
  if (activeSpeakMid === mid && currentState === 'paused') {
    await window.VoiceHub?.resume?.();
    return;
  }

  // Se clicou enquanto ainda estava gerando: cancela
  if (activeSpeakMid === mid && currentState === 'loading') {
    window.VoiceHub?.stop?.();
    return;
  }

  window.VoiceHub?.unlockAudio?.();
  activeSpeakMid = mid;

  const applyBtnState = (st) => {
    if (!btnEl) return;
    btnEl.dataset.state = st;
    if (st === 'loading') {
      btnEl.textContent = '⏳ Gerando...';
      if (btnEl.parentElement && !btnEl.parentElement.querySelector('.msg-stop-btn')) {
        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = 'msg-act-btn msg-stop-btn';
        stopBtn.textContent = '⏹ Parar';
        stopBtn.onclick = () => window.stopChatMsg();
        btnEl.insertAdjacentElement('afterend', stopBtn);
      }
    } else if (st === 'playing') {
      btnEl.textContent = '⏸ Pausar';
    } else if (st === 'paused') {
      btnEl.textContent = '▶ Continuar';
    } else {
      btnEl.textContent = '🔊 Ouvir';
      clearMsgStopBtn(btnEl);
      if (activeSpeakMid === mid) activeSpeakMid = null;
    }
  };

  applyBtnState('loading');
  try {
    const meta = getAgentMeta(item.agentSlug || activeAgent);
    await window.VoiceHub?.speak(item.text, meta, true, applyBtnState);
  } finally {
    if (!window.VoiceHub?.hasPlaybackControl) {
      applyBtnState('idle');
    }
  }
};

window.shareChatMsg = async (mid, btnEl) => {
  const item = chatMsgStore.get(mid);
  if (!item) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: getAgentMeta(activeAgent).nome, text: item.text || '' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  await copyToClipboard(item.text || '', btnEl);
};

window.retryChatMsg = async (mid) => {
  const item = chatMsgStore.get(mid);
  if (!item || !item.userText) return;
  if (document.getElementById('btnChatSend')?.disabled) return;
  if (item.auditId) {
    const { error } = await db.from('auditoria_conselho').delete().eq('id', item.auditId);
    if (error) return alert(`Erro ao apagar resposta anterior: ${error.message}`);
    auditoriaCache = auditoriaCache.filter((r) => r.id !== item.auditId);
    renderAuditoriaList();
    renderStageSessions();
  }
  await loadChatSessionHistory();
  await sendChatMessage(item.userText);
};

window.editChatMsg = (mid) => {
  const item = chatMsgStore.get(mid);
  if (!item) return;
  pendingEditAuditId = item.auditId || null;
  const input = document.getElementById('chatInput');
  input.value = item.userText || item.text || '';
  document.getElementById('editMsgBanner')?.classList.remove('hidden');
  input.focus();
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

function clearEditState() {
  pendingEditAuditId = null;
  document.getElementById('editMsgBanner')?.classList.add('hidden');
}

window.cancelEditChatMsg = () => {
  clearEditState();
  document.getElementById('chatInput').value = '';
};

// === EXECUTOR DE AÇÕES DE INTERFACE (acao_ui) & FILA DE DISPOSITIVOS ===
async function handleUiAction(acao, originAgentMeta, fullReplyText) {
  if (!acao || !acao.tipo) return;
  const color = originAgentMeta?.visual_config?.cor_primaria || '#2563eb';
  const toastText = acao.resumo_handoff || fullReplyText || 'Ação executada.';

  if (acao.tipo === 'REDIRECIONAR_SESSAO' && acao.agente_destino) {
    const dest = acao.agente_destino;
    const perms = getMyPerms();
    if (dest !== 'conselho' && perms[dest] === false) return;

    activeAgent = dest;
    localStorage.setItem('jarvis_active_agent', dest);
    if (acao.pasta) {
      activeFolder = acao.pasta;
      localStorage.setItem('jarvis_active_folder', activeFolder);
    }
    if (acao.sessao_tag === 'nova') {
      rotateSessionTag(dest);
    } else if (acao.sessao_tag) {
      localStorage.setItem(`jarvis_sess_${dest}`, acao.sessao_tag);
    }

    renderAgentHub();
    await loadChatSessionHistory();
    window.VoiceHub?.showHandoffToast(`↗ ${originAgentMeta.nome} → ${getAgentMeta(dest).nome}`, fullReplyText || toastText, color);
  } else if (acao.tipo === 'ABRIR_ABA' && acao.aba) {
    switchTab(acao.aba);
    window.VoiceHub?.showHandoffToast(`⚡ ${originAgentMeta.nome}`, toastText, color);
  } else if (acao.tipo === 'SIMULAR_INVESTIMENTO') {
    if (typeof acao.aporte_mensal === 'number') document.getElementById('simAporte').value = acao.aporte_mensal.toFixed(2);
    if (acao.meses && [6, 12, 24].includes(acao.meses)) document.getElementById('simMeses').value = String(acao.meses);
    switchTab('invest');
    renderInvestDashboard();
    window.VoiceHub?.showHandoffToast(`📈 ${originAgentMeta.nome}`, toastText, color);
  }
}

window.decidirComandoDispositivo = async (cmdId, novoStatus, btnEl) => {
  const wrap = btnEl?.closest('.cmd-card');
  if (btnEl) btnEl.disabled = true;
  const { error } = await db.from('fila_comandos').update({ status: novoStatus, atualizado_em: new Date().toISOString() }).eq('id', cmdId);
  if (error) {
    if (btnEl) btnEl.disabled = false;
    return alert(`Erro: ${error.message}`);
  }

  if (novoStatus === 'PENDENTE') {
    if (wrap) wrap.innerHTML = '<em>⚡ Autorizado — executando ação externa...</em>';
    const { data: execRes } = await db.functions.invoke('council_pulse', {
      body: { acao: 'executar_comando_workspace', comando_id: cmdId }
    });
    if (wrap) {
      if (execRes?.ok) {
        const extraUrl = execRes.resultado?.meet_link || execRes.resultado?.url || '';
        wrap.innerHTML = `<strong style="color:var(--ok)">✓ Executado com sucesso!</strong>${extraUrl ? ` · <a href="${esc(extraUrl)}" target="_blank" rel="noopener">Abrir resultado</a>` : ''}`;
      } else if (execRes?.aguardando_dispositivo) {
        wrap.innerHTML = `<strong style="color:var(--ok)">✓ Autorizado — aguardando execução pelo dispositivo (${esc(execRes.aguardando_dispositivo)}).</strong>`;
      } else {
        wrap.innerHTML = `<span style="color:var(--danger)">⚠️ Erro na execução: ${esc(execRes?.error || 'verifique a ponte Workspace')}</span>`;
      }
    }
  } else if (wrap) {
    wrap.innerHTML = '<span style="color:var(--muted)">✕ Comando cancelado por você.</span>';
  }
};

function renderAgentHub() {
  const perms = getMyPerms();
  const box = document.getElementById('agentSelector');
  if (!box) return;

  const list = (agentesCache.length ? agentesCache : AGENT_FALLBACKS)
    .filter((a) => perms[a.slug] !== false);

  const rankLabel = { 1: 'Presidência', 2: '2º Patrimônio', 3: '3º Saúde', 4: '4º Técnico/Seg.', 5: 'Sob Tutela' };
  const rankBadge = { 1: 'b-warn', 2: 'b-ok', 3: 'b-free', 4: 'b-free', 5: 'b-danger' };

  let html = list.map((a) => {
    const vc = a.visual_config || {};
    const prim = safeColor(vc.cor_primaria, '#0ea5e9');
    const glow = safeColor(vc.cor_glow, '#38bdf8');
    const isAct = activeAgent === a.slug;
    const isTopFull = a.slug === 'athena';
    const bCls = rankBadge[a.nivel_desempate] || 'b-free';
    const bTxt = rankLabel[a.nivel_desempate] || 'Ativo';
    const bgStyle = isTopFull ? `;background:${tintBg(prim, 0.16)}` : '';
    return `
      <button type="button" class="agent-pill ${isTopFull ? 'agent-pill-full' : ''} ${isAct ? 'active' : ''}"
        style="border-left-color:${prim};--pill-color:${prim};--pill-glow:${glow}${bgStyle}"
        onclick="selectAgent('${esc(a.slug)}')">
        <strong>${esc(a.nome)} <span class="badge ${bCls}">${bTxt}</span></strong>
        <span class="hint">${esc(a.dominio)}</span>
      </button>`;
  }).join('');

  if (perms.athena !== false) {
    const isCons = activeAgent === 'conselho';
    html += `
      <button type="button" class="agent-pill agent-pill-full ${isCons ? 'active' : ''}"
        style="border-left-color:#d4af37;--pill-color:#d4af37;--pill-glow:#38bdf8"
        onclick="selectAgent('conselho')">
        <strong>⚖️ Convocar Conselho Completo <span class="badge b-warn">5 IAs + Seu Voto</span></strong>
        <span class="hint">Pareceres separados de J.A.R.V.I.S., R.A.T.C.H.E.T., A.L.F.R.E.D., P.O.S.E.I.D.O.N. e síntese de A.T.H.E.N.A.</span>
      </button>`;
  }

  box.innerHTML = html;

  const meta = getAgentMeta(activeAgent);
  const vc = meta.visual_config || {};
  const prim = safeColor(vc.cor_primaria, '#0ea5e9');
  const glow = safeColor(vc.cor_glow, '#38bdf8');
  const anim = vc.animacao || 'pulse_ring';

  document.documentElement.style.setProperty('--agent-primary', prim);
  document.documentElement.style.setProperty('--agent-glow', glow);

   const stage = document.getElementById('iaStageCard');
  if (stage) stage.className = `card ia-stage anim-${anim} wa-chat-card-clean`;

  const av = document.getElementById('stageAvatar');
  if (av) {
    if (vc.avatar_2d_url && /^https?:\/\//i.test(vc.avatar_2d_url)) {
      av.innerHTML = `<img src="${esc(vc.avatar_2d_url)}" alt="${esc(meta.nome)}" />`;
    } else {
      av.textContent = activeAgent === 'conselho' ? '⚖️' : (meta.nome || 'I').charAt(0).toUpperCase();
    }
  }

  document.getElementById('stageTitle').textContent = meta.nome || activeAgent.toUpperCase();
  document.getElementById('stageSubtitle').textContent = meta.dominio || '';
  document.getElementById('agentStatusNote').textContent = meta.acronimo ? `${meta.nome} — ${meta.acronimo}.` : '';

  const chips = AGENT_CHIPS[activeAgent] || [];
  document.getElementById('stageChips').innerHTML = chips
    .map((c, idx) => `<button type="button" class="chip" onclick="runAgentChip(${idx})">${esc(c.label)}</button>`)
    .join('');

  document.getElementById('chatInput').placeholder = AGENT_PLACEHOLDERS[activeAgent] || 'Digite sua mensagem...';
    const sendBtnEl = document.getElementById('btnChatSend');
  if (sendBtnEl) {
    const lblSend = activeAgent === 'conselho' ? 'Convocar Conselho Completo' : `Enviar para ${meta.nome}`;
    sendBtnEl.title = lblSend;
    sendBtnEl.setAttribute('aria-label', lblSend);
    sendBtnEl.textContent = '➤';
  }

  document.getElementById('poseidonForceWrap').classList.toggle('hidden', activeAgent !== 'conselho');
  document.getElementById('analiticoWrap')?.classList.toggle('hidden', !['athena', 'ratchet'].includes(activeAgent));
  document.getElementById('chatBuscaWrap').classList.toggle('hidden', activeAgent === 'conselho');

  const radarCard = document.getElementById('radarGlobalCard');
  if (radarCard) radarCard.classList.toggle('hidden', activeAgent !== 'jarvis' || perms.jarvis === false);

  renderFolderSelector();
  renderStageSessions();
}

function closeStageMenu() {
  document.getElementById('stageMenuPanel')?.classList.add('hidden');
  document.getElementById('btnStageMenu')?.classList.remove('open');
}

function renderStageSessions() {
  const box = document.getElementById('stageSessionsList');
  if (!box) return;
  const currentTag = getSessionTag(activeAgent);
  const grouped = new Map();

  auditoriaCache
    .filter((r) => r.agente_principal === activeAgent)
    .forEach((r) => {
      const tag = r.sessao_tag || 'padrao';
      if (!grouped.has(tag)) grouped.set(tag, []);
      grouped.get(tag).push(r);
    });

  if (!grouped.size) {
    box.innerHTML = '<div class="item-sub" style="margin:0">Nenhuma conversa salva ainda com este agente.</div>';
    return;
  }

  const sessions = Array.from(grouped.entries()).map(([tag, rows]) => {
    const firstMsg = String(rows[rows.length - 1]?.mensagem_usuario || 'Conversa sem título')
      .replace(/^\s*\[(?:analitico|analítico|ciencia|ciência)\]\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const title = firstMsg.length > 42 ? firstMsg.slice(0, 42) + '…' : firstMsg;
    const pasta = rows[0]?.pasta || 'Geral';
    return { tag, title, pasta, lastDate: rows[0]?.criado_em, count: rows.length };
  });

  box.innerHTML = sessions.map((s) => `
    <button type="button" class="session-item ${s.tag === currentTag ? 'active' : ''}" onclick="selectSessionTag('${esc(s.tag)}', '${esc(s.pasta)}')">
      <span class="session-title">[${esc(s.pasta)}] ${esc(s.title)}</span>
      <span class="session-meta">${s.count}x · ${brDateTime(s.lastDate)}</span>
    </button>`).join('');
}

window.selectSessionTag = async (tag, pasta) => {
  clearEditState();
  localStorage.setItem(`jarvis_sess_${activeAgent}`, tag);
  if (pasta) {
    activeFolder = pasta;
    localStorage.setItem('jarvis_active_folder', activeFolder);
    renderFolderSelector();
  }
  await loadChatSessionHistory();
  renderStageSessions();
  closeStageMenu();
};

window.selectAgent = async (slug) => {
  clearEditState();
  activeAgent = slug;
  localStorage.setItem('jarvis_active_agent', slug);
  closeStageMenu();
  renderAgentHub();
  await loadChatSessionHistory();
};

window.runAgentChip = (idx) => {
  const chip = (AGENT_CHIPS[activeAgent] || [])[idx];
  closeStageMenu();
  if (chip) sendChatMessage(chip.msg, { originChannel: 'text' });
};

let lastRenderedChatDay = '';
const htmlArtifactsStore = new Map();
let artifactSeq = 0;

function getBelemDayKey(isoDate) {
  try {
    const d = isoDate ? new Date(isoDate) : new Date();
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(d);
  } catch {
    return '';
  }
}

function formatChatDayLabel(dayKey) {
  if (!dayKey) return '';
  const hoje = getBelemDayKey(new Date().toISOString());
  const ontem = getBelemDayKey(new Date(Date.now() - 86400000).toISOString());
  if (dayKey === hoje) return 'Hoje';
  if (dayKey === ontem) return 'Ontem';
  const [y, m, d] = dayKey.split('-');
  return `${d}/${m}/${y}`;
}

function ensureChatDatePill(box, isoDate) {
  if (!box) return;
  const dayKey = getBelemDayKey(isoDate);
  if (!dayKey || dayKey === lastRenderedChatDay) return;
  lastRenderedChatDay = dayKey;
  const pill = document.createElement('div');
  pill.className = 'chat-date-pill-native';
  pill.dataset.nativeDate = dayKey;
  pill.innerHTML = `<span>${formatChatDayLabel(dayKey)}</span>`;
  box.appendChild(pill);
}

function extractHtmlArtifact(rawText) {
  const fence = '`'.repeat(3);
  const re = new RegExp(fence + 'html\\s*([\\s\\S]*?)' + fence, 'i');
  const m = String(rawText || '').match(re);
  return m && m[1] && m[1].trim().length > 40 ? m[1].trim() : null;
}

function buildArtifactBarHtml(rawText, titleHint = 'Preview Ao Vivo · A.L.F.R.E.D.') {
  const code = extractHtmlArtifact(rawText);
  if (!code) return '';
  const aid = `art_${++artifactSeq}`;
  htmlArtifactsStore.set(aid, { code, title: titleHint });
  return `
    <div class="artifact-bar">
      <button type="button" class="btn-ok" onclick="openHtmlArtifact('${aid}')">👁️ Preview Ao Vivo</button>
      <button type="button" class="btn-ghost" onclick="downloadHtmlArtifact('${aid}')">⬇️ Baixar HTML</button>
    </div>`;
}

window.openHtmlArtifact = (aid) => {
  const item = htmlArtifactsStore.get(aid);
  if (!item) return;
  let modal = document.getElementById('artifactPreviewModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'artifactPreviewModal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="modal-card" style="max-width:960px;width:96%">
        <div class="modal-head">
          <h3 id="artifactPreviewTitle">Preview Ao Vivo</h3>
          <button type="button" class="btn-ghost" onclick="document.getElementById('artifactPreviewModal')?.classList.add('hidden')">✕</button>
        </div>
        <iframe id="artifactPreviewFrame" class="artifact-frame" sandbox="allow-scripts allow-forms"></iframe>
      </div>`;
    document.body.appendChild(modal);
  }
  modal.querySelector('#artifactPreviewTitle').textContent = item.title || 'Preview Ao Vivo';
  modal.querySelector('#artifactPreviewFrame').srcdoc = item.code;
  modal.classList.remove('hidden');
};

window.downloadHtmlArtifact = (aid) => {
  const item = htmlArtifactsStore.get(aid);
  if (!item) return;
  const blob = new Blob([item.code], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `painel_conselho_${Date.now()}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

function appendThinkingIndicator(labelText) {
  const box = document.getElementById('chatHistory');
  const line = document.createElement('div');
  line.className = 'chat-thinking-line';
  line.innerHTML = `<span>${esc(labelText)}</span><span class="chat-thinking-dots" aria-hidden="true"></span>`;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
  return line;
}

function appendChat(role, html, actionMeta = null, criadoEm = null) {
  const box = document.getElementById('chatHistory');
  if (criadoEm !== false) ensureChatDatePill(box, criadoEm || new Date().toISOString());
  const wrap = document.createElement('div');
  wrap.className = `msg-wrap ${role}`;
  if (actionMeta?.auditId) wrap.dataset.auditId = String(actionMeta.auditId);
  const bubble = document.createElement('div');
  bubble.className = `bubble ${role}`;
  bubble.innerHTML = html;
  wrap.appendChild(bubble);
  if (actionMeta) wrap.appendChild(buildMsgActionsEl(actionMeta));
  box.appendChild(wrap);
  box.scrollTop = box.scrollHeight;
  return { wrap, bubble };
}

function buildCouncilHtml(conselho, auditoriaId, decisaoAtual = 'PENDENTE', notaAtual = '') {
  const c = conselho || {};
  const statusBadge = {
    PENDENTE: ['b-warn', 'Aguardando seu voto'],
    APROVADA: ['b-ok', 'Aprovada por você'],
    REJEITADA: ['b-danger', 'Rejeitada por você'],
    MODIFICADA: ['b-free', 'Modificada por você']
  }[decisaoAtual] || ['b-warn', decisaoAtual];

  const empTxt = c.houve_empate
    ? `<span class="badge b-warn">Desempate: ${esc(c.desempate_por || 'A.T.H.E.N.A.')}</span>`
    : '';

  const poseidonBlock = c.athena_autorizou_poseidon && c.ataque_poseidon
    ? `<div class="opinion-box" style="border-left-color:#ef4444"><div class="opinion-label" style="color:#ef4444"><span>🔱 P.O.S.E.I.D.O.N. (Autorizado)</span><span class="badge b-danger">Red Team</span></div><div>${formatAiText(c.ataque_poseidon)}</div></div>`
    : `<div class="opinion-box" style="border-left-color:#64748b"><div class="opinion-label" style="color:var(--muted)"><span>🔱 P.O.S.E.I.D.O.N. Retido</span></div><div class="item-sub" style="margin:0">${formatAiText(c.motivo_poseidon || 'Sem necessidade de atrito adversarial.')}</div></div>`;

  const voteControls = auditoriaId
    ? `<div class="vote-bar"><button type="button" class="btn-ok" onclick="registrarDecisaoHumana('${esc(auditoriaId)}','APROVADA')">✓ Aprovar</button><button type="button" class="btn-warn" onclick="registrarDecisaoHumana('${esc(auditoriaId)}','MODIFICADA')">✎ Modificar</button><button type="button" class="btn-danger" onclick="registrarDecisaoHumana('${esc(auditoriaId)}','REJEITADA')">✕ Rejeitar</button></div>`
    : '';

  return `
    <div class="council-card">
      <div class="council-head"><strong>⚖️ Deliberação do Conselho</strong><div class="actions-row">${empTxt}<span class="badge ${statusBadge[0]}">${statusBadge[1]}</span></div></div>
      <div class="opinion-box" style="border-left-color:#10b981"><div class="opinion-label" style="color:#10b981"><span>J.A.R.V.I.S. · Material & Caixa</span></div><div>${formatAiText(c.parecer_jarvis || 'Sem parecer.')}</div></div>
      <div class="opinion-box" style="border-left-color:#06b6d4"><div class="opinion-label" style="color:#06b6d4"><span>🩺 R.A.T.C.H.E.T. · Saúde & Bem-Estar</span></div><div>${formatAiText(c.parecer_ratchet || 'Sem impacto clínico relevante.')}</div></div>
      <div class="opinion-box" style="border-left-color:#cbd5e1"><div class="opinion-label" style="color:#cbd5e1"><span>A.L.F.R.E.D. · Técnico & Segurança</span></div><div>${formatAiText(c.parecer_alfred || 'Sem parecer.')}</div></div>
      ${poseidonBlock}
      <div class="opinion-box" style="border-left-color:#2563eb"><div class="opinion-label" style="color:#60a5fa"><span>🦉 A.T.H.E.N.A. · Presidência</span></div><div>${formatAiText(c.parecer_athena || 'Sem parecer.')}</div></div>
      <div class="synthesis-box">
        <div class="opinion-label" style="color:#d4af37"><span>Síntese Final para Decisão Soberana</span></div>
        <div>${formatAiText(c.sintese_final || '')}</div>
        ${c.pergunta_consentimento ? `<div class="item-sub" style="margin-top:5px;color:var(--text)"><strong>${formatAiText(c.pergunta_consentimento)}</strong></div>` : ''}
        ${notaAtual ? `<div class="item-sub" style="margin-top:5px"><em>Sua nota:</em> ${esc(notaAtual)}</div>` : ''}
        ${voteControls}
      </div>
    </div>`;
}

window.registrarDecisaoHumana = async (auditId, decisao) => {
  let nota = null;
  if (decisao === 'MODIFICADA' || decisao === 'REJEITADA') {
    const resPrompt = prompt(`Motivo/ajuste da decisão (${decisao})? (opcional)`, '');
    if (resPrompt === null) return;
    nota = resPrompt.trim() || null;
  }
  const { error } = await db
    .from('auditoria_conselho')
    .update({ decisao_humana: decisao, nota_humana: nota, decidido_em: new Date().toISOString() })
    .eq('id', auditId);
  if (error) return alert(`Erro: ${error.message}`);

  const row = auditoriaCache.find((a) => a.id === auditId);
  if (row) { row.decisao_humana = decisao; row.nota_humana = nota; row.decidido_em = new Date().toISOString(); }
  await loadChatSessionHistory();
  renderAuditoriaList();
};

async function loadChatSessionHistory() {
  const box = document.getElementById('chatHistory');
  if (!box) return;
  chatMsgStore.clear();
  const sessTag = getSessionTag(activeAgent);
  let rows = auditoriaCache
    .filter((r) => r.agente_principal === activeAgent && r.sessao_tag === sessTag)
    .slice(0, 15)
    .reverse();

  if (!rows.length && currentProfile && sessTag !== 'padrao') {
    const { data: oldRows } = await db
      .from('auditoria_conselho')
      .select('*')
      .eq('usuario_id', currentProfile.id)
      .eq('agente_principal', activeAgent)
      .eq('sessao_tag', sessTag)
      .order('criado_em', { ascending: true })
      .limit(20);
    if (Array.isArray(oldRows) && oldRows.length) rows = oldRows;
  }

    box.innerHTML = '';
  lastRenderedChatDay = '';
  if (!rows.length) {
    const meta = getAgentMeta(activeAgent);
    const saudacao = activeAgent === 'conselho'
      ? 'Conselho pronto para deliberação. Apresente o dilema para receber os pareceres e exercer seu voto soberano.'
      : `${meta.nome} conectado(a) na pasta "${activeFolder}". Código de Conduta ativo e memória contínua pronta.`;
    appendChat('ai', esc(saudacao), null, false);
    return;
  }

  rows.forEach((r) => {
    const uText = String(r.mensagem_usuario || '');
    const ts = r.criado_em || new Date().toISOString();
    if (r.iniciativa_ia) {
      ensureChatDatePill(box, ts);
      const tagEl = document.createElement('div');
      tagEl.className = 'chat-init-tag';
      tagEl.textContent = `⚡ ${uText}`;
      box.appendChild(tagEl);
    } else if (uText) {
      appendChat('user', esc(uText), { role: 'user', auditId: r.id, text: uText, userText: uText }, ts);
    }
    if (r.modo === 'CONSELHO' && r.pareceres_json) {
      appendChat('ai', buildCouncilHtml(r.pareceres_json, r.id, r.decisao_humana, r.nota_humana || ''),
        { role: 'ai', auditId: r.id, agentSlug: 'athena', text: formatCouncilPlainText(r.pareceres_json), userText: uText }, ts);
    } else {
      const aiText = String(r.resposta_sintese || '');
      if (aiText) {
        appendChat('ai', formatAiText(aiText) + buildArtifactBarHtml(aiText),
          { role: 'ai', auditId: r.id, agentSlug: r.agente_principal || activeAgent, text: aiText, userText: r.iniciativa_ia ? '' : uText }, ts);
      }
    }
  });

}

async function sendChatMessage(mensagem, opts = {}) {
  const texto = String(mensagem || '').trim();
  if (!texto) return;
  const originChannel = opts.originChannel || 'text';
  const btn = document.getElementById('btnChatSend');
  const sessTag = getSessionTag(activeAgent);
  const originMeta = getAgentMeta(activeAgent);

    const nowIso = new Date().toISOString();
  const userMsg = appendChat('user', esc(texto), null, nowIso);
  const isConselho = activeAgent === 'conselho';
  const thinkingEl = appendThinkingIndicator(
    isConselho ? 'Convocando o Conselho' : `Consultando ${originMeta.nome}`
  );

  btn.disabled = true;
  try {
    if (isConselho) {
      const convocarPoseidon = document.getElementById('chatForcePoseidon').checked;
      const res = await callJarvisBrain({
        acao: 'conselho', mensagem: texto, sessao_tag: sessTag, pasta: activeFolder, convocar_poseidon: convocarPoseidon
      });
      thinkingEl.remove();
      userMsg.wrap.appendChild(buildMsgActionsEl({ role: 'user', auditId: res.auditoria_id, text: texto, userText: texto }));
      appendChat(
        'ai',
        buildCouncilHtml(res.conselho, res.auditoria_id, 'PENDENTE', ''),
        { role: 'ai', auditId: res.auditoria_id, agentSlug: 'athena', text: formatCouncilPlainText(res.conselho), userText: texto },
        nowIso
      );
      if (!auditoriaCache.some((r) => r.id === res.auditoria_id)) {
        auditoriaCache.unshift({
          id: res.auditoria_id, usuario_id: currentProfile?.id || null, modo: 'CONSELHO',
          agente_principal: 'conselho', pasta: activeFolder, sessao_tag: sessTag, mensagem_usuario: texto,
          resposta_sintese: res.conselho?.sintese_final || '', pareceres_json: res.conselho,
          poseidon_acionado: Boolean(res.conselho?.athena_autorizou_poseidon),
          desempate_por: res.conselho?.desempate_por || null, decisao_humana: 'PENDENTE',
          nota_humana: null, modelo_utilizado: res.modelo_utilizado || '', criado_em: nowIso
        });
      }
      window.VoiceHub?.deliverResponse(originMeta, res.conselho?.sintese_final || '', originChannel);
    } else {
      const usarBusca = document.getElementById('chatBusca').checked;
      const modoAnalitico = ['athena', 'ratchet'].includes(activeAgent) && document.getElementById('chatAnalitico')?.checked === true;
      const res = await callJarvisBrain({
        acao: 'consultar', agente: activeAgent, mensagem: texto, pasta: activeFolder,
        sessao_tag: sessTag, usar_busca: usarBusca, modo_analitico: modoAnalitico, modo_voz: originChannel === 'voice'
      });
      thinkingEl.remove();
      const aiText = res.resposta || 'Sem resposta.';
      let extraCmdHtml = '';
      if (res.acao_ui?.tipo === 'COMANDO_ENFILEIRADO' && res.acao_ui.comando_id) {
        extraCmdHtml = `
          <div class="cmd-card">
            <strong>⚡ Ação proposta para ${esc(res.acao_ui.alvo_dispositivo)}:</strong> ${esc(res.acao_ui.comando_nome)}<br>
            <span class="item-sub">${esc(res.acao_ui.resumo_handoff || '')}</span>
            <div class="vote-bar">
              <button type="button" class="btn-ok" onclick="decidirComandoDispositivo('${esc(res.acao_ui.comando_id)}','PENDENTE',this)">✓ Autorizar</button>
              <button type="button" class="btn-danger" onclick="decidirComandoDispositivo('${esc(res.acao_ui.comando_id)}','CANCELADO',this)">✕ Cancelar</button>
            </div>
          </div>`;
      }

      userMsg.wrap.appendChild(buildMsgActionsEl({ role: 'user', auditId: res.auditoria_id, text: texto, userText: texto }));
      const alreadyRendered = res.auditoria_id && document.querySelector(`#chatHistory [data-audit-id="${res.auditoria_id}"].ai`);
      if (!alreadyRendered) {
        appendChat(
          'ai',
          formatAiText(aiText) + buildArtifactBarHtml(aiText) + extraCmdHtml + renderSourcesHtml(res.fontes),
          { role: 'ai', auditId: res.auditoria_id, agentSlug: activeAgent, text: aiText, userText: texto },
          nowIso
        );
      }
      if (!auditoriaCache.some((r) => r.id === res.auditoria_id)) {
        auditoriaCache.unshift({
          id: res.auditoria_id, usuario_id: currentProfile?.id || null, modo: 'INDIVIDUAL',
          agente_principal: activeAgent, pasta: activeFolder, sessao_tag: sessTag, mensagem_usuario: texto,
          resposta_sintese: aiText, pareceres_json: null, poseidon_acionado: activeAgent === 'poseidon',
          desempate_por: null, decisao_humana: 'INFORMATIVO', nota_humana: null,
          modelo_utilizado: res.modelo_utilizado || '', criado_em: nowIso
        });
      }

      window.VoiceHub?.deliverResponse(originMeta, aiText, originChannel);
      if (res.acao_ui && res.acao_ui.tipo !== 'COMANDO_ENFILEIRADO') {
        await handleUiAction(res.acao_ui, originMeta, aiText);
      }
    }
    renderAuditoriaList();
    renderStageSessions();
  } catch (err) {
    thinkingEl.remove();
    userMsg.wrap.appendChild(buildMsgActionsEl({ role: 'user', auditId: null, text: texto, userText: texto }));
    appendChat(
      'ai',
      `<span style="color:var(--danger)">Erro: ${esc(err.message)}</span>`,
      { role: 'ai', auditId: null, agentSlug: activeAgent, text: err.message, userText: texto },
      nowIso
    );
  } finally {
    btn.disabled = false;
    const box = document.getElementById('chatHistory');
    if (box) box.scrollTop = box.scrollHeight;
  }

}

window.quickAsk = (pergunta) => sendChatMessage(pergunta, { originChannel: 'text' });

// === ANEXO RÁPIDO NA BIBLIOTECA AKÁSHICA (DRIVE -> APPS SCRIPT -> SUPABASE) ===
function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    reader.readAsDataURL(file);
  });
}

async function handleAkashicAttach(file) {
  if (!file) return;
  if (file.size > 4.5 * 1024 * 1024) {
    window.VoiceHub?.showHandoffToast('Arquivo acima de 4,5 MB', 'Para arquivos grandes, coloque direto na pasta Biblioteca_Akashica do Google Drive (sincronização automática).', '#f59e0b');
    return;
  }
  const sessTag = getSessionTag(activeAgent);
  const loading = appendChat('ai', `<em>📎 Enviando "${esc(file.name)}" para o Google Drive (${esc(activeFolder)}) e indexando na Biblioteca Akáshica...</em>`);
  try {
    const b64 = await readFileBase64(file);
    const res = await callJarvisBrain({
      acao: 'anexar_akashica',
      agente: activeAgent === 'conselho' ? 'athena' : activeAgent,
      pasta: activeFolder,
      sessao_tag: sessTag,
      nome_arquivo: file.name,
      mime_type: file.type || 'application/octet-stream',
      arquivo_base64: b64
    });
    loading.bubble.innerHTML = formatAiText(res.registro_chat || 'Anexo salvo no Drive e indexado.') +
      (res.drive_url ? `<div class="sources-wrap"><a class="source-link" href="${esc(res.drive_url)}" target="_blank" rel="noopener">📁 Abrir no Google Drive</a></div>` : '');
    auditoriaCache.unshift({
      id: res.auditoria_id, usuario_id: currentProfile?.id || null, modo: 'INDIVIDUAL',
      agente_principal: activeAgent === 'conselho' ? 'athena' : activeAgent,
      pasta: activeFolder, sessao_tag: sessTag,
      mensagem_usuario: `📎 Anexou "${res.nome_arquivo || file.name}" na pasta "${activeFolder}"`,
      resposta_sintese: res.registro_chat || '', pareceres_json: null,
      poseidon_acionado: false, desempate_por: null, decisao_humana: 'INFORMATIVO',
      nota_humana: null, modelo_utilizado: 'akashic-drive-bridge', criado_em: new Date().toISOString()
    });
    renderStageSessions();
    renderAuditoriaList();
  } catch (err) {
    loading.bubble.innerHTML = `<span style="color:var(--danger)">Erro ao anexar: ${esc(err.message)}</span>`;
  }
}

// === RADAR GLOBAL DE OPORTUNIDADES ===
function renderPrioridades(list) {
  const box = document.getElementById('prioList');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = '<p class="item-sub hint" style="margin:0">Use o formulário abaixo para varrer oportunidades (itens de <code>mapa_prioridades</code> também aparecem aqui).</p>';
    return;
  }
  box.innerHTML = list.map((p) => `
    <div class="list-item">
      <div>
        <div class="item-title">#${p.prioridade ?? '-'} ${esc(p.titulo || p.nome || p.item || 'Prioridade')} <span class="badge b-free">${esc(p.alcance || 'BRASIL')}</span></div>
        <div class="item-sub">Status: ${esc(p.status || '-')} ${p.ultimo_estudo_em ? '· Último estudo: ' + brDate(p.ultimo_estudo_em) : ''}</div>
      </div>
      <button class="btn-ok" onclick="varrerPrioridade('${p.id}')">Varrer</button>
    </div>`).join('');
}

window.varrerPrioridade = async (id) => {
  const resBox = document.getElementById('radarResult');
  resBox.innerHTML = '<div class="bubble ai"><em>Varrendo mercado e cruzando com seu caixa...</em></div>';
  try {
    const res = await callJarvisBrain({ acao: 'radar_oportunidade', prioridade_id: id });
    resBox.innerHTML = `<div class="bubble ai">${formatAiText(res.resposta)}${renderSourcesHtml(res.fontes)}</div>`;
  } catch (err) {
    resBox.innerHTML = `<div class="msg msg-err">Erro no radar: ${esc(err.message)}</div>`;
  }
};

// === GOVERNANÇA: CÓDIGO DE CONDUTA, AGENTES & AUDITORIA ===
function renderCodigoConduta() {
  const box = document.getElementById('codigoCondutaList');
  if (!box) return;
  if (!codigoCondutaCache.length) { box.innerHTML = '<p class="item-sub">Nenhuma cláusula cadastrada ainda.</p>'; return; }
  box.innerHTML = codigoCondutaCache.map((c) => `
    <div class="list-item" style="align-items:flex-start;opacity:${c.ativa === false ? '0.55' : '1'}">
      <div>
        <div class="item-title">#${c.ordem} ${esc(c.titulo)} <span class="badge b-free">${esc(c.escopo)}</span> ${c.petrea ? '<span class="badge b-warn">Pétrea</span>' : ''} ${c.ativa === false ? '<span class="badge b-danger">Inativa</span>' : ''}</div>
        <div class="item-sub">${esc(c.clausula)}</div>
      </div>
      <div class="actions-row" style="flex-shrink:0">
        <button type="button" class="btn-info" onclick="openEditClause('${c.id}')">Editar</button>
        <button type="button" class="btn-danger" onclick="deleteClause('${c.id}', ${c.petrea ? 'true' : 'false'})">Excluir</button>
      </div>
    </div>`).join('');
}

window.openEditClause = (id) => {
  const c = codigoCondutaCache.find((x) => x.id === id);
  if (!c) return;
  document.getElementById('clauseModalTitle').textContent = `Editar Cláusula #${c.ordem}`;
  document.getElementById('clId').value = c.id;
  document.getElementById('clOrdem').value = c.ordem;
  document.getElementById('clEscopo').value = c.escopo || 'GLOBAL';
  document.getElementById('clTitulo').value = c.titulo || '';
  document.getElementById('clTexto').value = c.clausula || '';
  document.getElementById('clPetrea').checked = Boolean(c.petrea);
  document.getElementById('clAtiva').checked = c.ativa !== false;
  document.getElementById('clMsg').textContent = '';
  document.getElementById('clauseModal').classList.remove('hidden');
};

window.deleteClause = async (id, isPetrea) => {
  const aviso = isPetrea ? 'ATENÇÃO: Cláusula Pétrea. Tem certeza absoluta que deseja excluí-la?' : 'Excluir esta cláusula?';
  if (!confirm(aviso)) return;
  const { error } = await db.from('codigo_conduta').delete().eq('id', id);
  if (error) alert(`Erro: ${error.message}`);
  else initSession();
};

function renderAgentesConfig() {
  const box = document.getElementById('agentesConfigList');
  if (!box) return;
  const list = agentesCache.length ? agentesCache : AGENT_FALLBACKS;
  box.innerHTML = list.map((a) => {
    const vc = a.visual_config || {};
    const vz = a.voz_config || {};
    const prim = safeColor(vc.cor_primaria, '#0ea5e9');
    const glow = safeColor(vc.cor_glow, '#38bdf8');
    return `
      <div class="list-item" style="border-left:4px solid ${prim};padding-left:9px">
        <div>
          <div class="item-title"><span class="swatch" style="background:${prim}"></span><span class="swatch" style="background:${glow}"></span>${esc(a.nome)} <span class="badge b-free">Gatilho: "${esc(a.palavra_ativacao || a.slug)}"</span></div>
          <div class="item-sub">${esc(a.acronimo)}<br>Anim: ${esc(vc.animacao || 'pulse_ring')} · Voz: ${esc(vz.tom || 'padrão')} (${vz.velocidade || 1}x)</div>
        </div>
        <button type="button" class="btn-info" onclick="openEditAgent('${esc(a.slug)}')">Configurar</button>
      </div>`;
  }).join('');
}

window.openEditAgent = (slug) => {
  const a = agentesCache.find((x) => x.slug === slug);
  if (!a) return;
  const vc = a.visual_config || {};
  const vz = a.voz_config || {};
  document.getElementById('agentModalTitle').textContent = `Configurar ${a.nome}`;
  document.getElementById('agSlug').value = a.slug;
  document.getElementById('agPalavra').value = a.palavra_ativacao || a.slug;
  document.getElementById('agAnim').value = vc.animacao || 'pulse_ring';
  document.getElementById('agCorPrim').value = safeColor(vc.cor_primaria, '#0ea5e9');
  document.getElementById('agCorGlow').value = safeColor(vc.cor_glow, '#38bdf8');
  document.getElementById('agAvatar2d').value = vc.avatar_2d_url || '';
  document.getElementById('agAvatar3d').value = vc.avatar_3d_url || '';
  document.getElementById('agVozTom').value = vz.tom || '';
  document.getElementById('agVozVel').value = vz.velocidade ?? 1.0;
  document.getElementById('agChimeUrl').value = vz.chime_url || '';
  document.getElementById('agDominio').value = a.dominio || '';
  document.getElementById('agPrompt').value = a.system_prompt || '';
  document.getElementById('agMsg').textContent = '';
  document.getElementById('agentModal').classList.remove('hidden');
};

function renderAuditoriaList() {
  const box = document.getElementById('auditoriaList');
  if (!box) return;
  const fModo = document.getElementById('audFilterModo')?.value || '';
  const fAg = document.getElementById('audFilterAgente')?.value || '';
  const filtered = auditoriaCache.filter((r) => (!fModo || r.modo === fModo) && (!fAg || r.agente_principal === fAg));
  if (!filtered.length) { box.innerHTML = '<p class="item-sub">Nenhuma deliberação encontrada.</p>'; return; }

  const decBadge = { PENDENTE: 'b-warn', APROVADA: 'b-ok', REJEITADA: 'b-danger', MODIFICADA: 'b-free', INFORMATIVO: 'b-free' };
  box.innerHTML = filtered.slice(0, 30).map((r) => `
    <div class="list-item" style="flex-direction:column;align-items:stretch">
      <div class="item-title" style="justify-content:space-between">
        <span>
          <span class="badge ${r.modo === 'CONSELHO' ? 'b-warn' : 'b-free'}">${esc(r.agente_principal.toUpperCase())}</span>
          <span class="badge ${decBadge[r.decisao_humana] || 'b-free'}">${esc(r.decisao_humana || 'INFORMATIVO')}</span>
          ${r.pasta ? `<span class="badge b-free">📁 ${esc(r.pasta)}</span>` : ''}
        </span>
        <span class="item-sub" style="margin:0">${brDateTime(r.criado_em)} · ${esc(r.modelo_utilizado || '')}</span>
      </div>
      <div class="item-sub" style="color:var(--text);margin-top:4px"><strong>Você:</strong> ${esc((r.mensagem_usuario || '').slice(0, 180))}${(r.mensagem_usuario || '').length > 180 ? '...' : ''}</div>
      <div class="item-sub"><strong>Síntese:</strong> ${esc((r.resposta_sintese || '').slice(0, 260))}${(r.resposta_sintese || '').length > 260 ? '...' : ''}</div>
      ${r.nota_humana ? `<div class="item-sub"><em>Sua nota:</em> ${esc(r.nota_humana)}</div>` : ''}
      ${r.modo === 'CONSELHO' && r.decisao_humana === 'PENDENTE' ? `<div class="vote-bar"><button type="button" class="btn-ok" onclick="registrarDecisaoHumana('${r.id}','APROVADA')">✓ Aprovar</button><button type="button" class="btn-warn" onclick="registrarDecisaoHumana('${r.id}','MODIFICADA')">✎ Modificar</button><button type="button" class="btn-danger" onclick="registrarDecisaoHumana('${r.id}','REJEITADA')">✕ Rejeitar</button></div>` : ''}
    </div>`).join('');
}

// === DIRETRIZES, PALETAS, COMUNICAÇÃO & PERMISSÕES ===
function renderDiretrizes(list) {
  const box = document.getElementById('diretrizesList');
  if (!box) return;
  if (!list.length) { box.innerHTML = '<p class="item-sub">Nenhuma diretriz ativa ainda.</p>'; return; }
  box.innerHTML = list.map((d) => `
    <div class="list-item">
      <div>
        <div class="item-title"><span class="badge b-free">${esc(d.fase)}</span> ${esc(d.chave)} ${d.valor_numerico !== null ? `(${d.valor_numerico})` : ''}</div>
        <div class="item-sub">${esc(d.regra_texto)}</div>
      </div>
      <button class="btn-danger" onclick="encerrarDiretriz('${d.id}')">Encerrar</button>
    </div>`).join('');
}

window.encerrarDiretriz = async (id) => {
  await db.from('diretrizes_jarvis').update({ ativa: false, vigencia_fim: todayISO() }).eq('id', id);
  initSession();
};

function syncThemeFormUI() {
  document.getElementById('uiTema').value = userPrefs.tema || 'jarvis-dark';
  document.getElementById('uiUsarAccent').checked = !!userPrefs.accent;
  if (userPrefs.accent) document.getElementById('uiAccent').value = userPrefs.accent;
  const c = userPrefs.custom || { bg: '#0f172a', surface: '#1e293b', accent: '#3b82f6' };
  document.getElementById('uiBg').value = c.bg;
  document.getElementById('uiSurface').value = c.surface;
  document.getElementById('uiCustomAccent').value = c.accent;
  const hh = document.getElementById('uiHideHints');
  if (hh) hh.checked = Boolean(userPrefs.hideHints);
  toggleThemeStudio();
  renderSavedPresets();
}

function toggleThemeStudio() {
  const isCustom = document.getElementById('uiTema').value === 'custom';
  document.getElementById('customColorsWrap').classList.toggle('hidden', !isCustom);
  document.getElementById('accentSimpleWrap').classList.toggle('hidden', isCustom);
}

function previewLiveTheme() {
  const isCustom = document.getElementById('uiTema').value === 'custom';
  applyTheme({
    ...userPrefs,
    tema: document.getElementById('uiTema').value,
    accent: !isCustom && document.getElementById('uiUsarAccent').checked ? document.getElementById('uiAccent').value : '',
    custom: { bg: document.getElementById('uiBg').value, surface: document.getElementById('uiSurface').value, accent: document.getElementById('uiCustomAccent').value },
    hideHints: document.getElementById('uiHideHints')?.checked === true
  });
}

function renderSavedPresets() {
  const box = document.getElementById('presetsSavedList');
  if (!box) return;
  const list = userPrefs.presets || [];
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="item-sub" style="margin-bottom:5px">Suas paletas salvas:</div>' +
    list.map((p, idx) => `
      <div class="list-item">
        <div class="item-title"><span class="swatch" style="background:${esc(p.bg)}"></span><span class="swatch" style="background:${esc(p.surface)}"></span><span class="swatch" style="background:${esc(p.accent)}"></span>${esc(p.nome)}</div>
        <div class="actions-row"><button type="button" class="btn-ok" onclick="aplicarPreset(${idx})">Usar</button><button type="button" class="btn-danger" onclick="excluirPreset(${idx})">Excluir</button></div>
      </div>`).join('');
}

async function persistUserPrefs(msgText) {
  if (!currentProfile) return;
  applyTheme(userPrefs);
  const { error } = await db.from('usuarios').update({ preferencias_ui: userPrefs }).eq('id', currentProfile.id);
  if (error) showMsg('tMsg', `Erro: ${error.message}`, false);
  else showMsg('tMsg', msgText || 'Aparência salva no seu perfil!');
}

window.aplicarPreset = async (idx) => {
  const p = userPrefs.presets?.[idx];
  if (!p) return;
  userPrefs.tema = 'custom';
  userPrefs.custom = { bg: p.bg, surface: p.surface, accent: p.accent };
  syncThemeFormUI();
  await persistUserPrefs(`Paleta "${p.nome}" aplicada!`);
};

window.excluirPreset = async (idx) => {
  userPrefs.presets = (userPrefs.presets || []).filter((_, i) => i !== idx);
  renderSavedPresets();
  await persistUserPrefs('Paleta removida.');
};

function renderPermissoes(users) {
  const box = document.getElementById('permissoesList');
  if (!box) return;
  if (!users.length) { box.innerHTML = '<p class="item-sub">Nenhum usuário encontrado.</p>'; return; }
  const mods = [['jarvis', 'J.A.R.V.I.S.'], ['investimentos', 'Investimentos'], ['ratchet', 'R.A.T.C.H.E.T.'], ['athena', 'A.T.H.E.N.A.'], ['alfred', 'A.L.F.R.E.D.'], ['poseidon', 'P.O.S.E.I.D.O.N.']];
  box.innerHTML = users.map((u) => {
    const p = u.permissoes_modulos || { jarvis: true, investimentos: true, ratchet: true, athena: true, alfred: true, poseidon: true };
    return `
      <div class="list-item" style="flex-direction:column;align-items:stretch">
        <div class="item-title">${esc(u.nome)} <span class="badge b-free">${esc(u.email || '')}</span></div>
        <div class="actions-row" style="justify-content:flex-start;margin-top:5px">
          ${mods.map(([k, lbl]) => `<label class="chip" style="margin:0;cursor:pointer;display:flex;align-items:center;gap:5px"><input type="checkbox" style="width:auto;margin:0" ${p[k] !== false ? 'checked' : ''} onchange="togglePerm('${u.id}','${k}',this.checked)" />${lbl}</label>`).join('')}
        </div>
      </div>`;
  }).join('');
}

window.togglePerm = async (userId, modKey, checked) => {
  const u = usuariosCache.find((x) => x.id === userId);
  if (!u) return;
  const next = { ...(u.permissoes_modulos || { jarvis: true, investimentos: true, ratchet: true, athena: true, alfred: true, poseidon: true }), [modKey]: checked };
  u.permissoes_modulos = next;
  const { error } = await db.from('usuarios').update({ permissoes_modulos: next }).eq('id', userId);
  if (error) return showMsg('permMsg', `Erro: ${error.message}`, false);
  if (currentProfile && currentProfile.id === userId) { currentProfile.permissoes_modulos = next; applyPermissionsUI(); }
  showMsg('permMsg', `Permissão de ${u.nome} atualizada!`);
};

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnStageMenu')?.addEventListener('click', () => {
    const panel = document.getElementById('stageMenuPanel');
    const btn = document.getElementById('btnStageMenu');
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    btn?.classList.toggle('open', willOpen);
    if (willOpen) renderStageSessions();
  });

  document.getElementById('btnNewSession')?.addEventListener('click', async () => {
    clearEditState();
    rotateSessionTag(activeAgent);
    await loadChatSessionHistory();
    renderStageSessions();
    closeStageMenu();
  });

  document.getElementById('chatFolderSelect')?.addEventListener('change', (e) => {
    activeFolder = e.target.value || 'Geral';
    localStorage.setItem('jarvis_active_folder', activeFolder);
  });

  document.getElementById('btnNewFolder')?.addEventListener('click', () => {
    const nome = prompt('Nome da nova pasta (cria subpasta igual no Google Drive):', '');
    if (!nome || !nome.trim()) return;
    const clean = nome.trim().slice(0, 80);
    const list = getAgentFolders(activeAgent);
    if (!list.includes(clean)) list.push(clean);
    localStorage.setItem(getFolderKey(activeAgent), JSON.stringify(list));
    activeFolder = clean;
    localStorage.setItem('jarvis_active_folder', activeFolder);
    renderFolderSelector();
  });

  document.getElementById('btnAttachAkashic')?.addEventListener('click', () => {
    document.getElementById('akashicFileInput')?.click();
  });

  document.getElementById('akashicFileInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await handleAkashicAttach(file);
  });

  document.getElementById('chatForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('chatInput');
    const msg = input.value.trim();
    if (!msg) return;
    input.value = '';
    window.VoiceHub?.requestNotifyPerm();

    if (pendingEditAuditId) {
      const delId = pendingEditAuditId;
      clearEditState();
      await db.from('auditoria_conselho').delete().eq('id', delId);
      auditoriaCache = auditoriaCache.filter((r) => r.id !== delId);
      renderAuditoriaList();
      renderStageSessions();
      await loadChatSessionHistory();
    }
    await sendChatMessage(msg, { originChannel: 'text' });
  });

  document.getElementById('radarForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnRadarRun');
    const resBox = document.getElementById('radarResult');
    const item = {
      dominio: document.getElementById('rDominio').value,
      alcance: document.getElementById('rAlcance').value,
      titulo: document.getElementById('rTitulo').value.trim(),
      alvo_ou_orcamento: document.getElementById('rAlvo').value.trim() || null,
      premissas: document.getElementById('rPremissas').value.trim() || null
    };
    btn.disabled = true;
    btn.textContent = 'Analisando...';
    resBox.innerHTML = '<div class="bubble ai"><em>Cruzando indicadores do BCB com suas diretrizes...</em></div>';
    try {
      const res = await callJarvisBrain({ acao: 'radar_oportunidade', item });
      resBox.innerHTML = `<div class="bubble ai">${formatAiText(res.resposta)}${renderSourcesHtml(res.fontes)}</div>`;
    } catch (err) {
      resBox.innerHTML = `<div class="msg msg-err">Erro no radar: ${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Varrer Mercado Agora';
    }
  });

  document.getElementById('btnNewClause')?.addEventListener('click', () => {
    const maxOrd = codigoCondutaCache.reduce((m, c) => Math.max(m, Number(c.ordem || 0)), 0);
    document.getElementById('clauseModalTitle').textContent = 'Nova Cláusula do Código';
    document.getElementById('clId').value = '';
    document.getElementById('clOrdem').value = maxOrd + 1;
    document.getElementById('clEscopo').value = 'GLOBAL';
    document.getElementById('clTitulo').value = '';
    document.getElementById('clTexto').value = '';
    document.getElementById('clPetrea').checked = false;
    document.getElementById('clAtiva').checked = true;
    document.getElementById('clMsg').textContent = '';
    document.getElementById('clauseModal').classList.remove('hidden');
  });

  document.getElementById('clauseForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('clId').value;
    const payload = {
      ordem: parseInt(document.getElementById('clOrdem').value || '10', 10),
      escopo: document.getElementById('clEscopo').value,
      titulo: document.getElementById('clTitulo').value.trim(),
      clausula: document.getElementById('clTexto').value.trim(),
      petrea: document.getElementById('clPetrea').checked,
      ativa: document.getElementById('clAtiva').checked,
      atualizado_em: new Date().toISOString()
    };
    const { error } = id
      ? await db.from('codigo_conduta').update(payload).eq('id', id)
      : await db.from('codigo_conduta').insert(payload);
    if (error) showMsg('clMsg', `Erro: ${error.message}`, false);
    else { closeModal('clauseModal'); initSession(); }
  });

  document.getElementById('agentConfigForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const slug = document.getElementById('agSlug').value;
    const payload = {
      palavra_ativacao: document.getElementById('agPalavra').value.trim().toLowerCase(),
      dominio: document.getElementById('agDominio').value.trim(),
      system_prompt: document.getElementById('agPrompt').value.trim(),
      visual_config: {
        cor_primaria: document.getElementById('agCorPrim').value,
        cor_glow: document.getElementById('agCorGlow').value,
        animacao: document.getElementById('agAnim').value,
        avatar_2d_url: document.getElementById('agAvatar2d').value.trim(),
        avatar_3d_url: document.getElementById('agAvatar3d').value.trim()
      },
      voz_config: {
        tom: document.getElementById('agVozTom').value.trim(),
        velocidade: parseFloat(document.getElementById('agVozVel').value || '1.0'),
        chime_url: document.getElementById('agChimeUrl').value.trim()
      },
      atualizado_em: new Date().toISOString()
    };
    const { error } = await db.from('agentes_conselho').update(payload).eq('slug', slug);
    if (error) showMsg('agMsg', `Erro: ${error.message}`, false);
    else { closeModal('agentModal'); initSession(); }
  });

  document.getElementById('audFilterModo')?.addEventListener('change', renderAuditoriaList);
  document.getElementById('audFilterAgente')?.addEventListener('change', renderAuditoriaList);

  document.getElementById('diretrizForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const numVal = document.getElementById('dNum').value;
    const { error } = await db.from('diretrizes_jarvis').insert({
      fase: document.getElementById('dFase').value,
      chave: document.getElementById('dChave').value.trim().toUpperCase(),
      valor_numerico: numVal ? parseFloat(numVal) : null,
      regra_texto: document.getElementById('dTexto').value.trim()
    });
    if (error) showMsg('dMsg', `Erro: ${error.message}`, false);
    else { showMsg('dMsg', 'Diretriz ativada!'); e.target.reset(); initSession(); }
  });

  document.getElementById('uiTema')?.addEventListener('change', () => { toggleThemeStudio(); previewLiveTheme(); });
  ['uiBg', 'uiSurface', 'uiCustomAccent', 'uiAccent', 'uiUsarAccent', 'uiHideHints'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', previewLiveTheme);
  });

  document.getElementById('btnSavePreset')?.addEventListener('click', async () => {
    const nome = document.getElementById('uiPresetName').value.trim();
    if (!nome) return showMsg('tMsg', 'Dê um nome para guardar a paleta.', false);
    const novo = { nome, bg: document.getElementById('uiBg').value, surface: document.getElementById('uiSurface').value, accent: document.getElementById('uiCustomAccent').value };
    userPrefs.presets = [...(userPrefs.presets || []).filter((p) => p.nome.toLowerCase() !== nome.toLowerCase()), novo];
    userPrefs.tema = 'custom';
    userPrefs.custom = { bg: novo.bg, surface: novo.surface, accent: novo.accent };
    document.getElementById('uiPresetName').value = '';
    renderSavedPresets();
    await persistUserPrefs(`Paleta "${nome}" guardada e aplicada!`);
  });

  document.getElementById('temaForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const isCustom = document.getElementById('uiTema').value === 'custom';
    userPrefs = {
      ...userPrefs,
      tema: document.getElementById('uiTema').value,
      accent: !isCustom && document.getElementById('uiUsarAccent').checked ? document.getElementById('uiAccent').value : '',
      custom: { bg: document.getElementById('uiBg').value, surface: document.getElementById('uiSurface').value, accent: document.getElementById('uiCustomAccent').value },
      hideHints: document.getElementById('uiHideHints')?.checked === true
    };
    await persistUserPrefs('Aparência salva no seu perfil!');
  });

  document.getElementById('perfilForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentProfile) return;
    const { error } = await db.from('usuarios').update({
      tom_ia: document.getElementById('pTom').value.trim(),
      foco_alertas: document.getElementById('pFoco').value.trim()
    }).eq('id', currentProfile.id);
    if (error) showMsg('pMsg', `Erro: ${error.message}`, false);
    else showMsg('pMsg', 'Perfil de comunicação atualizado!');
  });
});
// === SUPABASE REALTIME NO CHAT & ABERTURA DIRETA DE INICIATIVAS (TEXTO / VOZ) ===
let councilRealtimeBound = false;

window.openProactiveConversation = async (agentSlug, sessTag, startVoice = false) => {
  const dest = agentSlug || 'athena';
  if (typeof switchTab === 'function') switchTab('jarvis');
  activeAgent = dest;
  localStorage.setItem('jarvis_active_agent', dest);
  if (sessTag) localStorage.setItem(`jarvis_sess_${dest}`, sessTag);
  renderAgentHub();
  await loadChatSessionHistory();
  renderStageSessions();
  if (startVoice) {
    setTimeout(() => window.VoiceHub?.toggleMic?.(), 450);
  }
};

function bindCouncilRealtime() {
  if (councilRealtimeBound || typeof db === 'undefined' || !currentProfile?.id) return;
  councilRealtimeBound = true;
  db.channel(`council_chat_live_${currentProfile.id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'auditoria_conselho', filter: `usuario_id=eq.${currentProfile.id}` },
      (payload) => {
        const row = payload.new;
        if (!row || !row.id) return;
        if (!auditoriaCache.some((r) => r.id === row.id)) {
          auditoriaCache.unshift(row);
          renderStageSessions();
          renderAuditoriaList();
        }
        const curSess = getSessionTag(activeAgent);
        if (row.agente_principal === activeAgent && row.sessao_tag === curSess) {
          const box = document.getElementById('chatHistory');
          if (box && !box.querySelector(`[data-audit-id="${row.id}"].ai`)) {
            box.querySelectorAll('.chat-thinking-line').forEach((el) => el.remove());
            const aiText = String(row.resposta_sintese || '');
            if (row.iniciativa_ia) {
              ensureChatDatePill(box, row.criado_em);
              const tagEl = document.createElement('div');
              tagEl.className = 'chat-init-tag';
              tagEl.textContent = `⚡ ${String(row.mensagem_usuario || '')}`;
              box.appendChild(tagEl);
            }
            if (aiText) {
              appendChat(
                'ai',
                formatAiText(aiText) + buildArtifactBarHtml(aiText),
                { role: 'ai', auditId: row.id, agentSlug: row.agente_principal, text: aiText, userText: row.iniciativa_ia ? '' : String(row.mensagem_usuario || '') },
                row.criado_em
              );
            }
          }
        }
      }
    )
    .subscribe();
}

document.addEventListener('click', () => {
  document.querySelectorAll('.wa-actions-popover.open').forEach((p) => p.classList.remove('open'));
});

setInterval(() => {
  if (!councilRealtimeBound && typeof currentProfile !== 'undefined' && currentProfile?.id) {
    bindCouncilRealtime();
    const sp = new URLSearchParams(window.location.search);
    const openAg = sp.get('open_agent');
    const openSess = sp.get('open_sess');
    if (openAg) {
      const openVoice = sp.get('open_voice') === '1';
      history.replaceState({}, '', './index.html');
      window.openProactiveConversation(openAg, openSess, openVoice);
    }
  }
}, 1200);
