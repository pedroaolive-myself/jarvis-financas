// === CONFIGURAÇÃO DO SUPABASE ===
const SUPABASE_URL = 'https://qraugqggzlkvqjhdhyuv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_rQRydRDERmu7M4EfdQjs6Q_B8v0PImR';
const EDGE_FN_NAME = 'jarvis_brain';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const BANK_PRESETS = [
  { nome: 'Mercado Pago', cor: '#009ee3' },
  { nome: 'PicPay', cor: '#21c25e' },
  { nome: 'Nubank', cor: '#820ad1' },
  { nome: 'Bradesco / Amazon', cor: '#cc092f' },
  { nome: 'Itaú', cor: '#ec7000' },
  { nome: 'Inter', cor: '#ff7a00' },
  { nome: 'Alelo', cor: '#00704a' },
  { nome: '99', cor: '#e6b800' },
  { nome: 'Caixa', cor: '#005ca9' },
  { nome: 'Neutro', cor: '#475569' }
];

const AGENT_CHIPS = {
  jarvis: [
    { label: 'Diagnóstico + Selic', msg: 'Faça um diagnóstico rápido da minha situação atual com base nas minhas carteiras e diretrizes e informe a taxa Selic atual.' },
    { label: 'Cofrinhos e Aportes', msg: 'Analise meus cofrinhos, tetos promocionais e datas limite de taxa e diga onde direcionar o próximo aporte.' },
    { label: 'Raio-X de Caixa', msg: 'Quais vencimentos e faturas exigem atenção imediata frente ao saldo líquido em CONTA (sem misturar VA)?' }
  ],
  ratchet: [
    { label: '🩺 Check-up da Rotina', msg: 'R.A.T.C.H.E.T., avalie meu cenário atual de saúde e bem-estar e liste quais dados básicos devemos registrar primeiro para mim e para Letícia.' },
    { label: '💧 Hidratação, Sono & Dieta', msg: 'R.A.T.C.H.E.T., monte uma rotina prática de acompanhamento de hidratação, sono, alimentação e leitura sem gerar sobrecarga.' },
    { label: '🔬 Evidência Biomédica', msg: '[analitico] R.A.T.C.H.E.T., quais marcadores laboratoriais preventivos têm melhor evidência científica para um adulto jovem acompanhar anualmente?' }
  ],
  athena: [
    { label: '⚖️ Revisar Código de Conduta', msg: 'A.T.H.E.N.A., vamos revisar cláusula por cláusula o nosso Código de Conduta vigente. Aponte lacunas, ambiguidades, riscos de conflito entre os agentes e sugira redações mais sólidas para lapidarmos juntos.' },
    { label: 'Priorizar Energia & Projetos', msg: 'A.T.H.E.N.A., avalie minha alocação atual de tempo e energia entre carreira, casamento, finanças e a construção do Conselho. Onde estou dispersando foco?' },
    { label: 'Auditar Meus Vieses', msg: 'A.T.H.E.N.A., conduza uma breve auditoria estratégica dos meus principais riscos de decisão neste trimestre e me faça 3 perguntas difíceis.' }
  ],
  alfred: [
    { label: 'Estruturar Escopo Técnico', msg: 'A.L.F.R.E.D., preciso estruturar o escopo técnico, entregáveis e critérios de aceite de um projeto (sem dados sensíveis reais). Quais informações mínimas você precisa?' },
    { label: 'Revisar SQL / DAX / Python', msg: 'A.L.F.R.E.D., prepare-se para revisar uma lógica técnica anonimizada de banco de dados / BI com foco em performance, clareza e auditabilidade.' },
    { label: 'Checklist de Entrega', msg: 'A.L.F.R.E.D., monte um checklist objetivo de validação pré-entrega para um pipeline analítico corporativo.' }
  ],
  poseidon: [
    { label: 'Teste Pre-Mortem', msg: 'P.O.S.E.I.D.O.N., imagine que meu plano atual de construir este ecossistema pessoal de IAs fracassou daqui a 6 meses. Quais foram as 5 causas mais prováveis da ruína?' },
    { label: 'Expor Contradições', msg: 'P.O.S.E.I.D.O.N., procure contradições lógicas ou excesso de otimismo na forma como estou estruturando a governança do Conselho.' },
    { label: 'Onde Isso Pode Quebrar?', msg: 'P.O.S.E.I.D.O.N., aponte os gargalos técnicos, financeiros ou comportamentais que ainda não estou vendo.' }
  ],
  conselho: [
    { label: 'Deliberar Decisão Estratégica', msg: 'Conselho, preciso deliberar sobre a prioridade dos próximos 30 dias: focar 100% em consolidação financeira/casamento ou acelerar a fase de comandos de voz com fones de ouvido?' },
    { label: 'Tempo vs. Caixa', msg: 'Conselho, avaliem se vale investir tempo e recurso agora em automação de voz no Android ou aguardar fechar as metas financeiras de dezembro.' },
    { label: 'Testar Governança', msg: 'Conselho, façam uma simulação de deliberação sobre como calibrar o equilíbrio entre autonomia das IAs e controle humano no dia a dia.' }
  ]
};

