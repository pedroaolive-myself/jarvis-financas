// === MÓDULO DE VOZ, ATENÇÃO SINCRONIZADA (SARA), WEB PUSH & HANDOFF ===
window.VoiceHub = (() => {
  const ATTENTION_MODES = ['LIVRE', 'FOCO', 'DORMINDO'];
  const ATTENTION_META = {
    LIVRE: { label: '🟢 Livre', title: 'Livre: voz e alertas proativos liberados' },
    FOCO: { label: '🎯 Foco', title: 'Foco: segura alertas não urgentes no servidor' },
    DORMINDO: { label: '🌙 Dormindo', title: 'Veto R.A.T.C.H.E.T.: bloqueia alertas comuns até acordar' }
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

  function syncAttentionFromProfile(mode) {
    if (mode && ATTENTION_MODES.includes(mode)) {
      attentionMode = mode;
      localStorage.setItem('jarvis_attention_mode', mode);
      updateAttentionUI();
    }
  }

  async function cycleAttentionMode() {
    const idx = ATTENTION_MODES.indexOf(attentionMode);
    attentionMode = ATTENTION_MODES[(idx + 1) % ATTENTION_MODES.length];
    localStorage.setItem('jarvis_attention_mode', attentionMode);
    updateAttentionUI();

    if (typeof currentProfile !== 'undefined' && currentProfile?.id) {
      await db.from('usuarios')
        .update({ estado_atencao: attentionMode, atencao_atualizada_em: new Date().toISOString() })
        .eq('id', currentProfile.id);
    }

    showHandoffToast(
      'Protocolo de Atenção (Sincronizado)',
      ATTENTION_META[attentionMode].title,
      attentionMode === 'DORMINDO' ? '#06b6d4' : attentionMode === 'FOCO' ? '#f59e0b' : '#10b981'
    );
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function refreshPushStatusUI() {
    const statusEl = document.getElementById('pushStatusBadge');
    if (!statusEl) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      statusEl.textContent = 'Indisponível neste navegador';
      statusEl.className = 'badge b-warn';
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      statusEl.textContent = sub ? 'Alertas Ativos neste aparelho' : 'Inativo neste aparelho';
      statusEl.className = `badge ${sub ? 'b-ok' : 'b-warn'}`;
    } catch {}
  }

  async function enablePushAlerts() {
    if (!currentProfile?.id) return showMsg('pushMsg', 'Faça login com perfil vinculado primeiro.', false);
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return showMsg('pushMsg', 'Este navegador não suporta Web Push (no celular, instale o PWA pelo Chrome/Edge).', false);
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return showMsg('pushMsg', 'Permissão de notificação negada nas configurações do aparelho.', false);
    }

    showMsg('pushMsg', 'Registrando chave criptográfica deste aparelho...', true);
    try {
      const { data: keyData, error: keyErr } = await db.functions.invoke('council_pulse', {
        body: { acao: 'get_public_key' }
      });
      if (keyErr || !keyData?.public_key) {
        throw new Error(keyErr?.message || keyData?.error || 'Falha ao obter VAPID_PUBLIC_KEY.');
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.public_key)
        });
      }

      const j = sub.toJSON();
      const label = /android/i.test(navigator.userAgent) ? 'Android PWA' : /windows/i.test(navigator.userAgent) ? 'Windows PC' : 'Navegador PWA';

      const { error: dbErr } = await db.from('push_subscriptions').upsert({
        usuario_id: currentProfile.id,
        dispositivo_label: label,
        endpoint: j.endpoint,
        p256dh: j.keys?.p256dh || '',
        auth: j.keys?.auth || '',
        ativa: true
      }, { onConflict: 'endpoint' });

      if (dbErr) throw new Error(dbErr.message);

      showMsg('pushMsg', `Alertas proativos ativados (${label})! Agora toque em "Enviar Push de Teste" para validar os botões.`, true);
      refreshPushStatusUI();
    } catch (err) {
      showMsg('pushMsg', `Erro ao ativar alertas: ${err.message}`, false);
    }
  }

  async function testPushAlert() {
    showMsg('pushMsg', 'Disparando pulso de teste do R.A.T.C.H.E.T....', true);
    try {
      const { data, error } = await db.functions.invoke('council_pulse', {
        body: { acao: 'teste_push' }
      });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      if (data?.sem_assinatura || !data?.enviados) {
        showMsg('pushMsg', 'Nenhum aparelho ativo encontrado. Clique em "Ativar Alertas" primeiro.', false);
      } else {
        showMsg('pushMsg', `Push enviado para ${data.enviados} aparelho(s)! Teste tocar em "✅ Já bebi" na notificação.`, true);
      }
    } catch (err) {
      showMsg('pushMsg', `Erro no teste: ${err.message}`, false);
    }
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
    if (!force && (attentionMode === 'DORMINDO' || attentionMode === 'FOCO')) return;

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
    } else if (document.hidden || force) {
      notify(nome, text, force);
    }
  }

  function showHandoffToast(title, text, accentColor = '#2563eb') {
    const el = document.getElementById('handoffToast');
    if (!el || !text) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    const words = String(text).trim().split(/\s+/).filter(Boolean).length;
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
      showHandoffToast('Voz indisponível', 'Use Chrome no Android/PC para reconhecimento de voz nativo.', '#f59e0b');
      return;
    }

    const btn = document.getElementById('btnMicVoice');
    if (isListening && recognition) { recognition.stop(); return; }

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
    refreshPushStatusUI();
    document.getElementById('btnMicVoice')?.addEventListener('click', toggleMic);
    document.getElementById('btnAttentionMode')?.addEventListener('click', cycleAttentionMode);
    document.getElementById('btnEnablePush')?.addEventListener('click', enablePushAlerts);
    document.getElementById('btnTestPush')?.addEventListener('click', testPushAlert);
    document.getElementById('handoffToast')?.addEventListener('click', (e) => {
      if (e.target.closest('.handoff-close')) return;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    });
  });

  return {
    getAttentionMode: () => attentionMode,
    syncAttentionFromProfile,
    cycleAttentionMode,
    enablePushAlerts,
    testPushAlert,
    refreshPushStatusUI,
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
