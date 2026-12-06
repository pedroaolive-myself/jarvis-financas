// === COUNCIL OS V4.0 — PACOTE 3: SININHO 🔔, CHAT ESTILO WHATSAPP, VISÃO MULTIMODAL & GOVERNANÇA ===
window.CouncilUIV3 = (() => {
  let notifCache = [];
  let notifRealtimeBound = false;
  let pendingVisionImage = null; // { base64, mime, dataUrl, name }
  let searchMatches = [];
  let searchIdx = -1;
  let isMutatingChat = false;
  let chatObserver = null;
  let messageDateMap = new Map();

  function _esc(s) {
    return typeof esc === 'function'
      ? esc(s)
      : String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function todayBelemISO() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
  }

  function formatDatePillLabel(isoDate) {
    if (!isoDate) return '';
    const hoje = todayBelemISO();
    const ontem = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' })
      .format(new Date(Date.now() - 86400000));
    if (isoDate === hoje) return 'Hoje';
    if (isoDate === ontem) return 'Ontem';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  // === 1. ESTILOS V3 (MODO CLARO E ESCURO, CHAT WHATSAPP, SININHO & MINI-PLAYER) ===
  function injectStyles() {
    if (document.getElementById('councilUiV3Css')) return;
    const st = document.createElement('style');
    st.id = 'councilUiV3Css';
    st.textContent = `
      /* Sininho no cabeçalho */
      .notif-bell-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 1px solid var(--border, rgba(148,163,184,.3));
        background: var(--card, rgba(255,255,255,.06));
        color: var(--text, #e2e8f0);
        cursor: pointer;
        font-size: 1rem;
        padding: 0;
      }
      .notif-bell-badge {
        position: absolute;
        top: -4px;
        right: -4px;
        min-width: 17px;
        height: 17px;
        padding: 0 4px;
        border-radius: 999px;
        background: #ef4444;
        color: #fff;
        font-size: .68rem;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 8px rgba(239,68,68,.55);
      }
      .notif-bell-badge.hidden { display: none !important; }

      /* Pílula de data estilo WhatsApp */
      .wa-date-pill {
        display: flex;
        justify-content: center;
        margin: 12px 0 6px;
        pointer-events: none;
      }
      .wa-date-pill span {
        background: var(--card, rgba(30,41,59,.88));
        border: 1px solid var(--border, rgba(148,163,184,.25));
        color: var(--muted, #94a3b8);
        font-size: .73rem;
        font-weight: 600;
        padding: 3px 12px;
        border-radius: 999px;
        letter-spacing: .02em;
      }

      /* Menu recolhível ⋮ em cada balão */
      .wa-actions-wrap {
        position: relative;
        display: flex;
        justify-content: flex-end;
        align-items: center;
        margin-top: 4px;
      }
      .wa-dots-btn {
        background: transparent !important;
        border: 1px solid transparent !important;
        color: var(--muted, #94a3b8) !important;
        width: 28px;
        height: 24px;
        border-radius: 8px;
        cursor: pointer;
        font-size: 1rem;
        line-height: 1;
        padding: 0 !important;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .wa-dots-btn:hover {
        background: rgba(148,163,184,.16) !important;
        color: var(--text, #fff) !important;
      }
      .wa-chat-card-clean {
        background: transparent !important;
      }
     .wa-chat-stage {
        background: transparent !important;
        border: none !important;
        box-shadow: none !important;
        scrollbar-width: thin;
        scrollbar-color: rgba(148,163,184,.28) transparent;
      }
      .wa-chat-stage::-webkit-scrollbar,
      .wa-composer-row textarea::-webkit-scrollbar {
        width: 5px;
      }
      .wa-chat-stage::-webkit-scrollbar-track,
      .wa-composer-row textarea::-webkit-scrollbar-track {
        background: transparent !important;
      }
      .wa-chat-stage::-webkit-scrollbar-thumb,
      .wa-composer-row textarea::-webkit-scrollbar-thumb {
        background: rgba(148,163,184,.28);
        border-radius: 999px;
      }
      .wa-chat-stage::-webkit-scrollbar-thumb:hover,
      .wa-composer-row textarea::-webkit-scrollbar-thumb:hover {
        background: rgba(148,163,184,.5);
      }
      .wa-chat-stage::-webkit-scrollbar-button,
      .wa-composer-row textarea::-webkit-scrollbar-button {
        display: none;
        width: 0;
        height: 0;
      }
      .wa-composer-row textarea {
        scrollbar-width: thin;
        scrollbar-color: rgba(148,163,184,.28) transparent;
      }
      .wa-actions-popover {
        position: absolute;
        left: 0;
        right: auto;
        bottom: 28px;
        z-index: 120;
        background: #141821;
        border: 1px solid rgba(148,163,184,.35);
        border-radius: 10px;
        padding: 5px;
        display: none;
        flex-direction: column;
        gap: 4px;
        min-width: 158px;
        box-shadow: 0 10px 28px rgba(0,0,0,.65);
      }
      .wa-actions-popover.open-right { left: 0; right: auto; }
      .wa-actions-popover.open-left { right: 0; left: auto; }
      .wa-actions-popover.open-down { top: 28px; bottom: auto; }
      .wa-actions-popover.open { display: flex !important; }
      .wa-actions-popover button {
        width: 100% !important;
        justify-content: flex-start !important;
        text-align: left !important;
        font-size: .8rem !important;
        padding: 6px 10px !important;
        border-radius: 7px !important;
        margin: 0 !important;
      }

      /* Barra fina de pesquisa no chat */
      .wa-search-bar {
        display: none;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        margin: 6px 0;
        border-radius: 10px;
        background: var(--card, rgba(15,23,42,.9));
        border: 1px solid var(--border, rgba(148,163,184,.3));
      }
      .wa-search-bar.open { display: flex !important; }
      .wa-search-bar input {
        flex: 1;
        min-width: 0;
        padding: 6px 8px;
        font-size: .84rem;
      }
      .wa-search-hit {
        outline: 2px solid #f59e0b !important;
        box-shadow: 0 0 12px rgba(245,158,11,.35) !important;
      }

      /* Barra inferior compacta estilo WhatsApp (Texto + Mic + Seta) */
      .wa-composer-row {
        display: flex !important;
        align-items: flex-end !important;
        gap: 8px !important;
        width: 100% !important;
        margin-top: 8px !important;
      }
      .wa-composer-row textarea {
        flex: 1 !important;
        min-width: 0 !important;
        min-height: 42px !important;
        max-height: 150px !important;
        resize: vertical !important;
        margin: 0 !important;
        padding: 9px 12px !important;
        border-radius: 18px !important;
        line-height: 1.35 !important;
        background: #272b33 !important;
        color: #f1f5f9 !important;
        border: 1px solid #3f4552 !important;
      }
      .wa-composer-row textarea::placeholder {
        color: #9ca3af !important;
      }
      .wa-circle-btn {
        width: 42px !important;
        height: 42px !important;
        min-width: 42px !important;
        max-width: 42px !important;
        border-radius: 50% !important;
        padding: 0 !important;
        margin: 0 !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        flex-shrink: 0 !important;
        cursor: pointer;
      }
      /* Mantém Mic e Seta sempre compactos mesmo quando scripts legados trocam textContent */
      .wa-mic-compact {
        font-size: 0 !important;
      }
      .wa-mic-compact::before {
        content: '🎙️';
        font-size: 17px;
        line-height: 1;
      }
      .wa-mic-compact.mic-active::before {
        content: '⏹️';
      }
      .wa-send-compact {
        font-size: 0 !important;
        width: 42px !important;
      }
      .wa-send-compact::after {
        content: '➤';
        font-size: 17px;
        line-height: 1;
        margin-left: 2px;
      }

      /* Preview de foto multimodal pronta para a IA */
      .wa-vision-preview {
        display: none;
        align-items: center;
        gap: 8px;
        margin-top: 6px;
        padding: 6px 10px;
        border-radius: 10px;
        background: rgba(16,185,129,.12);
        border: 1px solid rgba(16,185,129,.35);
        font-size: .78rem;
      }
      .wa-vision-preview.open { display: flex !important; }
      .wa-vision-preview img {
        width: 38px;
        height: 38px;
        object-fit: cover;
        border-radius: 6px;
      }

      /* Mini-player flutuante de voz */
      #waVoiceMiniPlayer {
        position: fixed;
        bottom: 72px;
        right: 14px;
        z-index: 9500;
        display: none;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        border-radius: 999px;
        background: var(--card, #0f172a);
        border: 1px solid rgba(56,189,248,.45);
        box-shadow: 0 8px 24px rgba(0,0,0,.45);
        font-size: .8rem;
      }
      #waVoiceMiniPlayer.open { display: flex !important; }
    `;
    document.head.appendChild(st);
  }

  // === 2. SININHO DE NOTIFICAÇÕES (🔔) NO CABEÇALHO ===
  function mountNotificationBell() {
    if (document.getElementById('btnNotifBell')) return;
    const sairBtn = Array.from(document.querySelectorAll('header button, .topbar button, button'))
      .find((b) => /^\s*sair\s*$/i.test(b.textContent || ''));
    const container = sairBtn?.parentElement;
    if (!container) return;

    const btn = document.createElement('button');
    btn.id = 'btnNotifBell';
    btn.type = 'button';
    btn.className = 'notif-bell-btn';
    btn.title = 'Central de Notificações do Conselho';
    btn.innerHTML = `🔔<span id="notifBellBadge" class="notif-bell-badge hidden">0</span>`;
    btn.addEventListener('click', openNotificationsModal);

    container.insertBefore(btn, container.firstChild);
  }

  async function loadNotifications() {
    if (typeof db === 'undefined' || typeof currentProfile === 'undefined' || !currentProfile?.id) return;
    const { data, error } = await db
      .from('notificacoes_usuario')
      .select('*')
      .eq('usuario_id', currentProfile.id)
      .order('criado_em', { ascending: false })
      .limit(35);

    if (error) return;
    notifCache = data || [];
    updateBellBadge();
    subscribeNotificationsRealtime();
  }

  function updateBellBadge() {
    const badge = document.getElementById('notifBellBadge');
    if (!badge) return;
    const unread = notifCache.filter((n) => !n.lida).length;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    badge.classList.toggle('hidden', unread === 0);
  }

  function subscribeNotificationsRealtime() {
    if (notifRealtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
    notifRealtimeBound = true;
    try {
      db.channel('council-notif-bell')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notificacoes_usuario' }, () => loadNotifications())
        .subscribe();
    } catch {}
  }

  function openNotificationsModal() {
    let modal = document.getElementById('councilNotifModal');
    if (modal) { modal.remove(); return; }

    modal = document.createElement('div');
    modal.id = 'councilNotifModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px';

    const listHtml = notifCache.length
      ? notifCache.map((n) => {
          const dt = n.criado_em
            ? new Date(n.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Belem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
            : '';
          const pColor = n.prioridade === 1 ? '#ef4444' : n.prioridade === 2 ? '#f59e0b' : '#38bdf8';
          return `
            <div class="list-item" style="cursor:pointer;border-left:3px solid ${pColor};opacity:${n.lida ? '0.68' : '1'}" onclick="CouncilUIV3.handleNotifClick('${n.id}','${_esc(n.link_aba || 'conselho')}','${_esc(n.agente_slug || '')}')">
              <div>
                <div class="item-title">${!n.lida ? '● ' : ''}${_esc(n.titulo)} <span class="badge">${_esc(String(n.agente_slug || 'conselho').toUpperCase())}</span></div>
                <div class="item-sub">${_esc(n.mensagem)}</div>
                <div class="item-sub" style="font-size:.7rem;margin-top:2px">${_esc(dt)} · ${_esc(n.esfera || 'GERAL')}</div>
              </div>
            </div>`;
        }).join('')
      : `<p class="item-sub" style="padding:12px 0">Nenhuma notificação recente para ${_esc(currentProfile?.nome || 'você')}. Alertas de 30 dias do Calendário de Vida, replanejamentos de rota e avisos das IAs aparecerão aqui.</p>`;

    modal.innerHTML = `
      <div class="card" style="max-width:500px;width:100%;max-height:86vh;overflow-y:auto;border:1px solid rgba(56,189,248,.45)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <h2>🔔 Central de Notificações</h2>
          <div class="actions-row">
            ${notifCache.some((n) => !n.lida) ? `<button type="button" class="btn-ghost" onclick="CouncilUIV3.markAllNotifsRead()">✓ Ler todas</button>` : ''}
            <button type="button" class="btn-ghost" onclick="document.getElementById('councilNotifModal').remove()">✕</button>
          </div>
        </div>
        <div style="margin-top:8px">${listHtml}</div>
      </div>`;

    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    document.body.appendChild(modal);
  }

  async function handleNotifClick(id, linkAba, agentSlug) {
    await db.from('notificacoes_usuario').update({ lida: true }).eq('id', id);
    document.getElementById('councilNotifModal')?.remove();
    await loadNotifications();

    const tabTarget = linkAba === 'conselho' ? 'jarvis' : linkAba;
    const navBtn = document.querySelector(`[data-tab="${tabTarget}"], [data-tab="${linkAba}"]`);
    if (navBtn) navBtn.click();
    if (agentSlug && typeof selectAgent === 'function') {
      setTimeout(() => selectAgent(agentSlug), 80);
    }
  }

  async function markAllNotifsRead() {
    if (!currentProfile?.id) return;
    await db.from('notificacoes_usuario').update({ lida: true }).eq('usuario_id', currentProfile.id).eq('lida', false);
    document.getElementById('councilNotifModal')?.remove();
    await loadNotifications();
  }

  // === 3. REDESIGN DO CHAT ESTILO WHATSAPP (COMPOSER, BUSCA 🔍, MENU ⋮ & DATAS) ===
  function compressImageForVision(file) {
    return new Promise((resolve) => {
      if (!file || !file.type?.startsWith('image/')) return resolve(null);
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 1024;
          const scale = Math.max(img.width, img.height) > maxSide
            ? maxSide / Math.max(img.width, img.height)
            : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ base64, mime: 'image/jpeg', dataUrl, name: file.name || 'imagem.jpg' });
        };
        img.onerror = () => resolve(null);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  function updateVisionPreviewUI() {
    const bar = document.getElementById('waVisionPreviewBar');
    if (!bar) return;
    if (!pendingVisionImage) {
      bar.classList.remove('open');
      bar.innerHTML = '';
      return;
    }
    bar.classList.add('open');
    bar.innerHTML = `
      <img src="${pendingVisionImage.dataUrl}" alt="Anexo visual"/>
      <span style="flex:1">👁️ <strong>Visão Multimodal ativa:</strong> ${_esc(pendingVisionImage.name)} será analisada junto à sua próxima mensagem.</span>
      <button type="button" class="btn-ghost" style="padding:2px 8px" onclick="CouncilUIV3.clearPendingImage()">✕</button>
    `;
  }

  function clearPendingImage() {
    pendingVisionImage = null;
    updateVisionPreviewUI();
  }

  // Wrapper não-destrutivo sobre callJarvisBrain para enviar a foto diretamente à visão do Gemini
  function hookMultimodalBrain() {
    if (typeof window.callJarvisBrain !== 'function' || window.callJarvisBrain.__v3Wrapped) return;
    const originalFn = window.callJarvisBrain;
    const wrapped = async function (body) {
      const isChatCall = !body?.acao || body.acao === 'consultar' || body.acao === 'conselho';
      if (body && pendingVisionImage && isChatCall) {
        body.imagem_base64 = pendingVisionImage.base64;
        body.imagem_mime = pendingVisionImage.mime;
        body.imagem_nome = pendingVisionImage.name;
        clearPendingImage();
      }
      return originalFn.apply(this, arguments);
    };
    wrapped.__v3Wrapped = true;
    window.callJarvisBrain = wrapped;
  }

  function upgradeChatLayout() {
    const micBtn = document.getElementById('btnMicVoice');
    if (!micBtn || document.getElementById('btnChatSearchToggle')) return;

    const toolbar = micBtn.parentElement;
    const chatCard = micBtn.closest('.card') || document.getElementById('tab-jarvis') || document.getElementById('tab-conselho');
    if (!chatCard || !toolbar) return;

    // 1. Lupa discreta 🔍 no lugar onde ficava o botão Voz na barra superior
    const searchBtn = document.createElement('button');
    searchBtn.id = 'btnChatSearchToggle';
    searchBtn.type = 'button';
    searchBtn.className = 'btn-ghost';
    searchBtn.title = 'Pesquisar nesta conversa';
    searchBtn.textContent = '🔍';
    searchBtn.style.padding = '6px 10px';
    searchBtn.addEventListener('click', toggleChatSearch);
    toolbar.insertBefore(searchBtn, micBtn);

    // 2. Botão discreto de câmera/foto multimodal 📷 na barra superior (também escuta o clipe existente)
    const camInput = document.createElement('input');
    camInput.id = 'waVisionFileInput';
    camInput.type = 'file';
    camInput.accept = 'image/*';
    camInput.style.display = 'none';
    camInput.addEventListener('change', async () => {
      const f = camInput.files?.[0];
      if (!f) return;
      pendingVisionImage = await compressImageForVision(f);
      updateVisionPreviewUI();
      camInput.value = '';
    });
    chatCard.appendChild(camInput);

    // Escuta também qualquer input de arquivo de imagem já existente no chat (clipe 📎)
    chatCard.querySelectorAll('input[type="file"]').forEach((inp) => {
      if (inp.id === 'waVisionFileInput' || inp.dataset.v3Hooked) return;
      inp.dataset.v3Hooked = '1';
      inp.addEventListener('change', async () => {
        const f = inp.files?.[0];
        if (f && f.type?.startsWith('image/')) {
          pendingVisionImage = await compressImageForVision(f);
          updateVisionPreviewUI();
        }
      });
    });

    const camBtn = document.createElement('button');
    camBtn.type = 'button';
    camBtn.className = 'btn-ghost';
    camBtn.title = 'Enviar foto para visão da IA (prato, exame, balança)';
    camBtn.textContent = '📷';
    camBtn.style.padding = '6px 9px';
    camBtn.addEventListener('click', () => camInput.click());
    toolbar.insertBefore(camBtn, searchBtn);

    // 3. Barra fina de pesquisa abaixo da barra superior
    const searchBar = document.createElement('div');
    searchBar.id = 'waChatSearchBar';
    searchBar.className = 'wa-search-bar';
    searchBar.innerHTML = `
      <input id="waChatSearchInput" type="search" placeholder="Pesquisar mensagens na conversa..."/>
      <span id="waChatSearchCount" class="item-sub" style="font-size:.75rem;white-space:nowrap">0/0</span>
      <button type="button" class="btn-ghost" style="padding:4px 8px" onclick="CouncilUIV3.stepSearch(-1)">▲</button>
      <button type="button" class="btn-ghost" style="padding:4px 8px" onclick="CouncilUIV3.stepSearch(1)">▼</button>
      <button type="button" class="btn-ghost" style="padding:4px 8px" onclick="CouncilUIV3.toggleChatSearch()">✕</button>
    `;
    toolbar.insertAdjacentElement('afterend', searchBar);
    searchBar.querySelector('#waChatSearchInput')?.addEventListener('input', (e) => runChatSearch(e.target.value));

    // 4. Barra inferior compacta: Textarea expansível + Mic circular + Seta ➤ (checkboxes mantidos abaixo)
    const textarea = chatCard.querySelector('textarea');
    const sendBtn = Array.from(chatCard.querySelectorAll('button')).find((b) => /enviar/i.test(b.textContent || '') || b.id === 'btnSendChat');

    if (textarea && sendBtn) {
      const previewBar = document.createElement('div');
      previewBar.id = 'waVisionPreviewBar';
      previewBar.className = 'wa-vision-preview';
      textarea.parentNode.insertBefore(previewBar, textarea);

      const row = document.createElement('div');
      row.className = 'wa-composer-row';
      textarea.parentNode.insertBefore(row, textarea);

      // Auto-expansão vertical suave do campo de texto
      textarea.rows = 1;
      textarea.addEventListener('input', () => {
        textarea.style.height = 'auto';
        textarea.style.height = `${Math.min(150, Math.max(42, textarea.scrollHeight))}px`;
      });

      micBtn.classList.add('wa-circle-btn', 'wa-mic-compact');
      micBtn.title = 'Falar por voz';

      sendBtn.classList.add('wa-circle-btn', 'wa-send-compact');
      sendBtn.title = 'Enviar mensagem';

      row.appendChild(textarea);
      row.appendChild(micBtn);
      row.appendChild(sendBtn);
    }

    // 5. Mini-player flutuante para controle de áudio (Pausar / Retomar / Parar)
    if (!document.getElementById('waVoiceMiniPlayer')) {
      const mp = document.createElement('div');
      mp.id = 'waVoiceMiniPlayer';
      mp.innerHTML = `
        <span>🔊 Áudio</span>
        <button type="button" id="waMpPause" class="btn-ghost" style="padding:3px 8px" onclick="CouncilUIV3.toggleMiniAudio()">⏸</button>
        <button type="button" class="btn-ghost" style="padding:3px 8px" onclick="CouncilUIV3.stopMiniAudio()">⏹</button>
      `;
      document.body.appendChild(mp);
    }

    // 6. Observador das mensagens para menu recolhível ⋮ e separadores de data
    bindChatBubbleObserver(chatCard);
  }

  function findChatMessagesContainer(chatCard) {
    return chatCard.querySelector('#chatBox, #chatMessages, #councilMessages, .chat-box, .chat-messages')
      || Array.from(chatCard.children).find((el) => el.querySelectorAll && el.querySelectorAll('button').length >= 2 && !el.querySelector('textarea'));
  }

  async function refreshMessageDateMap() {
    if (typeof db === 'undefined' || typeof activeAgent === 'undefined') return;
    try {
      const { data } = await db
        .from('mensagens_conselho')
        .select('conteudo, criado_em')
        .order('criado_em', { ascending: false })
        .limit(120);
      if (Array.isArray(data)) {
        data.forEach((m) => {
          const key = String(m.conteudo || '').trim().slice(0, 48);
          if (key && m.criado_em) {
            const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date(m.criado_em));
            messageDateMap.set(key, iso);
          }
        });
      }
    } catch {}
  }

 function decorateChatMessages(chatCard) {
    if (isMutatingChat) return;
    const container = findChatMessagesContainer(chatCard);
    if (!container) return;
    chatCard.classList.add('wa-chat-card-clean');
    container.classList.add('wa-chat-stage');

    isMutatingChat = true;
    try {
      // A. Recolhe barras de ações (Copiar, Editar, Ouvir, Compartilhar, Tentar novamente) no menu ⋮
      const allActionGroups = Array.from(container.querySelectorAll('div')).filter((div) => {
        if (div.dataset.waMenuDone || div.classList.contains('wa-actions-popover') || div.classList.contains('wa-actions-wrap')) return false;
        const btns = Array.from(div.children).filter((c) => c.tagName === 'BUTTON');
        if (btns.length < 2 || btns.length > 6) return false;
        return btns.some((b) => /copiar|editar|ouvir|compartilhar|tentar novamente/i.test(b.textContent || ''));
      });

      allActionGroups.forEach((group) => {
        group.dataset.waMenuDone = '1';
        const wrap = document.createElement('div');
        wrap.className = 'wa-actions-wrap';

        const dots = document.createElement('button');
        dots.type = 'button';
        dots.className = 'wa-dots-btn';
        dots.title = 'Ações da mensagem';
        dots.textContent = '⋮';

        const pop = document.createElement('div');
        pop.className = 'wa-actions-popover';

        Array.from(group.children).forEach((child) => {
          if (child.tagName === 'BUTTON') {
            child.addEventListener('click', () => {
              pop.classList.remove('open');
              if (/ouvir/i.test(child.textContent || '')) {
                showMiniAudioPlayer();
              }
            });
            pop.appendChild(child);
          }
        });

        dots.addEventListener('click', (e) => {
          e.stopPropagation();
          const wasOpen = pop.classList.contains('open');
          document.querySelectorAll('.wa-actions-popover.open').forEach((p) => p.classList.remove('open'));
          if (!wasOpen) {
            const btnRect = dots.getBoundingClientRect();
            const boxRect = container.getBoundingClientRect();
            const isLeftHalf = (btnRect.left - boxRect.left) < (boxRect.width / 2);
            const nearTop = (btnRect.top - boxRect.top) < 170;
            pop.classList.toggle('open-right', isLeftHalf);
            pop.classList.toggle('open-left', !isLeftHalf);
            pop.classList.toggle('open-down', nearTop);
            pop.classList.add('open');
          }
        });

        wrap.appendChild(dots);
        wrap.appendChild(pop);
        group.replaceWith(wrap);
      });

      // B. Insere pílulas de data (Hoje / Ontem / DD/MM/AAAA) acima da 1ª mensagem de cada dia
      container.querySelectorAll('.wa-date-pill').forEach((p) => p.remove());
      let lastDateISO = null;
      const children = Array.from(container.children).filter((el) => el.nodeType === 1 && !el.classList.contains('wa-date-pill'));

      children.forEach((node) => {
        let iso = node.dataset.date || node.dataset.createdAt?.slice(0, 10) || null;
        if (!iso) {
          const txt = (node.innerText || '').trim();
          const mDate = txt.match(/\b(\d{2})\/(\d{2})(?:\/(\d{4}))?\b/);
          if (mDate) {
            const yr = mDate[3] || String(new Date().getFullYear());
            iso = `${yr}-${mDate[2]}-${mDate[1]}`;
          } else {
            const snippet = txt.slice(0, 48);
            for (const [k, v] of messageDateMap.entries()) {
              if (snippet && k && (snippet.includes(k.slice(0, 24)) || k.includes(snippet.slice(0, 24)))) {
                iso = v;
                break;
              }
            }
          }
        }
        if (iso && iso !== lastDateISO) {
          lastDateISO = iso;
          const pill = document.createElement('div');
          pill.className = 'wa-date-pill';
          pill.innerHTML = `<span>${_esc(formatDatePillLabel(iso))}</span>`;
          container.insertBefore(pill, node);
        }
      });
    } finally {
      isMutatingChat = false;
    }
  }

  function bindChatBubbleObserver(chatCard) {
    const container = findChatMessagesContainer(chatCard);
    if (!container || chatObserver) return;
    refreshMessageDateMap().then(() => decorateChatMessages(chatCard));

    chatObserver = new MutationObserver(() => {
      if (isMutatingChat) return;
      clearTimeout(bindChatBubbleObserver._t);
      bindChatBubbleObserver._t = setTimeout(() => {
        refreshMessageDateMap().then(() => decorateChatMessages(chatCard));
      }, 120);
    });
    chatObserver.observe(container, { childList: true, subtree: true });

    document.addEventListener('click', () => {
      document.querySelectorAll('.wa-actions-popover.open').forEach((p) => p.classList.remove('open'));
    });
  }

  // Pesquisa na conversa
  function toggleChatSearch() {
    const bar = document.getElementById('waChatSearchBar');
    if (!bar) return;
    const opening = !bar.classList.contains('open');
    bar.classList.toggle('open', opening);
    if (opening) {
      bar.querySelector('#waChatSearchInput')?.focus();
    } else {
      clearSearchHighlights();
      const inp = bar.querySelector('#waChatSearchInput');
      if (inp) inp.value = '';
    }
  }

  function clearSearchHighlights() {
    document.querySelectorAll('.wa-search-hit').forEach((el) => el.classList.remove('wa-search-hit'));
    searchMatches = [];
    searchIdx = -1;
    const cnt = document.getElementById('waChatSearchCount');
    if (cnt) cnt.textContent = '0/0';
  }

  function runChatSearch(query) {
    clearSearchHighlights();
    const q = String(query || '').trim().toLowerCase();
    if (q.length < 2) return;
    const micBtn = document.getElementById('btnMicVoice');
    const chatCard = micBtn?.closest('.card') || document.getElementById('tab-jarvis') || document.getElementById('tab-conselho');
    const container = chatCard ? findChatMessagesContainer(chatCard) : null;
    if (!container) return;

    searchMatches = Array.from(container.children).filter((el) =>
      !el.classList.contains('wa-date-pill') && (el.innerText || '').toLowerCase().includes(q)
    );
    if (searchMatches.length) {
      searchIdx = searchMatches.length - 1;
      focusSearchMatch();
    }
  }

  function focusSearchMatch() {
    document.querySelectorAll('.wa-search-hit').forEach((el) => el.classList.remove('wa-search-hit'));
    const cnt = document.getElementById('waChatSearchCount');
    if (!searchMatches.length || searchIdx < 0) {
      if (cnt) cnt.textContent = '0/0';
      return;
    }
    const target = searchMatches[searchIdx];
    target.classList.add('wa-search-hit');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (cnt) cnt.textContent = `${searchIdx + 1}/${searchMatches.length}`;
  }

  function stepSearch(delta) {
    if (!searchMatches.length) return;
    searchIdx = (searchIdx + delta + searchMatches.length) % searchMatches.length;
    focusSearchMatch();
  }

  // Mini-player de voz
  let miniPaused = false;
  function showMiniAudioPlayer() {
    miniPaused = false;
    const mp = document.getElementById('waVoiceMiniPlayer');
    const btn = document.getElementById('waMpPause');
    if (btn) btn.textContent = '⏸';
    mp?.classList.add('open');
  }
  async function toggleMiniAudio() {
    if (!window.VoiceHub) return;
    const btn = document.getElementById('waMpPause');
    if (!miniPaused) {
      window.VoiceHub.pause();
      miniPaused = true;
      if (btn) btn.textContent = '▶';
    } else {
      await window.VoiceHub.resume();
      miniPaused = false;
      if (btn) btn.textContent = '⏸';
    }
  }
  function stopMiniAudio() {
    window.VoiceHub?.stop?.();
    document.getElementById('waVoiceMiniPlayer')?.classList.remove('open');
  }

  // === 4. PAINEL DE GOVERNANÇA MULTI-DOMÍNIO NO MENU (#tab-menu) ===
  async function renderGovernancePanelInMenu() {
    const menuTab =
      document.getElementById('tab-permissoes') ||
      document.getElementById('tab-config') ||
      document.getElementById('tab-menu') ||
      Array.from(document.querySelectorAll('[id^="tab-"]'))
        .find((el) => /permiss[õo]es|titulares|auditoria/i.test(el.textContent || ''));
    if (!menuTab || typeof db === 'undefined' || !currentProfile?.id) return;

    let root = document.getElementById('councilGovernanceRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'councilGovernanceRoot';
      root.style.gridColumn = '1 / -1';
      menuTab.appendChild(root);
    }

    const [uRes, permRes, propRes, calRes] = await Promise.all([
      db.from('usuarios').select('id, nome').order('nome', { ascending: true }),
      db.from('permissoes_nucleo').select('*').or(`titular_usuario_id.eq.${currentProfile.id},convidado_usuario_id.eq.${currentProfile.id}`).order('solicitado_em', { ascending: false }),
      db.from('propostas_evolucao_sistema').select('*').order('criado_em', { ascending: false }).limit(12),
      db.from('calendario_vida_conselho').select('*').eq('usuario_id', currentProfile.id).neq('status', 'RECALCULADO_POR_EVENTO').order('data_alvo', { ascending: true }).limit(10)
    ]);

    const usersMap = new Map((uRes.data || []).map((u) => [u.id, u.nome || 'Usuário']));
    const perms = permRes.data || [];
    const props = propRes.data || [];
    const calItems = calRes.data || [];

    const permsHtml = perms.length
      ? perms.map((p) => {
          const isTitular = p.titular_usuario_id === currentProfile.id;
          const outroNome = usersMap.get(isTitular ? p.convidado_usuario_id : p.titular_usuario_id) || 'Membro';
          const flags = [
            p.ler_completo ? 'Leitura Completa' : p.ler_basico ? 'Resumo' : null,
            p.registrar_eventos ? 'Registrar' : null,
            p.receber_alertas_criticos ? 'Alertas Críticos' : null,
            p.modo_protecao_emocional ? 'Proteção Emocional' : null
          ].filter(Boolean).join(' · ');

          return `
            <div class="list-item">
              <div>
                <div class="item-title">
                  ${_esc(p.esfera)} · ${isTitular ? `Concedido a ${_esc(outroNome)}` : `Acesso aos dados de ${_esc(outroNome)}`}
                  <span class="badge ${p.status === 'VALIDADA' ? 'b-ok' : p.status === 'PENDENTE' ? 'b-warn' : 'b-danger'}">${_esc(p.status)}</span>
                </div>
                <div class="item-sub">${_esc(flags || 'Permissão básica')}</div>
              </div>
              <div class="actions-row">
                ${isTitular && p.status === 'PENDENTE' ? `<button type="button" class="btn-ok" onclick="CouncilUIV3.setPermStatus('${p.id}','VALIDADA')">✓ Validar</button>` : ''}
                ${isTitular && p.status !== 'REVOGADA' ? `<button type="button" class="btn-ghost" onclick="CouncilUIV3.setPermStatus('${p.id}','REVOGADA')">Revogar</button>` : ''}
              </div>
            </div>`;
        }).join('')
      : `<p class="item-sub">Seu núcleo está 100% soberano e isolado em todas as esferas (Saúde, Financeiro, Profissional e Acadêmico). Clique em "+ Conceder / Solicitar" para vincular outro membro.</p>`;

    const propsHtml = props.length
      ? props.map((pr) => `
          <div class="list-item">
            <div>
              <div class="item-title">${_esc(pr.titulo)} <span class="badge">${_esc(String(pr.agente_slug).toUpperCase())} · ${_esc(pr.esfera)}</span></div>
              <div class="item-sub">${_esc(pr.justificativa)}</div>
            </div>
            <div class="actions-row">
              ${pr.status === 'PROPOSTA' ? `
                <button type="button" class="btn-ok" onclick="CouncilUIV3.evalProposal('${pr.id}','APROVADA')">✓ Aprovar</button>
                <button type="button" class="btn-ghost" onclick="CouncilUIV3.evalProposal('${pr.id}','REJEITADA')">✕</button>
              ` : `<span class="badge b-ok">${_esc(pr.status)}</span>`}
            </div>
          </div>`).join('')
      : `<p class="item-sub">Nenhuma proposta pendente. Quando as IAs identificarem novas colunas, automações ou alertas de integridade (GitHub/Supabase), as recomendações aparecerão aqui.</p>`;

    const calHtml = calItems.length
      ? calItems.map((c) => `
          <div class="list-item">
            <div>
              <div class="item-title">${_esc(c.titulo)} <span class="badge">${_esc(c.esfera)} · ${_esc(c.horizonte)}</span></div>
              <div class="item-sub">Data-alvo: <strong>${String(c.data_alvo || '').split('-').reverse().join('/')}</strong> · Agente: ${_esc(String(c.agente_slug).toUpperCase())}</div>
            </div>
          </div>`).join('')
      : `<p class="item-sub">Nenhum marco futuro no Calendário de Vida multi-esferas ainda.</p>`;

    root.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;margin-top:12px">
        <div class="card" style="margin:0">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <h2>🛡️ Núcleos Multi-Domínio & Permissões</h2>
            <button type="button" class="btn-info" onclick="CouncilUIV3.openNewPermModal()">+ Conceder / Vincular</button>
          </div>
          <div style="margin-top:8px">${permsHtml}</div>
        </div>

        <div class="card" style="margin:0">
          <h2>🧬 Propostas de Evolução & Integridade (A.T.H.E.N.A.)</h2>
          <div style="margin-top:8px">${propsHtml}</div>
        </div>

        <div class="card" style="margin:0">
          <h2>🗓️ Calendário de Vida Consolidado (Todas as IAs)</h2>
          <div style="margin-top:8px">${calHtml}</div>
        </div>
      </div>`;
  }

  async function openNewPermModal() {
    const { data: users } = await db.from('usuarios').select('id, nome').neq('id', currentProfile.id);
    if (!users || !users.length) return alert('Nenhum outro usuário cadastrado nesta instância ainda.');

    const target = users.length === 1
      ? users[0]
      : users.find((u) => normStr(u.nome) === normStr(prompt(`Qual usuário deseja vincular? (${users.map((x) => x.nome).join(', ')})`)));
    if (!target) return;

    const esfera = (prompt('Qual esfera deseja compartilhar? (SAUDE, FINANCEIRO, PROFISSIONAL ou ACADEMICO):', 'SAUDE') || '').trim().toUpperCase();
    if (!['SAUDE', 'FINANCEIRO', 'PROFISSIONAL', 'ACADEMICO'].includes(esfera)) return alert('Esfera inválida.');

    const alertas = confirm(`Autorizar ${target.nome} a receber alertas críticos e relatórios desta esfera?`);
    const protEmocional = esfera === 'SAUDE' ? confirm('Ativar Modo de Proteção Emocional (oculta alarmes estressantes para você e encaminha alertas críticos ao responsável)?') : false;

    const { data: nuc } = await db.from('nucleos_conselho').select('id').eq('titular_usuario_id', currentProfile.id).single();
    if (!nuc?.id) return alert('Núcleo soberano não localizado.');

    const { error } = await db.from('permissoes_nucleo').upsert({
      nucleo_id: nuc.id,
      titular_usuario_id: currentProfile.id,
      convidado_usuario_id: target.id,
      esfera,
      status: 'VALIDADA',
      ler_basico: true,
      ler_completo: alertas,
      registrar_eventos: false,
      receber_alertas_criticos: alertas,
      receber_relatorios: alertas,
      modo_protecao_emocional: protEmocional,
      validado_em: new Date().toISOString()
    }, { onConflict: 'titular_usuario_id,convidado_usuario_id,esfera' });

    if (error) return alert(`Erro: ${error.message}`);
    renderGovernancePanelInMenu();
  }

  async function setPermStatus(id, status) {
    await db.from('permissoes_nucleo').update({
      status,
      validado_em: status === 'VALIDADA' ? new Date().toISOString() : null
    }).eq('id', id);
    renderGovernancePanelInMenu();
  }

  async function evalProposal(id, status) {
    await db.from('propostas_evolucao_sistema').update({
      status,
      avaliado_em: new Date().toISOString()
    }).eq('id', id);
    renderGovernancePanelInMenu();
  }

  // === INICIALIZAÇÃO SEGURA ===
  function bootstrap() {
    injectStyles();
    mountNotificationBell();
    upgradeChatLayout();
    hookMultimodalBrain();

    let checks = 0;
    const poll = setInterval(() => {
      checks++;
      mountNotificationBell();
      upgradeChatLayout();
      hookMultimodalBrain();
      if (typeof currentProfile !== 'undefined' && currentProfile?.id) {
        loadNotifications();
        renderGovernancePanelInMenu();
        clearInterval(poll);
      } else if (checks >= 35) {
        clearInterval(poll);
      }
    }, 350);
  }

  document.addEventListener('DOMContentLoaded', bootstrap);

  return {
    loadNotifications,
    openNotificationsModal,
    handleNotifClick,
    markAllNotifsRead,
    toggleChatSearch,
    stepSearch,
    clearPendingImage,
    toggleMiniAudio,
    stopMiniAudio,
    renderGovernancePanelInMenu,
    openNewPermModal,
    setPermStatus,
    evalProposal
  };
})();
// === COMPOSITOR COMPACTO DIRETO PELOS IDS (SEM MEXER NO INDEX.HTML) ===
(() => {
  if (!document.getElementById('fixComposerSimple')) {
    const st = document.createElement('style');
    st.id = 'fixComposerSimple';
    st.textContent = `
      .wa-composer-row { display:flex !important; align-items:flex-end !important; gap:8px !important; width:100% !important; margin:6px 0 8px !important; }
      .wa-composer-row #chatInput { flex:1 1 auto !important; min-width:0 !important; width:auto !important; min-height:44px !important; max-height:150px !important; margin:0 !important; padding:10px 14px !important; border-radius:20px !important; background:#272b33 !important; color:#f1f5f9 !important; border:1px solid #3f4552 !important; }
      .wa-composer-row #btnMicVoice, .wa-composer-row #btnChatSend { width:44px !important; height:44px !important; min-width:44px !important; max-width:44px !important; flex:0 0 44px !important; padding:0 !important; margin:0 !important; border-radius:50% !important; display:inline-flex !important; align-items:center !important; justify-content:center !important; font-size:1.05rem !important; }
      .wa-composer-row #btnMicVoice { background:#272b33 !important; color:#e2e8f0 !important; border:1px solid #3f4552 !important; }
      .wa-composer-row #btnMicVoice.mic-active { background:#dc2626 !important; border-color:#ef4444 !important; color:#fff !important; }
    `;
    document.head.appendChild(st);
  }

  function fixComposer() {
    const form = document.getElementById('chatForm');
    const input = document.getElementById('chatInput');
    const send = document.getElementById('btnChatSend');
    const mic = document.getElementById('btnMicVoice');
    if (!form || !input || !send) return;

    let row = form.querySelector('.wa-composer-row');
    if (!row) {
      row = document.createElement('div');
      row.className = 'wa-composer-row';
      input.parentNode.insertBefore(row, input);
    }
    if (input.parentNode !== row) row.appendChild(input);
    if (mic && mic.parentNode !== row) row.appendChild(mic);
    if (send.parentNode !== row) row.appendChild(send);

    if (mic && !mic.dataset.compactBound) {
      mic.dataset.compactBound = '1';
      const trimMic = () => {
        const want = mic.classList.contains('mic-active') ? '⏹️' : '🎙️';
        if (mic.textContent.trim() !== want) mic.textContent = want;
      };
      trimMic();
      new MutationObserver(trimMic).observe(mic, { childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    }
  }

  fixComposer();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fixComposer);
})();