const AGENT_PLACEHOLDERS = {
  jarvis: 'Ex: Vale comprar um equipamento de R$ 1.800 em 10x agora ou esperar?',
  ratchet: 'Ex: Estou com dor de garganta e febre baixa / Como otimizar sono e hidratação?',
  athena: 'Ex: Vamos lapidar a cláusula 1 do Código / Qual habilidade devo priorizar agora?',
  alfred: 'Ex: Preciso modelar uma consulta SQL anonimizada para atribuir leads a faturamento...',
  poseidon: 'Ex: Ataque minha premissa de que consigo manter esse ritmo sem desgaste...',
  conselho: 'Descreva a decisão ou dilema para os 5 agentes deliberarem e submeterem ao seu voto...'
};

const AGENT_FALLBACKS = [
  { slug: 'athena', nome: 'A.T.H.E.N.A.', acronimo: 'Arquitetura Teórica, Heurística, Estratégica, Norteadora e Aprofundada', dominio: 'Sabedoria, ciência, metacognição, estratégia, moral e presidência', nivel_desempate: 1, palavra_ativacao: 'athena', visual_config: { cor_primaria: '#2563eb', cor_glow: '#f8fafc', animacao: 'aurora_gold', avatar_2d_url: '', avatar_3d_url: '' }, voz_config: { tom: 'sereno e firme', velocidade: 0.96, chime_url: '' } },
  { slug: 'jarvis', nome: 'J.A.R.V.I.S.', acronimo: 'Jurisdição Automatizada, Rentável, Valorativa, Integrada e Segura', dominio: 'Finanças, patrimônio, liquidez e segurança patrimonial', nivel_desempate: 2, palavra_ativacao: 'jarvis', visual_config: { cor_primaria: '#10b981', cor_glow: '#34d399', animacao: 'pulse_ring', avatar_2d_url: '', avatar_3d_url: '' }, voz_config: { tom: 'polido e preciso', velocidade: 1.0, chime_url: '' } },
  { slug: 'ratchet', nome: 'R.A.T.C.H.E.T.', acronimo: 'Reparador Analítico, Terapêutico, Clínico, Homeostático, Ergogênico e Técnico', dominio: 'Integridade de saúde, rotina clínica, hábitos e bem-estar', nivel_desempate: 3, palavra_ativacao: 'ratchet', visual_config: { cor_primaria: '#06b6d4', cor_glow: '#ecfeff', animacao: 'pulse_ring', avatar_2d_url: '', avatar_3d_url: '' }, voz_config: { tom: 'firme e clínico', velocidade: 0.98, chime_url: '' } },
  { slug: 'alfred', nome: 'A.L.F.R.E.D.', acronimo: 'Agente Leal, Focado, Resolutivo, Eficiente e Disciplinado', dominio: 'Projetos técnicos e segurança física, jurídica e pessoal', nivel_desempate: 4, palavra_ativacao: 'alfred', visual_config: { cor_primaria: '#18181b', cor_glow: '#cbd5e1', animacao: 'grid_scan', avatar_2d_url: '', avatar_3d_url: '' }, voz_config: { tom: 'sóbrio e metódico', velocidade: 1.02, chime_url: '' } },
  { slug: 'poseidon', nome: 'P.O.S.E.I.D.O.N.', acronimo: 'Potência Opositora, Soberana, Entrópica, Inevitável, Desafiante, Obstante e Necessária', dominio: 'Red Teaming, refutação e análise Pre-Mortem', nivel_desempate: 5, palavra_ativacao: 'poseidon', visual_config: { cor_primaria: '#ef4444', cor_glow: '#f97316', animacao: 'storm_wave', avatar_2d_url: '', avatar_3d_url: '' }, voz_config: { tom: 'grave e incisivo', velocidade: 0.95, chime_url: '' } }
];

