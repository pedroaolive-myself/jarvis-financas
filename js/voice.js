// === MÓDULO DE VOZ, ATENÇÃO (SARA), CHIMES E BALÃO DE TRANSFERÊNCIA ===
window.VoiceHub = (() => {
  const ATTENTION_MODES = ['LIVRE', 'FOCO', 'DORMINDO'];
  const ATTENTION_META = {
    LIVRE: { label: '🟢 Livre', title: 'Livre: voz e notificações liberadas conforme canal' },
    FOCO: { label: '🎯 Foco', title: 'Foco: suprime interrupções não urgentes' },
    DORMINDO: { label: '🌙 Dormindo', title: 'Veto R.A.T.C.H.E.T.: bloqueia voz e alertas sem urgência' }
  };

  let attentionMode = localStorage.getItem('jarvis_attention_mode') || 'LIVRE';
  let recognition = null;
  let isListening = false;
  let toastTimer = null;

  function updateAttentionUI() {
    const btn = document.getElementById('btnAttentionMode');
    if (!btn) return;
    const m = ATTENTION_META[attentionMode] || ATTENTION_META.LIVRE;
    btn.textContent = m.label;
    btn.title = m.title;
  }

  function cycleAttentionMode() {
    const idx = ATTENTION_MODES.indexOf(attentionMode);
    attentionMode = ATTENTION_MODES[(idx + 1) % ATTENTION_MODES.length];
    localStorage.setItem('jarvis_attention_mode', attentionMode);
    updateAttentionUI();
    showHandoffToast(
      'Protocolo de Atenção',
      ATTENTION_META[attentionMode].title,
      attentionMode === 'DORMINDO' ? '#06b6d4' : attentionMode === 'FOCO' ? '#f59e0b' : '#10b981'
    );
  }

  async function requestNotifyPerm() {
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
  }

  function stripMarkdown(md) {
    return String(md || '')
      .replace(/```[\s\S]*?```/g, ' bloco de código. ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_~>-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function notify(title, body, force = false) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (!force && attentionMode === 'DORMINDO') return;
    if (!force && attentionMode === 'FOCO' && !document.hidden) return;
    try {
      const clean = stripMarkdown(body).slice(0, 180);
      new Notification(title, { body: clean, icon: './icon-512.jpg', tag: 'council-os-msg' });
    } catch {}
  }

  function playChime(agentMeta) {
    const url = agentMeta?.voz_config?.chime_url;
    if (!url || !/^https?:\/\//i.test(url)) return;
    try {
      const audio = new Audio(url);
      audio.volume = 0.7;
      audio.play().catch(() => {});
    } catch {}
  }

  function speak(text, agentMeta, force = false) {
    if (!('speechSynthesis' in window)) return;
    if (!force && attentionMode === 'DORMINDO') return;
    if (!force && attentionMode === 'FOCO') return;

    const clean = stripMarkdown(text);
    if (!clean) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean.slice(0, 1200));
      utter.lang = 'pt-BR';
      const vel = Number(agentMeta?.voz_config?.velocidade || 1.0);
      utter.rate = Math.min(1.45, Math.max(0.7, vel));
      const voices = window.speechSynthesis.getVoices();
      const ptVoice = voices.find((v) => /pt[-_]?br/i.test(v.lang));
      if (ptVoice) utter.voice = ptVoice;
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  // REGRA DE CANAIS: Voz -> Voz + Notificação | Texto -> Apenas Notificação (sem falar)
  function deliverResponse(agentMeta, text, originChannel = 'text', force = false) {
    const nome = agentMeta?.nome || 'Conselho';
    if (originChannel === 'voice') {
      if (attentionMode === 'DORMINDO' && !force) {
        showHandoffToast('🩺 Veto R.A.T.C.H.E.T.', 'Modo Dormindo ativo: retorno de voz silenciado.', '#06b6d4');
        return;
      }
      playChime(agentMeta);
      speak(text, agentMeta, force);
      notify(`${nome} (Voz)`, text, force);
    } else {
      // Digitado: somente notificação (sem interromper com áudio)
      if (document.hidden || force) notify(nome, text, force);
    }
  }

  // BALÃO SEMITRANSPARENTE COM TEMPO PROPORCIONAL AO Nº DE PALAVRAS + BOTÃO X
  function showHandoffToast(title, text, accentColor = '#2563eb') {
    const el = document.getElementById('handoffToast');
    if (!el || !text) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    const words = String(text).trim().split(/\s+/).filter(Boolean).length;
    // ~360 ms por palavra (~165 palavras/min) + margem base, entre 4,5s e 20s
    const durationMs = Math.min(20000, Math.max(4500, Math.round(words * 360 + 2200)));

    el.style.borderLeftColor = safeColor(accentColor, '#2563eb');
    el.innerHTML = `
      <div class="handoff-head">
        <strong>${esc(title)}</strong>
        <button type="button" class="handoff-close" onclick="VoiceHub.closeHandoffToast()" title="Fechar">✕</button>
      </div>
      <div class="handoff-body">${formatAiText(text)}</div>
      <div class="handoff-bar"><div class="handoff-bar-fill" style="background:${safeColor(accentColor, '#2563eb')};animation-duration:${durationMs}ms"></div></div>
    `;
    el.classList.remove('hidden');

    toastTimer = setTimeout(() => closeHandoffToast(), durationMs);
  }

  function closeHandoffToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    document.getElementById('handoffToast')?.classList.add('hidden');
  }

  // DETECÇÃO DE PALAVRA DE ATIVAÇÃO E ENVIO POR VOZ
  function detectWakeAgent(transcript) {
    const low = transcript.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/^\s*(?:ei\s+|ok\s+)?conselho\b/.test(low)) return 'conselho';
    const list = agentesCache.length ? agentesCache : AGENT_FALLBACKS;
    for (const a of list) {
      const kw = String(a.palavra_ativacao || a.slug).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const re = new RegExp(`^\\s*(?:ei\\s+|ok\\s+|ol[aá]\\s+)?${kw}\\b`);
      if (re.test(low)) return a.slug;
    }
    return null;
  }

  function toggleMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showHandoffToast('Voz indisponível', 'Este navegador não suporta reconhecimento de voz nativo (use Chrome no Android/PC).', '#f59e0b');
      return;
    }

    const btn = document.getElementById('btnMicVoice');
    if (isListening && recognition) {
      recognition.stop();
      return;
    }

    requestNotifyPerm();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    recognition = new SR();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onstart = () => {
      isListening = true;
      btn?.classList.add('mic-active');
      if (btn) btn.textContent = '⏹️ Ouvindo';
    };

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (!transcript) return;

      const detected = detectWakeAgent(transcript);
      if (detected && detected !== activeAgent && typeof selectAgent === 'function') {
        const perms = getMyPerms();
        if (detected === 'conselho' ? perms.athena !== false : perms[detected] !== false) {
          selectAgent(detected);
        }
      }

      if (typeof sendChatMessage === 'function') {
        sendChatMessage(transcript, { originChannel: 'voice' });
      }
    };

    recognition.onerror = (ev) => {
      if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        showHandoffToast('Erro no microfone', `Permissão ou áudio: ${ev.error}`, '#ef4444');
      }
    };

    recognition.onend = () => {
      isListening = false;
      btn?.classList.remove('mic-active');
      if (btn) btn.textContent = '🎙️ Voz';
    };

    recognition.start();
  }

  document.addEventListener('DOMContentLoaded', () => {
    updateAttentionUI();
    document.getElementById('btnMicVoice')?.addEventListener('click', toggleMic);
    document.getElementById('btnAttentionMode')?.addEventListener('click', cycleAttentionMode);
    document.getElementById('handoffToast')?.addEventListener('click', (e) => {
      if (e.target.closest('.handoff-close')) return;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    });
  });

  return {
    getAttentionMode: () => attentionMode,
    cycleAttentionMode,
    requestNotifyPerm,
    notify,
    playChime,
    speak,
    deliverResponse,
    showHandoffToast,
    closeHandoffToast,
    toggleMic
  };
})();
