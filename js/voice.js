// === MÓDULO DE VOZ NEURAL (5 TIMBRES CALIBRADOS), ATENÇÃO SINCRONIZADA, PUSH & HANDOFF ===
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

  const sharedAudio = new Audio();
    let activePlaySeq = 0;
  let activeStateCb = null;
  let lastBlobUrl = null;
  let playbackState = 'idle';
  let activeSpeakerName = 'Áudio';
  let activeSpeakerColor = '#38bdf8';
  let usingBrowserTts = false;
  const SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  // Pré-carrega lista de vozes do navegador para evitar array vazio no 1º clique
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    } catch {}
  }

  function ensureMiniPlayerEl() {
    let el = document.getElementById('voiceHubMiniPlayer');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'voiceHubMiniPlayer';
    el.className = 'vh-mini-player hidden';
    el.innerHTML = `
      <span class="vh-mini-dot"></span>
      <span class="vh-mini-label">Áudio</span>
      <button type="button" class="vh-mini-btn" id="vhMiniToggle" title="Pausar / Continuar">⏸</button>
      <button type="button" class="vh-mini-btn" id="vhMiniStop" title="Finalizar áudio">⏹</button>
    `;
    document.body.appendChild(el);
    el.querySelector('#vhMiniToggle')?.addEventListener('click', async () => {
      if (playbackState === 'playing') pauseVoicePlayback();
      else if (playbackState === 'paused') await resumeVoicePlayback();
    });
    el.querySelector('#vhMiniStop')?.addEventListener('click', () => stopVoicePlayback());
    return el;
  }

  function syncMiniPlayerUI(state) {
    const el = ensureMiniPlayerEl();
    const dot = el.querySelector('.vh-mini-dot');
    const lbl = el.querySelector('.vh-mini-label');
    const btnToggle = el.querySelector('#vhMiniToggle');
    if (state === 'idle') {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.style.borderColor = activeSpeakerColor || '#38bdf8';
    if (dot) {
      dot.style.background = activeSpeakerColor || '#38bdf8';
      dot.classList.toggle('pulsing', state === 'loading' || state === 'playing');
    }
    if (lbl) {
      lbl.textContent = state === 'loading'
        ? `${activeSpeakerName} · gerando…`
        : state === 'paused'
          ? `${activeSpeakerName} · pausado`
          : activeSpeakerName;
    }
    if (btnToggle) {
      btnToggle.disabled = state === 'loading';
      btnToggle.textContent = state === 'paused' ? '▶' : '⏸';
    }
  }

  function notifyPlayState(state) {
    playbackState = state;
    try { syncMiniPlayerUI(state); } catch {}
    if (typeof activeStateCb === 'function') {
      try { activeStateCb(state); } catch {}
    }
  }

  function stopVoicePlayback() {
    activePlaySeq++;
    usingBrowserTts = false;
    try {
      sharedAudio.pause();
      sharedAudio.currentTime = 0;
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
    } catch {}
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    notifyPlayState('idle');
    activeStateCb = null;
  }

  function pauseVoicePlayback() {
    if (usingBrowserTts && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
      try {
        window.speechSynthesis.pause();
        notifyPlayState('paused');
        return true;
      } catch {}
    }
    if (!sharedAudio.paused && sharedAudio.src && sharedAudio.src !== SILENT_WAV) {
      sharedAudio.pause();
      notifyPlayState('paused');
      return true;
    }
    return false;
  }

  async function resumeVoicePlayback() {
    if (usingBrowserTts && 'speechSynthesis' in window && window.speechSynthesis.paused) {
      try {
        window.speechSynthesis.resume();
        notifyPlayState('playing');
        return true;
      } catch {}
    }
    if (sharedAudio.paused && sharedAudio.src && sharedAudio.src !== SILENT_WAV) {
      try {
        await sharedAudio.play();
        notifyPlayState('playing');
        return true;
      } catch {}
    }
    return false;
  }

  function unlockAudio() {
    try {
      sharedAudio.src = SILENT_WAV;
      sharedAudio.volume = 0.01;
      const p = sharedAudio.play();
      if (p && p.catch) p.catch(() => {});
    } catch {}
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function pcmToWavBlob(pcmBytes, sampleRate = 24000) {
    const header = new ArrayBuffer(44);
    const v = new DataView(header);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    v.setUint32(4, 36 + pcmBytes.byteLength, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true);
    v.setUint32(28, sampleRate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    writeStr(36, 'data');
    v.setUint32(40, pcmBytes.byteLength, true);
    return new Blob([header, pcmBytes], { type: 'audio/wav' });
  }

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

  async function getActiveSwVersion(reg) {
    const worker = reg?.active;
    if (!worker) return 'nenhum';
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      const timer = setTimeout(() => resolve('antigo (sem push)'), 1200);
      ch.port1.onmessage = (ev) => {
        clearTimeout(timer);
        resolve(ev.data?.version || 'desconhecido');
      };
      try {
        worker.postMessage({ type: 'GET_SW_VERSION' }, [ch.port2]);
      } catch {
        clearTimeout(timer);
        resolve('antigo (sem push)');
      }
    });
  }

  async function refreshPushStatusUI() {
    const statusEl = document.getElementById('pushStatusBadge');
    const btnEnable = document.getElementById('btnEnablePush');
    const btnLocal = document.getElementById('btnTestLocal');
    if (!statusEl) return;

    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      statusEl.textContent = 'Indisponível neste navegador';
      statusEl.className = 'badge b-warn';
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const [sub, swVer] = await Promise.all([
        reg.pushManager.getSubscription(),
        getActiveSwVersion(reg)
      ]);
      const swNum = Number((swVer || '').match(/jarvis-v(\d+)/)?.[1] || 0);
      const swOk = swNum >= 14;
      const isReady = Boolean(sub && swOk);

      btnEnable?.classList.toggle('hidden', isReady);
      btnLocal?.classList.toggle('hidden', isReady);

      if (isReady) {
        statusEl.textContent = `Ativo · ${swVer}`;
        statusEl.className = 'badge b-ok';
      } else if (!swOk) {
        statusEl.textContent = `SW ${swVer} (reabra o app)`;
        statusEl.className = 'badge b-danger';
      } else {
        statusEl.textContent = `Inativo · ${swVer}`;
        statusEl.className = 'badge b-warn';
      }
    } catch (err) {
      statusEl.textContent = 'Erro ao checar SW';
      statusEl.className = 'badge b-danger';
      if (typeof showMsg === 'function') showMsg('pushMsg', `Diagnóstico SW: ${err.message}`, false);
    }
  }

  async function enablePushAlerts() {
    if (!currentProfile?.id) return typeof showMsg === 'function' && showMsg('pushMsg', 'Faça login com perfil vinculado primeiro.', false);
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return typeof showMsg === 'function' && showMsg('pushMsg', 'Este navegador não suporta Web Push.', false);
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return typeof showMsg === 'function' && showMsg('pushMsg', `Permissão de notificação está "${perm}" no aparelho.`, false);
    }

    if (typeof showMsg === 'function') showMsg('pushMsg', 'Registrando chave criptográfica deste aparelho...', true);
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      await reg.update().catch(() => {});
      await navigator.serviceWorker.ready;

      const swVer = await getActiveSwVersion(reg);
      const swNum = Number((swVer || '').match(/jarvis-v(\d+)/)?.[1] || 0);
      if (swNum < 14) {
        if (typeof showMsg === 'function') showMsg('pushMsg', `Motor ainda em "${swVer}". Feche o app completamente e abra novamente.`, false);
        refreshPushStatusUI();
        return;
      }

      const { data: keyData, error: keyErr } = await db.functions.invoke('council_pulse', {
        body: { acao: 'get_public_key' }
      });
      if (keyErr || !keyData?.public_key) {
        throw new Error(keyErr?.message || keyData?.error || 'Falha ao obter VAPID_PUBLIC_KEY.');
      }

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

      if (typeof showMsg === 'function') showMsg('pushMsg', `Alertas ativados em ${label} (${swVer})!`, true);
      refreshPushStatusUI();
    } catch (err) {
      if (typeof showMsg === 'function') showMsg('pushMsg', `Erro ao ativar: ${err.message}`, false);
    }
  }

  async function testLocalNotification() {
    if (Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') return typeof showMsg === 'function' && showMsg('pushMsg', 'Permissão de notificação negada no Android.', false);
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification('💧 R.A.T.C.H.E.T. · Teste Local', {
        body: 'Notificações do Android liberadas!',
        icon: typeof getAgentMeta === 'function' ? (getAgentMeta(activeAgent)?.visual_config?.avatar_2d_url || './icon-512.jpg') : './icon-512.jpg',
        badge: './icon-512.jpg',
        tag: 'ratchet-local-test',
        renotify: true,
        actions: [{ action: 'confirmar', title: '✅ Já bebi' }, { action: 'adiar', title: '⏰ +20 min' }]
      });
      if (typeof showMsg === 'function') showMsg('pushMsg', 'Aviso local disparado!', true);
    } catch (err) {
      if (typeof showMsg === 'function') showMsg('pushMsg', `Falha no aviso local: ${err.message}`, false);
    }
  }

  async function testPushAlert() {
    if (typeof showMsg === 'function') showMsg('pushMsg', 'Disparando pulso real via servidor (FCM)...', true);
    try {
      const { data, error } = await db.functions.invoke('council_pulse', {
        body: { acao: 'teste_push' }
      });
      if (error || data?.error) throw new Error(error?.message || data?.error);
      if (data?.sem_assinatura || !data?.enviados) {
        if (typeof showMsg === 'function') showMsg('pushMsg', 'Nenhum aparelho ativo encontrado. Clique em "Ativar neste Aparelho" primeiro.', false);
      } else if (typeof showMsg === 'function') {
        showMsg('pushMsg', `Push enviado via FCM para ${data.enviados} aparelho(s)!`, true);
      }
    } catch (err) {
      if (typeof showMsg === 'function') showMsg('pushMsg', `Erro no teste: ${err.message}`, false);
    }
  }

  async function requestNotifyPerm() {
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
  }

  function stripMarkdownForSpeech(md) {
    return String(md || '')
      .replace(/```[\s\S]*?```/g, ' bloco de código. ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^#{1,6}\s+(.+)$/gm, '$1.')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^\s*[-*•]\s+(.+?)(?<![.!?;:…])\s*$/gm, '$1;')
      .replace(/^\s*[-*•]\s+/gm, '')
      .replace(/([^\s.!?;:…])\s*\n+/g, '$1. ')
      .replace(/:\s*\n+/g, ': ')
      .replace(/\brealize\b/gi, 'realíze')
      .replace(/[*_>#]+/g, ' ')
      .replace(/\s*;\s*\./g, '.')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function notify(title, body, force = false) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (!force && attentionMode === 'DORMINDO') return;
    if (!force && attentionMode === 'FOCO' && !document.hidden) return;
    try {
      const clean = stripMarkdownForSpeech(body).slice(0, 180);
      const agentIcon = typeof getAgentMeta === 'function'
        ? (getAgentMeta(activeAgent)?.visual_config?.avatar_2d_url || './icon-512.jpg')
        : './icon-512.jpg';
      new Notification(title, { body: clean, icon: agentIcon, tag: 'council-os-msg' });
    } catch {}
  }

  function playChime(agentMeta) {
    const url = agentMeta?.voz_config?.chime_url;
    if (!url || !/^https?:\/\//i.test(url)) return;
    try {
      const audio = new Audio(url);
      audio.volume = 0.65;
      audio.play().catch(() => {});
    } catch {}
  }

  // Fallback local do navegador: nunca seleciona voz feminina para agentes masculinos
  function speakBrowserFallback(clean, agentMeta) {
    if (!('speechSynthesis' in window) || !clean) {
      notifyPlayState('idle');
      activeStateCb = null;
      return;
    }
    const seq = activePlaySeq;
    try {
      window.speechSynthesis.cancel();
      const vz = agentMeta?.voz_config || {};
      const slug = agentMeta?.slug || 'jarvis';
      const wantMale = vz.genero ? vz.genero === 'M' : slug !== 'athena';
      const defaultPitch = { athena: 0.96, jarvis: 0.90, ratchet: 0.96, alfred: 0.78, poseidon: 0.70 }[slug] || 0.92;

      const utter = new SpeechSynthesisUtterance(clean.slice(0, 1000));
      utter.lang = 'pt-BR';
      utter.rate = slug === 'alfred' ? 0.93 : slug === 'poseidon' ? 0.96 : 1.0;
      utter.pitch = Math.min(1.15, Math.max(0.65, Number(vz.pitch || defaultPitch)));

      const voices = window.speechSynthesis.getVoices().filter((v) => /pt[-_]?br/i.test(v.lang));
      if (voices.length) {
        const maleRe = /antonio|daniel|fabio|felipe|donato|humberto|nicolau|julio|male|masculin|pt-br-x-ptd|pt-br-x-pte|pt-br-x-afs/i;
        const femRe = /francisca|maria|luciana|thalita|vitoria|camila|female|feminin|pt-br-x-ptf/i;
        const maleVoice = voices.find((v) => maleRe.test(v.name));
        const femVoice = voices.find((v) => femRe.test(v.name));
        const nonFemVoice = voices.find((v) => !femRe.test(v.name));

        if (wantMale) {
          utter.voice = maleVoice || nonFemVoice || voices[0];
        } else {
          utter.voice = femVoice || voices[0];
        }
      }

      if (seq !== activePlaySeq) return;
      utter.onend = () => { if (seq === activePlaySeq) { notifyPlayState('idle'); activeStateCb = null; } };
      utter.onerror = () => { if (seq === activePlaySeq) { notifyPlayState('idle'); activeStateCb = null; } };
           usingBrowserTts = true;
      notifyPlayState('playing');
      window.speechSynthesis.speak(utter);

    } catch {
      if (seq === activePlaySeq) { notifyPlayState('idle'); activeStateCb = null; }
    }
  }

  // Motor Principal: Gemini Neural TTS (velocidade 1.0 nativa, sem artefatos metálicos)
  async function speak(text, agentMeta, force = false, onStateChange = null) {
    stopVoicePlayback();
    if (!text) return;
    if (!force && attentionMode === 'DORMINDO') return;
    const clean = stripMarkdownForSpeech(text);
    if (!clean) return;

       activeStateCb = typeof onStateChange === 'function' ? onStateChange : null;
    activeSpeakerName = agentMeta?.nome || 'Áudio';
    activeSpeakerColor = agentMeta?.visual_config?.cor_primaria || '#38bdf8';
    usingBrowserTts = false;
    const mySeq = ++activePlaySeq;
    notifyPlayState('loading');

    try {
      const slug = agentMeta?.slug || 'jarvis';
      const res = await callJarvisBrain({
        acao: 'sintetizar_voz',
        agente: slug,
        texto: clean.slice(0, 1100)
      });

      if (mySeq !== activePlaySeq) return;

      if (res?.audio_base64) {
        const bytes = base64ToBytes(res.audio_base64);
        const mime = String(res.mime_type || 'audio/L16;codec=pcm;rate=24000');
        let blob;
        if (/pcm|l16/i.test(mime)) {
          const rateMatch = mime.match(/rate=(\d+)/i);
          const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
          blob = pcmToWavBlob(bytes, rate);
        } else {
          blob = new Blob([bytes], { type: mime });
        }

        if (lastBlobUrl) URL.revokeObjectURL(lastBlobUrl);
        lastBlobUrl = URL.createObjectURL(blob);
        sharedAudio.src = lastBlobUrl;
        sharedAudio.volume = 1.0;
        sharedAudio.defaultPlaybackRate = 1.0;
        sharedAudio.playbackRate = 1.0;

        if (mySeq !== activePlaySeq) return;
        sharedAudio.onended = () => {
          if (mySeq === activePlaySeq) { notifyPlayState('idle'); activeStateCb = null; }
        };
        sharedAudio.onerror = () => {
          if (mySeq === activePlaySeq) { notifyPlayState('idle'); activeStateCb = null; }
        };
        await sharedAudio.play();
        if (mySeq === activePlaySeq) notifyPlayState('playing');
        return;
      }
    } catch (err) {
      console.warn('TTS Neural indisponível, usando fallback local:', err?.message || err);
    }

    if (mySeq !== activePlaySeq) return;
    speakBrowserFallback(clean, agentMeta);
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
    const _esc = typeof esc === 'function' ? esc : (s) => String(s || '');
    const _safeColor = typeof safeColor === 'function' ? safeColor : (c, d) => c || d;
    const _fmt = typeof formatAiText === 'function' ? formatAiText : _esc;

    el.style.borderLeftColor = _safeColor(accentColor, '#2563eb');
    el.innerHTML = `
      <div class="handoff-head">
        <strong>${_esc(title)}</strong>
        <button type="button" class="handoff-close" onclick="VoiceHub.closeHandoffToast()" title="Fechar">✕</button>
      </div>
      <div class="handoff-body">${_fmt(text)}</div>
      <div class="handoff-bar"><div class="handoff-bar-fill" style="background:${_safeColor(accentColor, '#2563eb')};animation-duration:${durationMs}ms"></div></div>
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

    unlockAudio();
    stopVoicePlayback();
    requestNotifyPerm();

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
        const perms = typeof getMyPerms === 'function' ? getMyPerms() : {};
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
    document.getElementById('btnTestLocal')?.addEventListener('click', testLocalNotification);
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
    testLocalNotification,
    refreshPushStatusUI,
    requestNotifyPerm,
    notify,
    playChime,
    speak,
    stopSpeaking: stopVoicePlayback,
    hasPlaybackControl: true,
    stop: stopVoicePlayback,
    pause: pauseVoicePlayback,
    resume: resumeVoicePlayback,
    unlockAudio,
    deliverResponse,
    showHandoffToast,
    closeHandoffToast,
    toggleMic
  };
})();