// === ESTADO GLOBAL COMPARTILHADO ENTRE OS MÓDULOS ===
let currentProfile = null;
let usuariosCache = [];
let carteirasCache = [];
let arquivadasCache = [];
let radarCache = [];
let metasCache = [];
let fluxoCache = [];
let lancamentosCache = [];
let aportesCache = [];
let prioCache = [];
let agentesCache = [];
let codigoCondutaCache = [];
let auditoriaCache = [];
let diasPlanoCache = null;
let expandedWallets = new Set();
let activeAgent = localStorage.getItem('jarvis_active_agent') || 'jarvis';
let activeFolder = localStorage.getItem('jarvis_active_folder') || 'Geral';
let privacyMode = localStorage.getItem('jarvis_privacy') === '1';
let userPrefs = {
  tema: 'jarvis-dark',
  accent: '',
  custom: { bg: '#0f172a', surface: '#1e293b', accent: '#3b82f6' },
  presets: [],
  hideHints: false
};
let fluxoChartInstance = null;
let investChartInstance = null;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// === UTILITÁRIOS, SANITIZAÇÃO & MARKDOWN ===
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const safeColor = (hex, fallback = '#0ea5e9') => (/^#[0-9a-fA-F]{3,8}$/.test(String(hex || '').trim()) ? String(hex).trim() : fallback);

function inlineMd(raw) {
  return String(raw || '').split(/(`[^`\n]+`)/g).map((part) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return `<code class="md-code">${esc(part.slice(1, -1))}</code>`;
    }
    let s = esc(part);
    s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g, '<em>$1</em>');
    s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
    return s;
  }).join('');
}

function formatAiText(text) {
  const codeBlocks = [];
  let src = String(text || '').replace(/\r\n?/g, '\n');
  src = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre class="md-pre"><code>${esc(code.replace(/\n$/, ''))}</code></pre>`);
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  const lines = src.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }

    const cbMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cbMatch) { out.push(codeBlocks[Number(cbMatch[1])]); i++; continue; }

    if (/^([-*_])\s*\1\s*\1[\s\1]*$/.test(trimmed)) {
      out.push('<hr class="md-hr" />');
      i++; continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      out.push(`<div class="md-h md-h${hMatch[1].length}">${inlineMd(hMatch[2])}</div>`);
      i++; continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const tblLines = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        tblLines.push(lines[i].trim());
        i++;
      }
      const splitCells = (row) => row.replace(/^\||\|$/g, '').split('|').map((c) => inlineMd(c.trim()));
      const headers = splitCells(tblLines[0]);
      const bodyRows = tblLines.slice(2).map(splitCells);
      out.push(`<div class="md-table-wrap"><table class="md-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(inlineMd(lines[i].trim().replace(/^>\s?/, '')));
        i++;
      }
      out.push(`<blockquote class="md-quote">${qLines.join('<br>')}</blockquote>`);
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMd(lines[i].replace(/^\s*[-*•]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul class="md-list">${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMd(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol class="md-list">${items.join('')}</ol>`);
      continue;
    }

    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^@@CODEBLOCK_\d+@@$/.test(lines[i].trim()) &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^([-*_])\s*\1\s*\1[\s\1]*$/.test(lines[i].trim()) &&
      !/^>\s?/.test(lines[i].trim()) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      pLines.push(inlineMd(lines[i]));
      i++;
    }
    out.push(`<p class="md-p">${pLines.join('<br>')}</p>`);
  }

  return out.join('');
}

function renderSourcesHtml(fontes) {
  if (!Array.isArray(fontes) || !fontes.length) return '';
  const seen = new Set();
  const links = fontes.filter((f) => f?.url && !seen.has(f.url) && seen.add(f.url)).slice(0, 6);
  if (!links.length) return '';
  return `<div class="sources-wrap">${links.map((f) => `<a class="source-link" href="${esc(f.url)}" target="_blank" rel="noopener">🔗 ${esc(f.titulo || f.url)}</a>`).join('')}</div>`;
}

const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const parseLocalISO = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const parseMoney = (s) => {
  const clean = String(s ?? '').trim().replace(/R\$\s?/i, '');
  if (!clean) return NaN;
  return parseFloat(clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean);
};
const monthLabel = (iso) => {
  const [y, m] = iso.split('-');
  const nomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return `${nomes[parseInt(m, 10) - 1]}/${y.slice(2)}`;
};
const brDate = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const brDateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? brDate(iso) : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
const showMsg = (id, text, ok = true) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `msg ${ok ? 'msg-ok' : 'msg-err'}`;
  el.textContent = text;
};
const getSessionTag = (slug) => {
  const k = `jarvis_sess_${slug}`;
  let tag = localStorage.getItem(k);
  if (!tag) { tag = 'padrao'; localStorage.setItem(k, tag); }
  return tag;
};
const rotateSessionTag = (slug) => {
  const tag = `s_${Date.now().toString(36)}`;
  localStorage.setItem(`jarvis_sess_${slug}`, tag);
  return tag;
};

// === PRIVACIDADE ===
const fmtMoney = (v) => (privacyMode ? 'R$ •••••' : brl.format(Number(v || 0)));
const fmtSignedMoney = (v, sinal = '') => (privacyMode ? 'R$ •••••' : `${sinal}${brl.format(Number(v || 0))}`);
function updatePrivacyUI() {
  const btn = document.getElementById('btnPrivacy');
  if (btn) btn.textContent = privacyMode ? '🙈' : '👁️';
  localStorage.setItem('jarvis_privacy', privacyMode ? '1' : '0');
}

// === TEMAS, LUMINÂNCIA (WCAG 2.1) & MODO LIMPO ===
const CUSTOM_VARS = ['--bg', '--surface', '--surface-2', '--accent', '--accent-light', '--text', '--muted', '--border'];
function hexToRgb(hex) {
  const h = safeColor(hex, '#334155').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const n = parseInt(full, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function relLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function mixHex(hex1, hex2, w = 0.5) {
  const a = hexToRgb(hex1), b = hexToRgb(hex2);
  return '#' + a.map((v, i) => Math.round(v * (1 - w) + b[i] * w).toString(16).padStart(2, '0')).join('');
}
function tintBg(hex, alpha = 0.16) {
  const [r, g, b] = hexToRgb(hex);
  return `linear-gradient(90deg, rgba(${r},${g},${b},${alpha}) 0%, var(--surface-2) 68%)`;
}

function applyTheme(prefs = {}) {
  const root = document.documentElement;
  CUSTOM_VARS.forEach((v) => root.style.removeProperty(v));
  const tema = prefs.tema || 'jarvis-dark';

  if (tema === 'custom' && prefs.custom) {
    root.removeAttribute('data-theme');
    const c = prefs.custom;
    const isLight = relLuminance(c.surface) > 0.35;
    root.style.setProperty('--bg', c.bg);
    root.style.setProperty('--surface', c.surface);
    root.style.setProperty('--surface-2', isLight ? mixHex(c.surface, '#000000', 0.07) : mixHex(c.surface, '#ffffff', 0.08));
    root.style.setProperty('--border', isLight ? mixHex(c.surface, '#000000', 0.16) : mixHex(c.surface, '#ffffff', 0.16));
    root.style.setProperty('--text', isLight ? '#182026' : '#f1f5f9');
    root.style.setProperty('--muted', isLight ? '#556270' : '#94a3b8');
    root.style.setProperty('--accent-light', c.accent);
    root.style.setProperty('--accent', mixHex(c.accent, '#000000', 0.25));
  } else {
    root.setAttribute('data-theme', tema);
    if (prefs.accent) root.style.setProperty('--accent-light', prefs.accent);
  }

  root.classList.toggle('hide-hints', Boolean(prefs.hideHints));

  const surf = getComputedStyle(root).getPropertyValue('--surface').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && surf) meta.setAttribute('content', surf);
  localStorage.setItem('jarvis_theme_cache', JSON.stringify(prefs));
  if (typeof renderFluxoChart === 'function' && fluxoCache.length) renderFluxoChart(fluxoCache);
  if (typeof renderInvestDashboard === 'function' && carteirasCache.length) renderInvestDashboard();
}

try {
  const cached = JSON.parse(localStorage.getItem('jarvis_theme_cache') || '{}');
  if (cached.tema) applyTheme(cached);
} catch {}

function renderBankSwatches(containerId, inputId) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = BANK_PRESETS.map((b) =>
    `<button type="button" class="bank-dot" title="${esc(b.nome)}" style="background:${b.cor}" onclick="document.getElementById('${inputId}').value='${b.cor}'"></button>`
  ).join('');
}

// === EDGE FUNCTION ===
async function callJarvisBrain(body) {
  const getValidToken = async (forceRefresh = false) => {
    const nowSec = Math.floor(Date.now() / 1000);
    let { data: { session } } = await db.auth.getSession();

    // Renova preventivamente se não houver token ou se faltar menos de 60s para expirar
    if (forceRefresh || !session?.access_token || (session.expires_at && session.expires_at <= nowSec + 60)) {
      const { data: refreshed } = await db.auth.refreshSession();
      if (refreshed?.session?.access_token) {
        session = refreshed.session;
      }
    }
    return session?.access_token || null;
  };

  let token = await getValidToken(false);
  if (!token) {
    throw new Error('Sessão expirada no aparelho. Clique em "Sair" e faça login novamente.');
  }

  let { data, error } = await db.functions.invoke(EDGE_FN_NAME, {
    body,
    headers: { Authorization: `Bearer ${token}` }
  });

  // Retentativa silenciosa única caso o relógio do celular tenha atrasado o vencimento do JWT
  if (error?.context?.status === 401) {
    const freshToken = await getValidToken(true);
    if (freshToken) {
      const retry = await db.functions.invoke(EDGE_FN_NAME, {
        body,
        headers: { Authorization: `Bearer ${freshToken}` }
      });
      data = retry.data;
      error = retry.error;
    }
  }

  if (error) {
    let msg = error.message || 'Erro ao chamar jarvis_brain.';
    try {
      if (error.context) {
        const status = error.context.status ? `[HTTP ${error.context.status}] ` : '';
        const raw = await error.context.text();
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            msg = status + (parsed.error || parsed.message || parsed.msg || raw);
          } catch {
            msg = status + raw.slice(0, 220);
          }
        } else if (status) {
          msg = status + msg;
        }
      }
    } catch {}
    throw new Error(msg);
  }

  if (data?.error) throw new Error(data.error);

  if (data?.indicadores_bcb?.cdi_anualizado_aa?.valor) {
    const cdiVal = Number(data.indicadores_bcb.cdi_anualizado_aa.valor);
    localStorage.setItem('jarvis_last_cdi', String(cdiVal));
    const el = document.getElementById('simCdi');
    if (el) el.value = cdiVal.toFixed(2);
  }

  return data;
}

// === PERMISSÕES EFETIVAS ===
function getMyPerms() {
  const defaults = { jarvis: true, investimentos: true, ratchet: true, athena: true, alfred: true, poseidon: true };
  return { ...defaults, ...(currentProfile?.permissoes_modulos || {}) };
}

function applyPermissionsUI() {
  const perms = getMyPerms();
  document.querySelectorAll('[data-perm]').forEach((el) => {
    const key = el.getAttribute('data-perm');
    el.classList.toggle('hidden', perms[key] === false);
  });
  const patGroup = document.getElementById('drawerGroupPatrimonio');
  if (patGroup) patGroup.classList.toggle('hidden', perms.investimentos === false);
  const saudeGroup = document.getElementById('drawerGroupSaude');
  if (saudeGroup) saudeGroup.classList.toggle('hidden', perms.ratchet === false);
  
  const nav = document.getElementById('bottomNav');
  if (nav) {
    const visibleCount = Array.from(nav.children).filter((b) => !b.classList.contains('hidden')).length;
    nav.style.gridTemplateColumns = `repeat(${Math.max(1, visibleCount)}, 1fr)`;
  }

  const allowedAgents = ['jarvis', 'ratchet', 'athena', 'alfred', 'poseidon'].filter((s) => perms[s] !== false);
  if (perms.athena !== false) allowedAgents.push('conselho');
  if (!allowedAgents.includes(activeAgent)) {
    activeAgent = allowedAgents[0] || 'jarvis';
  }
  if (typeof renderAgentHub === 'function') renderAgentHub();
}

// === NAVEGAÇÃO, MENU DRAWER E MODAIS ===
function openDrawer() { document.getElementById('menuDrawer')?.classList.remove('hidden'); }
function closeDrawer() { document.getElementById('menuDrawer')?.classList.add('hidden'); }
window.closeModal = (id) => document.getElementById(id)?.classList.add('hidden');

window.switchTab = (tabName) => {
  const perms = getMyPerms();
  if (tabName === 'invest' && perms.investimentos === false) tabName = 'painel';
  if (tabName === 'saude' && perms.ratchet === false) tabName = 'painel';
  document.querySelectorAll('nav button[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.drawer-btn').forEach((b) => b.classList.toggle('active', b.dataset.nav === tabName));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('hidden', t.id !== `tab-${tabName}`));
  closeDrawer();
  if (tabName === 'invest' && typeof renderInvestDashboard === 'function') renderInvestDashboard();
  if (tabName === 'painel' && typeof renderFluxoChart === 'function' && fluxoCache.length) renderFluxoChart(fluxoCache);
  if (tabName === 'jarvis' && typeof renderAgentHub === 'function') { renderAgentHub(); loadChatSessionHistory(); }
  if (tabName === 'governanca' && typeof renderCodigoConduta === 'function') {
    renderCodigoConduta(); renderAgentesConfig(); renderAuditoriaList();
  }
  if (tabName === 'saude' && typeof renderHealthDashboard === 'function') renderHealthDashboard();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

// === AUTENTICAÇÃO & CARGA PRINCIPAL ===
async function initSession() {
  updatePrivacyUI();
  const savedCdi = localStorage.getItem('jarvis_last_cdi');
  const simCdiEl = document.getElementById('simCdi');
  if (savedCdi && simCdiEl) simCdiEl.value = Number(savedCdi).toFixed(2);

  const { data: { session } } = await db.auth.getSession();
  if (session) {
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('lData').value = todayISO();
    await loadAll(session.user);
  } else {
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('appShell').classList.add('hidden');
  }
}

async function loadAll(authUser) {
  const [
    usersRes, saldosRes, arqRes, radarRes, metasRes, diasRes,
    fluxoRes, lancRes, aportesRes, dirRes, prioRes,
    agentesRes, codigoRes, auditRes
  ] = await Promise.all([
    db.from('usuarios').select('*').order('nome', { ascending: true }),
    db.from('vw_saldos_e_limites').select('*').order('ordem_exibicao', { ascending: true }),
    db.from('carteiras').select('*').eq('ativa', false).order('nome', { ascending: true }),
    db.from('vw_radar_vencimentos').select('*'),
    db.from('vw_painel_metas_mes').select('*').order('pct_consumido', { ascending: false }),
    db.from('vw_dias_no_plano').select('*').maybeSingle(),
    db.from('vw_fluxo_mensal_carteiras').select('*').order('mes_fatura', { ascending: true }),
    db.from('lancamentos').select('id, carteira_id, data_compra, mes_fatura, categoria, descricao, valor, tipo, planejado, parcela_atual, total_parcelas, grupo_parcelamento, carteiras:carteira_id(nome)').order('data_compra', { ascending: false }).order('criado_em', { ascending: false }).limit(60),
    db.from('lancamentos').select('id, data_compra, valor, tipo, descricao, carteiras:carteira_id(nome), dest:carteira_destino_id(nome)').in('tipo', ['APORTE_RESERVA', 'APORTE_INVESTIMENTO']).order('data_compra', { ascending: false }).order('criado_em', { ascending: false }).limit(12),
    db.from('diretrizes_jarvis').select('*').eq('ativa', true).order('atualizado_em', { ascending: false }),
    db.from('mapa_prioridades').select('*').neq('status', 'CONCLUIDO').order('prioridade', { ascending: true }),
    db.from('agentes_conselho').select('*').order('nivel_desempate', { ascending: true }),
    db.from('codigo_conduta').select('*').order('ordem', { ascending: true }),
    db.from('auditoria_conselho').select('*').order('criado_em', { ascending: false }).limit(120)
  ]);

  usuariosCache = usersRes.data || [];
  currentProfile = usuariosCache.find((u) => u.auth_user_id === authUser.id) || null;
  document.getElementById('userNameLabel').textContent = currentProfile ? currentProfile.nome : authUser.email;
  document.getElementById('profileWarning').classList.toggle('hidden', !!currentProfile);

  if (currentProfile) {
    document.getElementById('pTom').value = currentProfile.tom_ia || '';
    document.getElementById('pFoco').value = currentProfile.foco_alertas || '';
    const p = currentProfile.preferencias_ui || {};
    userPrefs = {
      tema: p.tema || 'jarvis-dark',
      accent: p.accent || '',
      custom: p.custom || { bg: '#0f172a', surface: '#1e293b', accent: '#3b82f6' },
      presets: Array.isArray(p.presets) ? p.presets : [],
      hideHints: Boolean(p.hideHints)
    };
    if (typeof syncThemeFormUI === 'function') syncThemeFormUI();
    applyTheme(userPrefs);
    window.VoiceHub?.syncAttentionFromProfile?.(currentProfile.estado_atencao);
window.VoiceHub?.refreshPushStatusUI?.();
  }

  carteirasCache = saldosRes.data || [];
  arquivadasCache = arqRes.data || [];
  radarCache = radarRes.data || [];
  metasCache = metasRes.data || [];
  diasPlanoCache = diasRes.data;
  fluxoCache = fluxoRes.data || [];
  lancamentosCache = lancRes.data || [];
  aportesCache = aportesRes.data || [];
  prioCache = prioRes.data || [];
  agentesCache = (agentesRes.data && agentesRes.data.length) ? agentesRes.data : AGENT_FALLBACKS;
  codigoCondutaCache = codigoRes.data || [];
  auditoriaCache = auditRes.data || [];

  const media3 = typeof calcMediaUltimos3Aportes === 'function' ? calcMediaUltimos3Aportes() : 0;
  document.getElementById('simAporte').value = media3.toFixed(2);

 try { populateUserSelects(usuariosCache); populateWalletSelects(carteirasCache); } catch (e) { console.error(e); }
  try { applyPermissionsUI(); } catch (e) { console.error(e); }
  try { rerenderAllVisuals(); } catch (e) { console.error(e); }
  try { renderDiretrizes(dirRes.data || []); renderPrioridades(prioCache); renderPermissoes(usuariosCache); } catch (e) { console.error(e); }
  try { renderAgentHub(); renderCodigoConduta(); renderAgentesConfig(); renderAuditoriaList(); loadChatSessionHistory(); } catch (e) { console.error(e); }
  try { if (typeof loadHealthData === 'function') await loadHealthData(); } catch (e) { console.error(e); }
  try { if (typeof checkSharedInbox === 'function') await checkSharedInbox(); } catch (e) { console.error(e); }
}

function rerenderAllVisuals() {
  renderKPIs(carteirasCache, fluxoCache, diasPlanoCache);
  renderRadar(radarCache);
  renderMetas(metasCache);
  renderFluxoChart(fluxoCache);
  renderRecent(lancamentosCache.slice(0, 10));
  renderExtrato();
  renderCarteiras(carteirasCache);
  renderArquivadas(arquivadasCache);
  renderInvestDashboard();
}

function populateUserSelects(users) {
  const opts = '<option value="">Conjunta / Casal</option>' +
    users.map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join('');
  document.getElementById('cTitular').innerHTML = opts;
  document.getElementById('fResp').innerHTML = opts;
  document.getElementById('ewTitular').innerHTML = opts;
}

function populateWalletSelects(list) {
  const opts = list.map((c) => `<option value="${c.id}" data-tipo="${c.tipo}">${esc(c.nome)} (${esc(c.instituicao)} · ${c.tipo})</option>`).join('');
  document.getElementById('lCarteira').innerHTML = opts || '<option value="">Cadastre uma carteira primeiro</option>';
  document.getElementById('lDestino').innerHTML = opts;
  document.getElementById('fCarteira').innerHTML = '<option value="">Selecionar depois</option>' + opts;
  document.getElementById('elCart').innerHTML = opts;
  document.getElementById('extFilterCart').innerHTML = '<option value="">Todas as carteiras</option>' + opts;
  if (typeof toggleLancFields === 'function') toggleLancFields();
}

// === INICIALIZAÇÃO SEGURA APÓS TODOS OS MÓDULOS CARREGAREM ===
document.addEventListener('DOMContentLoaded', () => {
  renderBankSwatches('newBankSwatches', 'cCor');
  renderBankSwatches('editBankSwatches', 'ewCor');

  document.getElementById('btnPrivacy')?.addEventListener('click', () => {
    privacyMode = !privacyMode;
    updatePrivacyUI();
    rerenderAllVisuals();
  });
  document.getElementById('btnOpenMenu')?.addEventListener('click', openDrawer);
  document.getElementById('navMenuBtn')?.addEventListener('click', openDrawer);
  document.getElementById('btnCloseMenu')?.addEventListener('click', closeDrawer);
  document.getElementById('menuDrawer')?.addEventListener('click', (e) => {
    if (e.target.id === 'menuDrawer') closeDrawer();
  });
  document.querySelectorAll('nav button[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('.drawer-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.nav));
  });
  document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPass').value;
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) showMsg('loginMsg', `Erro: ${error.message}`, false);
    else initSession();
  });
  document.getElementById('btnLogout')?.addEventListener('click', async () => {
    await db.auth.signOut();
    initSession();
  });
  document.getElementById('btnRefresh')?.addEventListener('click', () => initSession());

  initSession();
});
