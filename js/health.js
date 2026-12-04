// === R.A.T.C.H.E.T. 3.0 — MOTOR CLÍNICO MULTI-ETÁRIO, MORFOMÉTRICO & CIRCADIANO ===
let perfisSaudeCache = [];
let diarioSaudeCache = [];
let rotinasSaudeCache = [];
let rotinasBasaisCache = [];
let circadianCache = [];
let vacinasCache = [];
let activeHealthProfileId = localStorage.getItem('jarvis_active_health_profile') || null;
let avatarAutoSpin = true;
let avatarSide = 'FRONT'; // 'FRONT' | 'BACK'
let avatarSpinTimer = null;

function _escH(s) {
  return typeof esc === 'function'
    ? esc(s)
    : String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function todayBelemISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
}

function nowBelemTimeHHMM() {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Belem',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date());
}

function getActiveHealthProfile() {
  if (!perfisSaudeCache.length) return null;
  const found = perfisSaudeCache.find((p) => p.id === activeHealthProfileId);
  if (found) return found;
  const titular = perfisSaudeCache.find((p) => /titular/i.test(p.relacao || '')) || perfisSaudeCache[0];
  activeHealthProfileId = titular.id;
  return titular;
}

function isFemaleProfile(p) {
  if (!p) return false;
  if (String(p.sexo_biologico || '').toUpperCase() === 'F') return true;
  if (String(p.sexo_fetal || '').toUpperCase() === 'F') return true;
  return /let[ií]cia|noiva|esposa|m[aã]e|irm[aã]|filha/i.test(`${p.nome || ''} ${p.relacao || ''}`);
}

async function loadHealthData() {
  const [pRes, dRes, rRes, bRes, cRes, vRes] = await Promise.all([
    db.from('perfis_saude').select('*').eq('ativo', true).order('criado_em', { ascending: true }),
    db.from('diario_saude').select('*').order('data_registro', { ascending: false }).order('criado_em', { ascending: false }).limit(250),
    db.from('rotinas_proativas').select('*').order('criado_em', { ascending: true }),
    db.from('rotinas_basais_perfil').select('*').eq('ativo', true),
    db.from('registros_circadianos').select('*').order('data_referencia', { ascending: false }).limit(90),
    db.from('carteira_vacinal').select('*').order('status', { ascending: true }).order('data_prevista', { ascending: true })
  ]);

  perfisSaudeCache = pRes.data || [];
  diarioSaudeCache = dRes.data || [];
  rotinasSaudeCache = rRes.data || [];
  rotinasBasaisCache = bRes.data || [];
  circadianCache = cRes.data || [];
  vacinasCache = vRes.data || [];
  renderHealthDashboard();
}

window.selectHealthProfile = (id) => {
  activeHealthProfileId = id;
  localStorage.setItem('jarvis_active_health_profile', id);
  renderHealthDashboard();
};

// === 1. MOTOR MULTI-ETÁRIO & ESTÁGIO DO CICLO DE VIDA (-9 MESES A 100+ ANOS) ===
function computeLifecycleStage(profile) {
  const hoje = new Date(`${todayBelemISO()}T12:00:00`);

  if (profile.is_feto) {
    let dum = profile.dum_gestacional ? new Date(`${profile.dum_gestacional}T12:00:00`) : null;
    if (!dum && profile.data_provavel_parto) {
      const dpp = new Date(`${profile.data_provavel_parto}T12:00:00`);
      dum = new Date(dpp.getTime() - 280 * 86400000);
    }
    const diasGest = dum ? Math.max(14, Math.floor((hoje - dum) / 86400000)) : 84;
    const semanas = Math.min(42, Math.max(4, Math.floor(diasGest / 7)));
    const diasResto = diasGest % 7;
    // Estimativa aproximada de comprimento céfalo-podálico (cm)
    const compCm = semanas <= 20
      ? Math.max(0.5, Number(((semanas - 4) * 1.5).toFixed(1)))
      : Number((25 + (semanas - 20) * 1.3).toFixed(1));
    return {
      stage: 'FETO',
      label: `Gestação · ${semanas}s ${diasResto}d (~${compCm} cm)`,
      semanasGestacionais: semanas,
      ageYears: 0,
      ageMonths: 0
    };
  }

  let semanasGest = 0;
  if (profile.gestante_ativa) {
    const dum = profile.dum_gestacional
      ? new Date(`${profile.dum_gestacional}T12:00:00`)
      : profile.data_provavel_parto
        ? new Date(new Date(`${profile.data_provavel_parto}T12:00:00`).getTime() - 280 * 86400000)
        : null;
    if (dum) semanasGest = Math.min(42, Math.max(4, Math.floor((hoje - dum) / (7 * 86400000))));
  }

  if (!profile.data_nascimento) {
    return {
      stage: profile.gestante_ativa ? 'GESTANTE' : 'ADULTO',
      label: profile.gestante_ativa ? `Gestante (${semanasGest || '?'} sem)` : 'Idade não informada',
      semanasGestacionais: semanasGest,
      ageYears: 25,
      ageMonths: 300
    };
  }

  const nasc = new Date(`${profile.data_nascimento}T12:00:00`);
  const diffDays = Math.max(0, Math.floor((hoje - nasc) / 86400000));
  const ageYears = Math.floor(diffDays / 365.25);
  const ageMonths = Math.floor(diffDays / 30.4375);

  if (ageMonths < 24) {
    return { stage: 'LACTENTE', label: `${ageMonths} ${ageMonths === 1 ? 'mês' : 'meses'} (Lactente)`, semanasGestacionais: 0, ageYears, ageMonths };
  }
  if (ageYears < 12) {
    return { stage: 'CRIANCA', label: `${ageYears} anos (Infância)`, semanasGestacionais: 0, ageYears, ageMonths };
  }
  if (ageYears < 18) {
    return { stage: 'ADOLESCENTE', label: `${ageYears} anos (Adolescência)`, semanasGestacionais: 0, ageYears, ageMonths };
  }
  if (profile.gestante_ativa) {
    return { stage: 'GESTANTE', label: `${ageYears} anos · Gestante (${semanasGest} sem)`, semanasGestacionais: semanasGest, ageYears, ageMonths };
  }
  if (ageYears >= 60) {
    return { stage: 'IDOSO', label: `${ageYears} anos (Longevidade)`, semanasGestacionais: 0, ageYears, ageMonths };
  }
  return {
    stage: ageYears >= 40 ? 'ADULTO_MADURO' : 'ADULTO_JOVEM',
    label: `${ageYears} anos`,
    semanasGestacionais: 0,
    ageYears,
    ageMonths
  };
}

// === 2. MOTOR MORFOMÉTRICO & PATOLÓGICO DO AVATAR (COM "VERSÃO CURINGA") ===
const ANATOMY_HOTSPOTS = [
  { id: 'head', label: 'Cabeça / Seios Nasais', side: 'FRONT', x: 100, y: 27, rx: 14, ry: 15, re: /cabe[cç]a|cefaleia|enxaqueca|tontura|sinusite|rinite|febre/i },
  { id: 'thyroid', label: 'Região Cervical / Tireoide', side: 'FRONT', x: 100, y: 50, rx: 11, ry: 8, re: /tireoide|tsh|garganta|pesco[cç]o anterior/i },
  { id: 'nape', label: 'Nuca / Cervical (Alerta PA)', side: 'BACK', x: 100, y: 41, rx: 14, ry: 11, re: /nuca|cervical|pesco[cç]o|hipertens|press[aã]o alta/i },
  { id: 'chest', label: 'Tórax / Cardiorrespiratório', side: 'FRONT', x: 100, y: 84, rx: 22, ry: 18, re: /peito|t[oó]rax|falta de ar|palpita|taquicardia|tosse/i },
  { id: 'abdomen', label: 'Abdômen / Pelve / Trânsito', side: 'FRONT', x: 100, y: 132, rx: 21, ry: 22, re: /abd[oô]m|est[oô]mago|barriga|c[oó]lica|n[aá]usea|intestin|pris[aã]o de ventre|constipa|h[eé]rnia|di[aá]stase|menstrua/i },
  { id: 'lumbar', label: 'Coluna / Região Lombar', side: 'BACK', x: 100, y: 118, rx: 21, ry: 24, re: /lombar|costas|coluna|escoliose|cifose|rim|dorsal/i },
  { id: 'arm_l', label: 'Ombro / Braço Esquerdo', side: 'FRONT', x: 52, y: 96, rx: 12, ry: 28, re: /ombro|bra[cç]o|cotovelo|punho|m[aã]o/i },
  { id: 'arm_r', label: 'Ombro / Braço Direito', side: 'BACK', x: 148, y: 96, rx: 12, ry: 28, re: /ombro|bra[cç]o|cotovelo|punho|m[aã]o/i },
  { id: 'leg_r', label: 'Joelho / Panturrilha / Membro Inferior', side: 'FRONT', x: 84, y: 215, rx: 14, ry: 36, re: /joelho|perna|coxa|tornozelo|p[eé]|panturrilha/i },
];

function detectActiveHotspots(registros) {
  const cutoff = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const recentes = registros.filter((r) => String(r.data_registro || '') >= cutoff);
  const alerts = new Map();

  for (const r of recentes) {
    const txt = `${r.categoria || ''} ${r.titulo || ''} ${r.detalhes || ''} ${r.regiao_anatomica || ''}`;
    const isHighBp = r.categoria === 'PRESSAO_ARTERIAL' && Number(r.valor_numerico || 0) >= 135;
    const isSymptom = r.categoria === 'SINTOMA' || r.gravidade === 'ALTA' || r.gravidade === 'MEDIA' || isHighBp;
    if (!isSymptom) continue;

    for (const spot of ANATOMY_HOTSPOTS) {
      if (spot.re.test(txt) || (isHighBp && spot.id === 'nape')) {
        alerts.set(spot.id, {
          ...spot,
          motivo: isHighBp ? `PA ${r.valor_numerico}/${r.valor_secundario || '?'} mmHg` : r.titulo,
          severidade: r.gravidade === 'ALTA' || isHighBp ? 'ALTA' : 'MEDIA',
        });
      }
    }
  }
  return Array.from(alerts.values());
}

function buildFetusOverlaySvg(semanas, sexoFetal) {
  const fColor = sexoFetal === 'F' ? '#f9a8d4' : sexoFetal === 'M' ? '#7dd3fc' : '#f8fafc';
  const fGlow = sexoFetal === 'F' ? 'rgba(244,114,182,0.55)' : sexoFetal === 'M' ? 'rgba(56,189,248,0.55)' : 'rgba(248,250,252,0.55)';
  const scale = Math.min(1.15, Math.max(0.28, (semanas || 12) / 36));
  return `
    <g transform="translate(100, 134) scale(${scale.toFixed(2)})" style="filter:drop-shadow(0 0 8px ${fGlow})">
      <ellipse cx="0" cy="0" rx="22" ry="26" fill="none" stroke="${fColor}" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.7"/>
      <circle cx="-3" cy="-9" r="7.5" fill="${fColor}" opacity="0.88"/>
      <path d="M-2 -2 C8 -2 12 8 6 15 C1 19 -8 16 -8 9 C-8 4 -5 0 -2 -2 Z" fill="${fColor}" opacity="0.82"/>
      <path d="M5 12 C11 14 10 20 3 19" fill="none" stroke="${fColor}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>
    </g>`;
}

function buildParametricAvatarSvg(profile, lifecycle, side, activeSpots, lastBio, hasConstipation) {
  const adaptada = profile.usar_anatomia_adaptada !== false;
  const mostrarSinais = profile.mostrar_sinais_alerta !== false;
  const female = isFemaleProfile(profile);

  // Caso especial: perfil é o FETO (renderiza silhueta materna translúcida + feto colorido lá dentro)
  if (lifecycle.stage === 'FETO') {
    const fetoSvg = buildFetusOverlaySvg(lifecycle.semanasGestacionais, profile.sexo_fetal);
    return `
      <svg viewBox="0 0 200 300" style="width:100%;max-width:210px;height:auto">
        <ellipse cx="100" cy="134" rx="76" ry="13" fill="none" stroke="#f472b6" stroke-width="1" opacity="0.35"/>
        <ellipse cx="100" cy="276" rx="64" ry="10" fill="none" stroke="#f472b6" stroke-width="1.2" opacity="0.45"/>
        <path d="M100 12 C111 12 117 20 117 30 C117 39 112 46 106 49 L107 57 C124 60 135 68 139 83 L152 135 C154 142 147 145 144 139 L131 94 L128 118 C134 132 134 148 126 160 L124 215 L121 278 C121 285 112 285 111 278 L104 186 L96 186 L89 278 C88 285 79 285 79 278 L76 215 L74 160 C66 148 66 132 72 118 L69 94 L56 139 C53 145 46 142 48 135 L61 83 C65 68 76 60 93 57 L94 49 C88 46 83 39 83 30 C83 20 89 12 100 12 Z"
              fill="rgba(244,114,182,0.12)" stroke="#f472b6" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.7"/>
        ${fetoSvg}
      </svg>`;
  }

  // Arquétipo Bebê (0 a 23 meses)
  if (lifecycle.stage === 'LACTENTE') {
    const bColor = female ? '#f472b6' : '#38bdf8';
    return `
      <svg viewBox="0 0 200 260" style="width:100%;max-width:190px;height:auto;filter:drop-shadow(0 0 10px ${bColor}55)">
        <ellipse cx="100" cy="232" rx="54" ry="9" fill="none" stroke="${bColor}" stroke-width="1.3" opacity="0.55"/>
        <circle cx="100" cy="54" r="24" fill="${bColor}33" stroke="${bColor}" stroke-width="1.8"/>
        <path d="M74 84 C60 94 52 114 56 128 C59 135 67 132 68 124 L74 106 L74 154 C74 168 82 174 86 174 L84 214 C84 222 95 222 96 214 L98 176 L102 176 L104 214 C105 222 116 222 116 214 L114 174 C118 174 126 168 126 154 L126 106 L132 124 C133 132 141 135 144 128 C148 114 140 94 126 84 Z"
              fill="${bColor}33" stroke="${bColor}" stroke-width="1.8"/>
      </svg>`;
  }

  const c1 = female ? '#f472b6' : '#38bdf8';
  const c2 = female ? '#db2777' : '#0284c7';
  const glow = female ? 'rgba(236,72,153,0.42)' : 'rgba(6,182,212,0.42)';

  // Parâmetros morfométricos (se adaptada=false, usa proporções neutras da "Versão Curinga")
  const alt = Number(profile.altura_cm || (female ? 162 : 172));
  const env = Number(profile.envergadura_cm || alt);
  const apeRatio = adaptada && alt > 80 ? Math.min(1.16, Math.max(0.90, env / alt)) : 1.0;

  const peso = lastBio?.valor_numerico ? Number(lastBio.valor_numerico) : (female ? 60 : 72);
  const imc = alt > 80 ? peso / Math.pow(alt / 100, 2) : 22.5;
  const gc = lastBio?.dados_extras?.gordura_pct ? Number(lastBio.dados_extras.gordura_pct) : null;

  // Fator de volume corporal e abdômen
  const volFactor = adaptada ? Math.min(1.42, Math.max(0.84, imc / 22.5)) : 1.0;
  const shoulderW = (female ? 35 : 42) * (adaptada ? Math.min(1.22, Math.max(0.88, volFactor * 0.96)) : 1.0);
  const waistW = (female ? 24 : 28) * volFactor;
  const hipW = (female ? 34 : 29) * volFactor;
  const armLen = 54 * apeRatio;
  const childScale = lifecycle.stage === 'CRIANCA' ? 0.82 : lifecycle.stage === 'ADOLESCENTE' ? 0.92 : 1.0;

  // Desvio de coluna (escoliose / cifose) quando anatomia adaptada está ativa
  const cobb = adaptada ? Number(profile.desvio_coluna_graus || 0) : 0;
  const tipoDesvio = adaptada ? String(profile.tipo_desvio_coluna || 'NENHUM').toUpperCase() : 'NENHUM';
  const shoulderTilt = tipoDesvio === 'ESCOLIOSE' && cobb > 0 ? Math.min(8, cobb * 0.25) * (side === 'BACK' ? -1 : 1) : 0;
  const spineCurveX = tipoDesvio === 'ESCOLIOSE' && cobb > 0 ? Math.min(10, cobb * 0.32) * (side === 'BACK' ? -1 : 1) : 0;
  const cifoseCurve = tipoDesvio === 'CIFOSE' || (lifecycle.stage === 'IDOSO' && adaptada && cobb > 0) ? Math.min(8, (cobb || 15) * 0.22) : 0;

  const sL = 100 - shoulderW;
  const sR = 100 + shoulderW;
  const wL = 100 - waistW;
  const wR = 100 + waistW;
  const hL = 100 - hipW;
  const hR = 100 + hipW;
  const handLx = Math.max(12, sL - 14 * apeRatio);
  const handRx = Math.min(188, sR + 14 * apeRatio);
  const handY = 85 + armLen;

  const bodyPath = `
    M100 12
    C111 12 118 20 118 30
    C118 39 112 46 106 49
    L107 57
    C${(100 + shoulderW * 0.65).toFixed(1)} 59 ${sR.toFixed(1)} ${(68 + shoulderTilt).toFixed(1)} ${(sR + 3).toFixed(1)} ${(83 + shoulderTilt).toFixed(1)}
    L${handRx.toFixed(1)} ${handY.toFixed(1)}
    C${(handRx + 2).toFixed(1)} ${(handY + 7).toFixed(1)} ${(handRx - 6).toFixed(1)} ${(handY + 9).toFixed(1)} ${(handRx - 8).toFixed(1)} ${(handY + 2).toFixed(1)}
    L${(sR - 8).toFixed(1)} ${(94 + shoulderTilt).toFixed(1)}
    L${wR.toFixed(1)} 124
    C${(hR + 2).toFixed(1)} 138 ${(hR + 1).toFixed(1)} 150 ${(hR - 3).toFixed(1)} 162
    L${(100 + hipW * 0.72).toFixed(1)} 216
    L${(100 + hipW * 0.62).toFixed(1)} 279
    C${(100 + hipW * 0.62).toFixed(1)} 286 ${(100 + hipW * 0.32).toFixed(1)} 286 ${(100 + hipW * 0.30).toFixed(1)} 279
    L104 184 L96 184
    L${(100 - hipW * 0.30).toFixed(1)} 279
    C${(100 - hipW * 0.32).toFixed(1)} 286 ${(100 - hipW * 0.62).toFixed(1)} 286 ${(100 - hipW * 0.62).toFixed(1)} 279
    L${(100 - hipW * 0.72).toFixed(1)} 216
    L${(hL + 3).toFixed(1)} 162
    C${(hL - 1).toFixed(1)} 150 ${(hL - 2).toFixed(1)} 138 ${wL.toFixed(1)} 124
    L${(sL + 8).toFixed(1)} ${(94 - shoulderTilt).toFixed(1)}
    L${(handLx + 8).toFixed(1)} ${(handY + 2).toFixed(1)}
    C${(handLx + 6).toFixed(1)} ${(handY + 9).toFixed(1)} ${(handLx - 2).toFixed(1)} ${(handY + 7).toFixed(1)} ${handLx.toFixed(1)} ${handY.toFixed(1)}
    L${(sL - 3).toFixed(1)} ${(83 - shoulderTilt).toFixed(1)}
    C${sL.toFixed(1)} ${(68 - shoulderTilt).toFixed(1)} ${(100 - shoulderW * 0.65).toFixed(1)} 59 93 57
    L94 49
    C88 46 82 39 82 30
    C82 20 89 12 100 12 Z`;

  // Geometria abdominal diferenciada (Gestação, Hérnia Umbilical/Diástase, Adiposo ou Estufamento transitório)
  let specialAbdomenSvg = '';
  const perfAbd = String(profile.perfil_abdominal || 'PADRAO').toUpperCase();
  if (side === 'FRONT') {
    if (profile.gestante_ativa || perfAbd === 'GESTACIONAL') {
      const rGest = adaptada ? Math.min(28, 12 + (lifecycle.semanasGestacionais || 16) * 0.42) : 20;
      specialAbdomenSvg += `<ellipse cx="100" cy="134" rx="${rGest.toFixed(1)}" ry="${(rGest * 1.12).toFixed(1)}" fill="${c1}33" stroke="${c1}" stroke-width="1.5"/>`;
      if (adaptada && lifecycle.semanasGestacionais >= 8) {
        specialAbdomenSvg += buildFetusOverlaySvg(lifecycle.semanasGestacionais, 'INDEFINIDO');
      }
    } else if (adaptada && perfAbd === 'HERNIA_DIASTASE') {
      // Contorno circular baixo na região umbilical/infraumbilical (hérnia + diástase)
      specialAbdomenSvg += `
        <path d="M95 104 L95 146 M105 104 L105 146" stroke="${c1}" stroke-width="1" stroke-dasharray="2 2" opacity="0.65"/>
        <circle cx="100" cy="138" r="11" fill="${c1}35" stroke="${c1}" stroke-width="1.6"/>`;
    } else if (adaptada && (perfAbd === 'ADIPOSO' || (gc && gc > 26) || imc > 27.5)) {
      const rAdip = Math.min(27, Math.max(17, waistW * 0.85));
      specialAbdomenSvg += `<ellipse cx="100" cy="131" rx="${rAdip.toFixed(1)}" ry="19" fill="${c1}22" stroke="${c1}" stroke-width="1.1" stroke-dasharray="3 2"/>`;
    }
    if (adaptada && hasConstipation) {
      specialAbdomenSvg += `<ellipse cx="100" cy="136" rx="22" ry="15" fill="rgba(245,158,11,0.22)" stroke="#fbbf24" stroke-width="1.3" stroke-dasharray="3 2"/>`;
    }
  }

  const sideDetails = side === 'BACK'
    ? `<path d="M100 55 Q${(100 + spineCurveX).toFixed(1)} 95 ${(100 - spineCurveX * 0.6).toFixed(1)} 128 T100 156" fill="none" stroke="${c1}" stroke-width="1.8" stroke-dasharray="3 3" opacity="0.8"/>
       ${cifoseCurve > 0 ? `<ellipse cx="100" cy="84" rx="22" ry="${(14 + cifoseCurve).toFixed(1)}" fill="none" stroke="#fbbf24" stroke-width="1.2" stroke-dasharray="2 2" opacity="0.75"/>` : ''}
       <path d="M${(100 - shoulderW * 0.42).toFixed(1)} ${(74 - shoulderTilt).toFixed(1)} Q100 84 ${(100 + shoulderW * 0.42).toFixed(1)} ${(74 + shoulderTilt).toFixed(1)}" fill="none" stroke="${c1}" stroke-width="1.2" opacity="0.55"/>`
    : `<circle cx="100" cy="84" r="9" fill="none" stroke="${c1}" stroke-width="1.1" opacity="0.5"/>
       <path d="M86 72 L100 88 L114 72" fill="none" stroke="${c1}" stroke-width="1.1" opacity="0.5"/>`;

  const spotsForThisSide = mostrarSinais ? activeSpots.filter((s) => s.side === side) : [];
  const hotspotsSvg = spotsForThisSide.map((s) => `
    <g>
      <ellipse cx="${s.x}" cy="${s.y}" rx="${s.rx + 6}" ry="${s.ry + 6}" fill="rgba(239,68,68,0.24)">
        <animate attributeName="opacity" values="0.2;0.78;0.2" dur="1.6s" repeatCount="indefinite"/>
      </ellipse>
      <ellipse cx="${s.x}" cy="${s.y}" rx="${s.rx}" ry="${s.ry}" fill="rgba(239,68,68,0.52)" stroke="#fca5a5" stroke-width="1.5"/>
    </g>`).join('');

  return `
    <svg viewBox="0 0 200 300" style="width:100%;max-width:210px;height:auto;filter:drop-shadow(0 0 12px ${glow})">
      <defs>
        <linearGradient id="holoGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${c1}" stop-opacity="0.42"/>
          <stop offset="50%" stop-color="${c2}" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="${c1}" stop-opacity="0.38"/>
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="56" rx="74" ry="12" fill="none" stroke="${c1}" stroke-width="1.2" opacity="0.45"/>
      <ellipse cx="100" cy="124" rx="84" ry="14" fill="none" stroke="${c1}" stroke-width="1.4" opacity="0.55"/>
      <ellipse cx="100" cy="196" rx="78" ry="13" fill="none" stroke="${c1}" stroke-width="1.2" opacity="0.45"/>
      <ellipse cx="100" cy="276" rx="68" ry="11" fill="none" stroke="${c1}" stroke-width="1.5" opacity="0.6"/>
      <g transform="translate(100,150) scale(${childScale}) translate(-100,-150)">
        <path d="${bodyPath}" fill="url(#holoGrad)" stroke="${c1}" stroke-width="1.8"/>
        ${sideDetails}
        ${specialAbdomenSvg}
        ${hotspotsSvg}
      </g>
    </svg>`;
}

function ensureAvatarSpinLoop() {
  if (avatarSpinTimer) return;
  let angle = 0;
  avatarSpinTimer = setInterval(() => {
    if (!avatarAutoSpin) return;
    const inner = document.getElementById('hAvatarRotator');
    if (!inner) return;
    angle = (angle + 2) % 360;
    const nextSide = angle < 180 ? 'FRONT' : 'BACK';
    const localTilt = angle < 180 ? (angle - 90) * 0.36 : (angle - 270) * 0.36;
    inner.style.transform = `perspective(700px) rotateY(${localTilt.toFixed(1)}deg)`;
    if (nextSide !== avatarSide) {
      avatarSide = nextSide;
      const active = getActiveHealthProfile();
      if (active) {
        const regPerfil = diarioSaudeCache.filter((d) => d.perfil_saude_id === active.id);
        const spots = detectActiveHotspots(regPerfil);
        const lastBio = regPerfil.find((r) => r.categoria === 'BIOIMPEDANCIA' && r.valor_numerico);
        const hasConstip = regPerfil.slice(0, 8).some((r) => /pris[aã]o de ventre|constipa|estufamento/i.test(`${r.titulo} ${r.detalhes || ''}`));
        inner.innerHTML = buildParametricAvatarSvg(active, computeLifecycleStage(active), avatarSide, spots, lastBio, hasConstip);
        const lbl = document.getElementById('hAvatarSideBadge');
        if (lbl) lbl.textContent = avatarSide === 'FRONT' ? 'Vista Anterior (Frente)' : 'Vista Posterior (Costas)';
      }
    }
  }, 90);
}

window.toggleAvatarSpin = () => {
  avatarAutoSpin = !avatarAutoSpin;
  const btn = document.getElementById('btnAvatarSpin');
  if (btn) btn.textContent = avatarAutoSpin ? '⏸ Pausar Giro' : '▶ Girar';
};

window.flipAvatarView = () => {
  avatarSide = avatarSide === 'FRONT' ? 'BACK' : 'FRONT';
  const active = getActiveHealthProfile();
  if (!active) return;
  const inner = document.getElementById('hAvatarRotator');
  const regPerfil = diarioSaudeCache.filter((d) => d.perfil_saude_id === active.id);
  const spots = detectActiveHotspots(regPerfil);
  const lastBio = regPerfil.find((r) => r.categoria === 'BIOIMPEDANCIA' && r.valor_numerico);
  const hasConstip = regPerfil.slice(0, 8).some((r) => /pris[aã]o de ventre|constipa|estufamento/i.test(`${r.titulo} ${r.detalhes || ''}`));
  if (inner) {
    inner.style.transform = 'perspective(700px) rotateY(0deg)';
    inner.innerHTML = buildParametricAvatarSvg(active, computeLifecycleStage(active), avatarSide, spots, lastBio, hasConstip);
  }
  const lbl = document.getElementById('hAvatarSideBadge');
  if (lbl) lbl.textContent = avatarSide === 'FRONT' ? 'Vista Anterior (Frente)' : 'Vista Posterior (Costas)';
};

window.toggleProfileVisualPref = async (field) => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const nextVal = !(active[field] !== false);
  const { error } = await db.from('perfis_saude').update({ [field]: nextVal, atualizado_em: new Date().toISOString() }).eq('id', active.id);
  if (error) return alert(`Erro: ${error.message}`);
  await loadHealthData();
};

// === 3. CRONOBIOLOGIA CIRCADIANA (BORBÉLY), SONO 0H, SESTAS & WELLNESS ===
function parseHHMMToMinutes(hhmm) {
  const m = String(hhmm || '06:30').match(/(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : 390;
}

function minutesToHHMM(totalMins) {
  const norm = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = String(Math.floor(norm / 60)).padStart(2, '0');
  const m = String(norm % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function computeCircadianStatus(profile, circRows, rotinasBasais) {
  const hoje = todayBelemISO();
  const dow = new Date(`${hoje}T12:00:00`).getDay();
  const tipoDia = dow === 0 ? 'DOMINGO' : dow === 6 ? 'SABADO' : 'DIA_UTIL';
  const molde = rotinasBasais.find((b) => b.tipo_dia === tipoDia) || rotinasBasais[0] || {
    horario_acordar_ideal: '06:30',
    horario_dormir_ideal: '22:30',
    meta_sono_horas: 7.5
  };

  const todayRow = circRows.find((c) => c.data_referencia === hoje) || null;
  const recent7 = circRows.slice(0, 7);
  const metaSono = Number(molde.meta_sono_horas || profile.metas_saude?.sono_horas || 7.5);

  // Saldo semanal de dívida de sono
  let sleepDebtHours = 0;
  for (const r of recent7) {
    if (r.duracao_sono_horas != null) {
      sleepDebtHours += (Number(r.duracao_sono_horas) - metaSono);
    }
  }

  // Cálculo do horário ideal para dormir hoje (Processo S + Processo C + Sestas + Privação)
  const idealWakeMins = parseHHMMToMinutes(molde.horario_acordar_ideal);
  let realWakeMins = idealWakeMins;
  let wakeLabel = `${String(molde.horario_acordar_ideal).slice(0, 5)} (molde basal)`;

  if (todayRow?.horario_acordar_real) {
    const dt = new Date(todayRow.horario_acordar_real);
    const str = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hour12: false }).format(dt);
    realWakeMins = parseHHMMToMinutes(str);
    wakeLabel = `${str}${todayRow.despertar_provisorio ? ' (provisório)' : ''}`;
  }

  const socialJetlagMins = Math.abs(realWakeMins - idealWakeMins);
  // Janela biológica de vigília: ~15h45 (945 min) após o despertar real
  let targetBedMins = realWakeMins + 945;

  // Compensação por privação total (0h) ou noite ruim (<6/10)
  const dormiuZero = todayRow && Number(todayRow.duracao_sono_horas) === 0;
  if (dormiuZero) {
    targetBedMins -= 75; // Protocolo de contenção: rebate de ondas lentas N3 1h15 mais cedo
  } else if (todayRow?.nota_sono != null && Number(todayRow.nota_sono) <= 5) {
    targetBedMins -= 35;
  }

  // Compensação por cochilos/sestas diurnos (descarga parcial de adenosina)
  const cochilos = Array.isArray(todayRow?.cochilos_json) ? todayRow.cochilos_json : [];
  const totalNapMins = cochilos.reduce((acc, n) => acc + Number(n.duracao_min || 0), 0);
  if (totalNapMins >= 40) {
    targetBedMins += Math.min(50, Math.round(totalNapMins * 0.45));
  }

  const idealBedtimeToday = minutesToHHMM(targetBedMins);
  const windDownTime = minutesToHHMM(targetBedMins - 45);
  const caffeineCutoff = minutesToHHMM(targetBedMins - 540); // 9h antes do sono

  return {
    molde,
    todayRow,
    wakeLabel,
    idealBedtimeToday,
    windDownTime,
    caffeineCutoff,
    socialJetlagMins,
    sleepDebtHours: Number(sleepDebtHours.toFixed(1)),
    dormiuZero,
    totalNapMins
  };
}

function buildCircadianClockSvg(circStatus) {
  const idealBed = parseHHMMToMinutes(circStatus.idealBedtimeToday);
  const wakeStr = circStatus.wakeLabel.slice(0, 5);
  const wakeM = parseHHMMToMinutes(wakeStr);

  const minToCoord = (m, r) => {
    const ang = ((m / 1440) * 2 * Math.PI) - Math.PI / 2;
    return { x: (90 + r * Math.cos(ang)).toFixed(1), y: (90 + r * Math.sin(ang)).toFixed(1) };
  };

  const pWake = minToCoord(wakeM, 66);
  const pWind = minToCoord(parseHHMMToMinutes(circStatus.windDownTime), 66);
  const pBed = minToCoord(idealBed, 66);

  return `
    <svg viewBox="0 0 180 180" style="width:148px;height:148px">
      <circle cx="90" cy="90" r="66" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="10"/>
      <circle cx="90" cy="90" r="50" fill="none" stroke="rgba(56,189,248,0.18)" stroke-width="4" stroke-dasharray="3 3"/>
      <text x="90" y="16" text-anchor="middle" fill="#94a3b8" font-size="9">00h</text>
      <text x="166" y="93" text-anchor="middle" fill="#94a3b8" font-size="9">06h</text>
      <text x="90" y="172" text-anchor="middle" fill="#94a3b8" font-size="9">12h</text>
      <text x="14" y="93" text-anchor="middle" fill="#94a3b8" font-size="9">18h</text>
      <!-- Marcadores: Despertar (verde), Desaceleração (âmbar), Dormir Hoje (índigo) -->
      <circle cx="${pWake.x}" cy="${pWake.y}" r="5.5" fill="#10b981"/>
      <circle cx="${pWind.x}" cy="${pWind.y}" r="4.5" fill="#f59e0b"/>
      <circle cx="${pBed.x}" cy="${pBed.y}" r="6" fill="#818cf8" stroke="#fff" stroke-width="1.2"/>
      <text x="90" y="84" text-anchor="middle" fill="#e2e8f0" font-size="10">Dormir Hoje</text>
      <text x="90" y="102" text-anchor="middle" fill="#818cf8" font-size="15" font-weight="bold">${_escH(circStatus.idealBedtimeToday)}</text>
    </svg>`;
}

window.logWakeUpAdjust = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const hoje = todayBelemISO();
  const hora = prompt('Horário em que você realmente acordou hoje (HH:MM):', nowBelemTimeHHMM());
  if (!hora || !/^\d{1,2}:\d{2}$/.test(hora.trim())) return;
  const hFormatted = hora.trim().padStart(5, '0');
  const wakeIso = `${hoje}T${hFormatted}:00-03:00`;

  const horasStr = prompt('Quantas horas você dormiu nessa noite? (Digite 0 se não dormiu nada):', '7.5');
  if (horasStr === null) return;
  const dur = Math.max(0, parseFloat(horasStr.replace(',', '.')) || 0);

  const notaStr = prompt('Nota de qualidade do sono / disposição ao acordar (0 a 10):', dur === 0 ? '2' : '8');
  const nota = notaStr !== null ? Math.min(10, Math.max(0, parseInt(notaStr, 10) || 7)) : null;

  await db.from('registros_circadianos').upsert({
    perfil_saude_id: active.id,
    data_referencia: hoje,
    horario_acordar_real: wakeIso,
    despertar_provisorio: false,
    duracao_sono_horas: dur,
    nota_sono: nota,
    atualizado_em: new Date().toISOString()
  }, { onConflict: 'perfil_saude_id,data_referencia' });

  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: hoje,
    categoria: 'SONO',
    titulo: dur === 0 ? 'Privação Total de Sono (0h)' : `Sono Real: ${dur}h (Acordou às ${hFormatted})`,
    valor_numerico: dur,
    unidade: 'h',
    gravidade: dur === 0 || dur < 5.5 ? 'ALTA' : 'BAIXA'
  });

  await loadHealthData();
};

window.logDaytimeNap = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const hoje = todayBelemISO();
  const minStr = prompt('Duração do cochilo / sesta durante o dia (em minutos — ex: 20 para power nap, 60 para sesta longa):', '20');
  if (!minStr) return;
  const mins = Math.max(5, Math.min(240, parseInt(minStr, 10) || 20));
  const horaAtual = nowBelemTimeHHMM();

  const existing = circadianCache.find((c) => c.perfil_saude_id === active.id && c.data_referencia === hoje);
  const prevNaps = Array.isArray(existing?.cochilos_json) ? existing.cochilos_json : [];
  const nextNaps = [...prevNaps, { inicio: horaAtual, duracao_min: mins, tipo: mins <= 25 ? 'POWER_NAP' : 'CICLO_LONGO' }];

  await db.from('registros_circadianos').upsert({
    perfil_saude_id: active.id,
    data_referencia: hoje,
    cochilos_json: nextNaps,
    atualizado_em: new Date().toISOString()
  }, { onConflict: 'perfil_saude_id,data_referencia' });

  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: hoje,
    categoria: 'SONO',
    titulo: `Cochilo Diurno (${mins} min às ${horaAtual})`,
    valor_numerico: mins,
    unidade: 'min',
    gravidade: 'BAIXA'
  });

  await loadHealthData();
};

window.logWellnessPulse = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const hoje = todayBelemISO();
  const e = prompt('Energia agora (1=Com sono/Exausto, 5=Tranquila, 8=Muito boa, 10=Explodindo de energia):', '7');
  if (e === null) return;
  const h = prompt('Humor agora (1 a 10):', '8');
  const f = prompt('Clareza mental / Foco agora (1 a 10):', '7');
  const a = prompt('Apetite agora (1=Sem apetite, 5=Normal, 9=Fome intensa/compulsão):', '5');
  const d = prompt('Conforto digestivo (1=Estufado/Náusea/Prisão de ventre, 10=Leve/Ótimo):', '8');

  const clamp10 = (v, def) => {
    const n = parseInt(String(v || ''), 10);
    return Number.isFinite(n) ? Math.min(10, Math.max(1, n)) : def;
  };

  const payload = {
    perfil_saude_id: active.id,
    data_referencia: hoje,
    energia_nivel: clamp10(e, 6),
    humor_nivel: clamp10(h, 7),
    clareza_mental: clamp10(f, 7),
    apetite_nivel: clamp10(a, 5),
    conforto_digestivo: clamp10(d, 8),
    atualizado_em: new Date().toISOString()
  };

  await db.from('registros_circadianos').upsert(payload, { onConflict: 'perfil_saude_id,data_referencia' });
  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: hoje,
    categoria: 'ENERGIA_HUMOR',
    titulo: `Pulso (${nowBelemTimeHHMM()}): Energia ${payload.energia_nivel}/10 · Humor ${payload.humor_nivel}/10 · Apetite ${payload.apetite_nivel}/10`,
    valor_numerico: payload.energia_nivel,
    unidade: '/10',
    gravidade: payload.energia_nivel <= 3 ? 'MEDIA' : 'BAIXA'
  });

  await loadHealthData();
};

// === 4. CICLO MENSTRUAL (INÍCIO & FIM DE SANGRAMENTO) & PERIMENOPAUSA ===
function computeCycleAnalysis(profile, registros) {
  let dumStr = profile.data_ultima_menstruacao || null;
  if (!dumStr) {
    const regCiclo = registros.find((r) => r.categoria === 'CICLO_MENSTRUAL');
    if (regCiclo) dumStr = regCiclo.data_registro;
  }
  const cicloDias = Math.max(21, Math.min(45, Number(profile.duracao_ciclo_dias || 28)));
  const mensDias = Math.max(2, Math.min(10, Number(profile.duracao_menstruacao_dias || 5)));
  const modo = String(profile.modo_ciclo || 'REGULAR').toUpperCase();

  if (!dumStr) return { configurado: false, cicloDias, mensDias, modo };

  const dum = new Date(`${dumStr}T12:00:00`);
  const hoje = new Date(`${todayBelemISO()}T12:00:00`);
  const diffDias = Math.floor((hoje - dum) / 86400000);
  const diaCiclo = diffDias >= 0 ? diffDias + 1 : 1;
  const emAndamento = profile.menstruacao_em_andamento === true;

  if (modo === 'PERIMENOPAUSA') {
    return {
      configurado: true,
      modo: 'PERIMENOPAUSA',
      dumStr,
      diaCiclo,
      emAndamento,
      fase: emAndamento ? `Sangramento Ativo (Dia ${diaCiclo})` : `Dia ${diaCiclo} do Intervalo (Perimenopausa)`,
      cor: '#c084fc',
      propensaoGravidez: 'Baixa / Irregular (STRAW+10)',
      orientacao: 'Na perimenopausa, monitoramos a variabilidade dos intervalos, dias de sangramento, ondas de calor (fogachos) e preservação de massa magra/panturrilha.',
      proxMenstruacaoISO: null,
      diasParaProxima: null,
      alertaSangramento: emAndamento && diaCiclo > 8
    };
  }

  const atrasoDias = diaCiclo > cicloDias ? diaCiclo - cicloDias : 0;
  const ovulacaoDia = cicloDias - 14;
  const fertilIni = Math.max(mensDias + 1, ovulacaoDia - 4);
  const fertilFim = ovulacaoDia + 1;

  let fase = 'Fase Folicular';
  let cor = '#38bdf8';
  let propensaoGravidez = 'Baixa';
  let orientacao = 'Ascensão de estrogênio: ótimo período para foco cognitivo, estudo intenso e treinos de força.';

  if (atrasoDias > 0) {
    fase = `Ciclo em Atraso (+${atrasoDias}d)`;
    cor = '#ef4444';
    propensaoGravidez = 'A investigar';
    orientacao = 'Atraso registrado. R.A.T.C.H.E.T. cruza sintomas associados e pode enviar relatório reservado ao responsável.';
  } else if (emAndamento || diaCiclo <= mensDias) {
    fase = `Fase Menstrual (Dia ${diaCiclo}${emAndamento ? ' · Ativa' : ''})`;
    cor = '#ec4899';
    propensaoGravidez = 'Muito Baixa';
    orientacao = 'Priorize hidratação, alimentos ricos em ferro e magnésio, caminhadas leves e descanso adequado.';
  } else if (diaCiclo >= fertilIni && diaCiclo <= fertilFim) {
    fase = diaCiclo === ovulacaoDia ? 'Pico Ovulatório' : 'Janela Fértil';
    cor = '#f59e0b';
    propensaoGravidez = 'Alta (Janela Fértil)';
    orientacao = 'Maior propensão à concepção nestes dias. Observe temperatura basal e sinais ovulatórios naturais.';
  } else if (diaCiclo > fertilFim) {
    fase = 'Fase Lútea';
    cor = '#a855f7';
    propensaoGravidez = 'Baixa';
    orientacao = 'Predomínio de progesterona: reforce água, fibras e magnésio para prevenir retenção hídrica e oscilações.';
  }

  const proxMenstruacao = new Date(dum.getTime() + cicloDias * 86400000);
  const diasParaProxima = Math.ceil((proxMenstruacao - hoje) / 86400000);
  const proxFertilIni = new Date(dum.getTime() + (fertilIni - 1) * 86400000);
  const proxFertilFim = new Date(dum.getTime() + (fertilFim - 1) * 86400000);

  return {
    configurado: true,
    modo: 'REGULAR',
    dumStr,
    cicloDias,
    mensDias,
    diaCiclo,
    emAndamento,
    atrasoDias,
    fertilIni,
    fertilFim,
    fase,
    cor,
    propensaoGravidez,
    orientacao,
    proxMenstruacaoISO: proxMenstruacao.toISOString().slice(0, 10),
    diasParaProxima,
    proxFertilIniISO: proxFertilIni.toISOString().slice(0, 10),
    proxFertilFimISO: proxFertilFim.toISOString().slice(0, 10),
    alertaSangramento: emAndamento && diaCiclo > Math.max(8, mensDias + 2)
  };
}

window.logCycleStartToday = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const hoje = todayBelemISO();
  await db.from('perfis_saude').update({
    data_ultima_menstruacao: hoje,
    menstruacao_em_andamento: true,
    atualizado_em: new Date().toISOString()
  }).eq('id', active.id);
  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: hoje,
    categoria: 'CICLO_MENSTRUAL',
    titulo: 'Início de Sangramento Menstrual (Dia 1)',
    gravidade: 'BAIXA'
  });
  await loadHealthData();
};

window.logCycleEndToday = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const hoje = todayBelemISO();
  let durReal = Number(active.duracao_menstruacao_dias || 5);
  if (active.data_ultima_menstruacao) {
    const ini = new Date(`${active.data_ultima_menstruacao}T12:00:00`);
    const fim = new Date(`${hoje}T12:00:00`);
    durReal = Math.max(1, Math.min(15, Math.floor((fim - ini) / 86400000) + 1));
  }
  await db.from('perfis_saude').update({
    menstruacao_em_andamento: false,
    duracao_menstruacao_dias: durReal,
    atualizado_em: new Date().toISOString()
  }).eq('id', active.id);
  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: hoje,
    categoria: 'CICLO_MENSTRUAL',
    titulo: `Encerramento da Menstruação (Duração total: ${durReal} dias)`,
    valor_numerico: durReal,
    unidade: 'dias',
    gravidade: durReal > 8 ? 'MEDIA' : 'BAIXA'
  });
  await loadHealthData();
};

window.configureCycleModal = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const modo = prompt('Modo do ciclo (REGULAR ou PERIMENOPAUSA):', active.modo_ciclo || 'REGULAR');
  if (!modo) return;
  const dum = prompt('Data do 1º dia da última menstruação (AAAA-MM-DD):', active.data_ultima_menstruacao || todayBelemISO());
  if (!dum) return;
  const ciclo = prompt('Duração média do ciclo em dias (padrão 28):', String(active.duracao_ciclo_dias || 28));
  const mens = prompt('Duração média do sangramento em dias (padrão 5):', String(active.duracao_menstruacao_dias || 5));

  const { error } = await db.from('perfis_saude').update({
    modo_ciclo: modo.trim().toUpperCase() === 'PERIMENOPAUSA' ? 'PERIMENOPAUSA' : 'REGULAR',
    data_ultima_menstruacao: dum.trim().slice(0, 10),
    duracao_ciclo_dias: Math.max(21, Math.min(45, parseInt(ciclo || '28', 10) || 28)),
    duracao_menstruacao_dias: Math.max(2, Math.min(12, parseInt(mens || '5', 10) || 5)),
    atualizado_em: new Date().toISOString()
  }).eq('id', active.id);

  if (error) return alert(`Erro: ${error.message}`);
  await loadHealthData();
};

// === 5. BIOIMPEDÂNCIA + FITA MÉTRICA, PRESSÃO, GLICEMIA & VACINAÇÃO ===
window.quickLogBioimpedanceAndTape = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const pesoStr = prompt('Peso atual (kg):', '');
  if (!pesoStr) return;
  const peso = parseFloat(pesoStr.replace(',', '.'));
  if (!Number.isFinite(peso)) return alert('Peso inválido.');

  const gcStr = prompt('% de Gordura Corporal (BIA — deixe vazio se não mediu):', '');
  const mmStr = prompt('Massa Magra em kg (BIA — deixe vazio se não mediu):', '');
  const abdStr = prompt('Circunferência Abdominal na linha do umbigo (cm):', '');
  const cintStr = prompt('Cintura mínima (cm):', '');
  const quadStr = prompt('Quadril (cm):', '');
  const pescStr = prompt('Pescoço (cm):', '');
  const pantStr = prompt('Panturrilha (cm — marcador muscular EWGSOP2):', '');

  const extras = {
    gordura_pct: gcStr ? parseFloat(gcStr.replace(',', '.')) : null,
    massa_magra_kg: mmStr ? parseFloat(mmStr.replace(',', '.')) : null,
    abdomen_cm: abdStr ? parseFloat(abdStr.replace(',', '.')) : null,
    cintura_cm: cintStr ? parseFloat(cintStr.replace(',', '.')) : null,
    quadril_cm: quadStr ? parseFloat(quadStr.replace(',', '.')) : null,
    pescoco_cm: pescStr ? parseFloat(pescStr.replace(',', '.')) : null,
    panturrilha_cm: pantStr ? parseFloat(pantStr.replace(',', '.')) : null,
  };

  const novaMetaAgua = Math.round((peso * 35) / 50) * 50;
  const metas = { ...(active.metas_saude || {}), agua_ml_dia: novaMetaAgua };
  await db.from('perfis_saude').update({ metas_saude: metas, atualizado_em: new Date().toISOString() }).eq('id', active.id);

  const resumoParts = [`${peso} kg`];
  if (extras.gordura_pct) resumoParts.push(`${extras.gordura_pct}% GC`);
  if (extras.abdomen_cm) resumoParts.push(`Abd ${extras.abdomen_cm} cm`);
  if (extras.panturrilha_cm) resumoParts.push(`Pant ${extras.panturrilha_cm} cm`);

  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: todayBelemISO(),
    categoria: 'BIOIMPEDANCIA',
    titulo: `Antropometria: ${resumoParts.join(' · ')}`,
    valor_numerico: peso,
    valor_secundario: extras.gordura_pct,
    unidade: 'kg',
    dados_extras: extras,
    gravidade: 'BAIXA'
  });

  await loadHealthData();
};

window.quickLogBloodPressure = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const raw = prompt('Informe a Pressão Arterial (Sistólica/Diastólica, ex: 120/80):', '120/80');
  if (!raw) return;
  const m = raw.match(/(\d{2,3})\s*[/xX-]\s*(\d{2,3})/);
  if (!m) return alert('Formato inválido. Use Sistólica/Diastólica, ex: 120/80.');
  const sis = parseInt(m[1], 10);
  const dia = parseInt(m[2], 10);
  const obs = prompt('Observação (ex: em repouso, dor na nuca, pós-caminhada):', '') || '';

  const gravidade = sis >= 140 || dia >= 90 ? 'ALTA' : sis >= 130 || dia >= 85 ? 'MEDIA' : 'BAIXA';
  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: todayBelemISO(),
    categoria: 'PRESSAO_ARTERIAL',
    titulo: `Pressão Arterial ${sis}/${dia} mmHg`,
    valor_numerico: sis,
    valor_secundario: dia,
    unidade: 'mmHg',
    regiao_anatomica: gravidade === 'ALTA' ? 'nape' : null,
    gravidade,
    detalhes: obs || null
  });
  await loadHealthData();
};

window.quickLogGlucose = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const valStr = prompt('Informe a Glicemia (mg/dL, ex: 92):', '');
  if (!valStr) return;
  const val = parseFloat(valStr.replace(',', '.'));
  if (!Number.isFinite(val)) return alert('Valor numérico inválido.');
  const ctx = prompt('Contexto (ex: Jejum, 2h pós-almoço):', 'Jejum') || 'Jejum';

  const gravidade = val >= 126 ? 'ALTA' : val >= 100 && /jejum/i.test(ctx) ? 'MEDIA' : 'BAIXA';
  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: todayBelemISO(),
    categoria: 'GLICEMIA',
    titulo: `Glicemia ${val} mg/dL (${ctx})`,
    valor_numerico: val,
    unidade: 'mg/dL',
    gravidade,
    detalhes: ctx
  });
  await loadHealthData();
};

window.quickLogWater = async (ml) => {
  const active = getActiveHealthProfile();
  if (!active) return;
  await db.from('diario_saude').insert({
    perfil_saude_id: active.id,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: todayBelemISO(),
    categoria: 'HIDRATACAO',
    titulo: `Hidratação +${ml} ml`,
    valor_numerico: ml,
    unidade: 'ml',
    gravidade: 'BAIXA'
  });
  await loadHealthData();
};

window.addVaccineRecord = async () => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const nome = prompt('Nome da vacina (ex: dTpa, Influenza 2026, HPV, Hepatite B, Pneumocócica 23):', '');
  if (!nome) return;
  const status = prompt('Status (APLICADA, PENDENTE ou CAMPANHA):', 'PENDENTE') || 'PENDENTE';
  const dataRef = prompt('Data (AAAA-MM-DD — aplicação ou previsão):', todayBelemISO()) || todayBelemISO();

  await db.from('carteira_vacinal').insert({
    perfil_saude_id: active.id,
    vacina_nome: nome.trim(),
    status: status.trim().toUpperCase(),
    data_aplicacao: status.trim().toUpperCase() === 'APLICADA' ? dataRef.slice(0, 10) : null,
    data_prevista: status.trim().toUpperCase() !== 'APLICADA' ? dataRef.slice(0, 10) : null
  });
  await loadHealthData();
};

window.markVaccineApplied = async (vacId) => {
  await db.from('carteira_vacinal').update({
    status: 'APLICADA',
    data_aplicacao: todayBelemISO(),
    atualizado_em: new Date().toISOString()
  }).eq('id', vacId);
  await loadHealthData();
};

function buildBpSparklineSvg(bpRows) {
  if (!bpRows.length) return '';
  const list = bpRows.slice(0, 8).reverse();
  const w = 320;
  const h = 95;
  const pad = 16;
  const step = list.length > 1 ? (w - pad * 2) / (list.length - 1) : 0;

  const mapY = (v) => {
    const clamped = Math.max(50, Math.min(180, Number(v || 100)));
    return h - pad - ((clamped - 50) / 130) * (h - pad * 2);
  };

  const ptsSis = list.map((r, i) => `${(pad + i * step).toFixed(1)},${mapY(r.valor_numerico).toFixed(1)}`).join(' ');
  const ptsDia = list.map((r, i) => `${(pad + i * step).toFixed(1)},${mapY(r.valor_secundario || 80).toFixed(1)}`).join(' ');
  const yRef120 = mapY(120).toFixed(1);
  const yRef80 = mapY(80).toFixed(1);

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;max-height:110px;background:rgba(0,0,0,.22);border-radius:10px;margin:8px 0">
      <line x1="${pad}" y1="${yRef120}" x2="${w - pad}" y2="${yRef120}" stroke="#f87171" stroke-dasharray="3 3" stroke-width="0.9" opacity="0.45"/>
      <line x1="${pad}" y1="${yRef80}" x2="${w - pad}" y2="${yRef80}" stroke="#38bdf8" stroke-dasharray="3 3" stroke-width="0.9" opacity="0.45"/>
      <polyline fill="none" stroke="#f87171" stroke-width="2.2" points="${ptsSis}"/>
      <polyline fill="none" stroke="#38bdf8" stroke-width="2.2" points="${ptsDia}"/>
      ${list.map((r, i) => `<circle cx="${(pad + i * step).toFixed(1)}" cy="${mapY(r.valor_numerico).toFixed(1)}" r="3.2" fill="#f87171"/>`).join('')}
      ${list.map((r, i) => `<circle cx="${(pad + i * step).toFixed(1)}" cy="${mapY(r.valor_secundario || 80).toFixed(1)}" r="3.2" fill="#38bdf8"/>`).join('')}
    </svg>`;
}

// === 6. RENDERIZAÇÃO COMPLETA DO PAINEL CLÍNICO R.A.T.C.H.E.T. 3.0 ===
function renderHealthDashboard() {
  const tab = document.getElementById('tab-saude');
  if (!tab) return;

  const active = getActiveHealthProfile();
  const hoje = todayBelemISO();

  let dynamicRoot = document.getElementById('ratchetDynamicRoot');
  if (!dynamicRoot) {
    dynamicRoot = document.createElement('div');
    dynamicRoot.id = 'ratchetDynamicRoot';
    tab.innerHTML = '';
    tab.appendChild(dynamicRoot);
  }

  if (!active) {
    dynamicRoot.innerHTML = `<div class="card"><h2>🩺 Painel Clínico R.A.T.C.H.E.T.</h2><p class="item-sub">Nenhum perfil clínico cadastrado ainda.</p></div>`;
    return;
  }

  const lifecycle = computeLifecycleStage(active);
  const female = isFemaleProfile(active);
  const accent = lifecycle.stage === 'FETO' ? '#c084fc' : female ? '#ec4899' : '#06b6d4';
  const registrosPerfil = diarioSaudeCache.filter((d) => d.perfil_saude_id === active.id);
  const metas = active.metas_saude || {};

  const lastBio = registrosPerfil.find((r) => r.categoria === 'BIOIMPEDANCIA' && r.valor_numerico);
  const pesoKg = lastBio ? Number(lastBio.valor_numerico) : null;
  const altCm = Number(active.altura_cm || 0);
  const envCm = Number(active.envergadura_cm || 0);
  const imc = pesoKg && altCm > 80 ? (pesoKg / Math.pow(altCm / 100, 2)).toFixed(1) : null;

  const metaAgua = Number(metas.agua_ml_dia || (pesoKg ? Math.round((pesoKg * 35) / 50) * 50 : 2500));
  const aguaHoje = registrosPerfil
    .filter((r) => r.categoria === 'HIDRATACAO' && r.data_registro === hoje)
    .reduce((acc, r) => acc + Number(r.valor_numerico || 0), 0);
  const pctAgua = Math.min(100, Math.round((aguaHoje / Math.max(1, metaAgua)) * 100));

  const activeSpots = detectActiveHotspots(registrosPerfil);
  const hasConstip = registrosPerfil.slice(0, 8).some((r) => /pris[aã]o de ventre|constipa|estufamento/i.test(`${r.titulo} ${r.detalhes || ''}`));
  const circPerfil = circadianCache.filter((c) => c.perfil_saude_id === active.id);
  const basaisPerfil = rotinasBasaisCache.filter((b) => b.perfil_saude_id === active.id);
  const circStatus = computeCircadianStatus(active, circPerfil, basaisPerfil);
  const cycleInfo = (female && lifecycle.ageYears >= 10 && !active.is_feto) ? computeCycleAnalysis(active, registrosPerfil) : null;
  const vacinasPerfil = vacinasCache.filter((v) => v.perfil_saude_id === active.id);

  const bpRows = registrosPerfil.filter((r) => r.categoria === 'PRESSAO_ARTERIAL');
  const avgSis = bpRows.length ? Math.round(bpRows.reduce((a, r) => a + Number(r.valor_numerico || 0), 0) / bpRows.length) : null;
  const avgDia = bpRows.length ? Math.round(bpRows.reduce((a, r) => a + Number(r.valor_secundario || 80), 0) / bpRows.length) : null;

  const pillsHtml = perfisSaudeCache.map((p) => {
    const isAct = p.id === active.id;
    return `<button type="button" class="${isAct ? 'btn-info' : 'btn-ghost'}" style="${isAct ? `border-color:${accent};box-shadow:0 0 10px ${accent}55` : ''}" onclick="selectHealthProfile('${p.id}')">${_escH(p.nome)} (${_escH(p.relacao || 'Perfil')})</button>`;
  }).join('');

  const spotsBadgesHtml = active.mostrar_sinais_alerta === false
    ? `<span class="badge">👁️ Sinais visuais ocultos pelo usuário</span>`
    : activeSpots.length
      ? activeSpots.map((s) => `<span class="badge b-danger">⚠️ ${_escH(s.label)}: ${_escH(s.motivo)}</span>`).join(' ')
      : `<span class="badge b-ok">✓ Sem regiões anatômicas em alerta nos últimos 14 dias</span>`;

  // Cartão de Ciclo Menstrual / Perimenopausa
  let cycleCardHtml = '';
  if (cycleInfo) {
    if (!cycleInfo.configurado) {
      cycleCardHtml = `
        <div class="card" style="border-left:3px solid #ec4899">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <h2>🌸 Ciclo Menstrual & Saúde Feminina (${_escH(active.nome)})</h2>
            <button type="button" class="btn-info" onclick="configureCycleModal()">⚙️ Configurar Ciclo</button>
          </div>
          <p class="item-sub">Configure a data da última menstruação para calcular fases, janela fértil, dias de sangramento ou monitoramento de perimenopausa.</p>
        </div>`;
    } else {
      cycleCardHtml = `
        <div class="card" style="border-left:3px solid ${cycleInfo.cor}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <h2>🌸 Ciclo & Saúde Feminina (${_escH(active.nome)})</h2>
            <div class="actions-row" style="flex-wrap:wrap">
              ${cycleInfo.emAndamento
                ? `<button type="button" class="btn-ok" onclick="logCycleEndToday()">✅ Menstruação Encerrou Hoje</button>`
                : `<button type="button" class="btn-info" onclick="logCycleStartToday()">🩸 Iniciou Hoje</button>`}
              <button type="button" class="btn-ghost" onclick="configureCycleModal()">⚙️ Ajustar</button>
            </div>
          </div>
          ${cycleInfo.alertaSangramento ? `<div class="badge b-danger" style="margin-top:6px">⚠️ Sangramento ativo há ${cycleInfo.diaCiclo} dias (acima da média — acompanhar ferro e sintomas)</div>` : ''}
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:10px 0">
            <div class="list-item" style="margin:0"><div><div class="item-sub">Fase Atual</div><div class="item-title" style="color:${cycleInfo.cor}">${_escH(cycleInfo.fase)}</div></div></div>
            <div class="list-item" style="margin:0"><div><div class="item-sub">Propensão à Gravidez</div><div class="item-title">${_escH(cycleInfo.propensaoGravidez)}</div></div></div>
            ${cycleInfo.proxMenstruacaoISO ? `<div class="list-item" style="margin:0"><div><div class="item-sub">Próxima Menstruação</div><div class="item-title">${cycleInfo.proxMenstruacaoISO.split('-').reverse().join('/')} (${cycleInfo.diasParaProxima >= 0 ? `em ${cycleInfo.diasParaProxima}d` : `${Math.abs(cycleInfo.diasParaProxima)}d atraso`})</div></div></div>` : ''}
            ${cycleInfo.proxFertilIniISO ? `<div class="list-item" style="margin:0"><div><div class="item-sub">Janela Fértil Prevista</div><div class="item-title">${cycleInfo.proxFertilIniISO.slice(5).split('-').reverse().join('/')} a ${cycleInfo.proxFertilFimISO.slice(5).split('-').reverse().join('/')}</div></div></div>` : ''}
          </div>
          <p class="item-sub">💡 <strong>Conduta R.A.T.C.H.E.T.:</strong> ${_escH(cycleInfo.orientacao)}</p>
        </div>`;
    }
  }

  // Tabela histórica de Pressão & Glicemia
  const vitalsHistory = registrosPerfil.filter((r) => ['PRESSAO_ARTERIAL', 'GLICEMIA'].includes(r.categoria)).slice(0, 12);
  const vitalsTableHtml = vitalsHistory.length
    ? `<div style="overflow-x:auto;margin-top:8px">
        <table style="width:100%;border-collapse:collapse;font-size:.82rem">
          <thead>
            <tr style="border-bottom:1px solid rgba(255,255,255,.15);text-align:left;color:var(--muted)">
              <th style="padding:6px">Data / Hora</th>
              <th style="padding:6px">Medição</th>
              <th style="padding:6px">Desvio vs. Habitual</th>
              <th style="padding:6px">Contexto</th>
            </tr>
          </thead>
          <tbody>
            ${vitalsHistory.map((v) => {
              const dt = v.criado_em ? new Date(v.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Belem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : v.data_registro;
              let desvioTxt = '—';
              if (v.categoria === 'PRESSAO_ARTERIAL' && avgSis) {
                const dS = Number(v.valor_numerico) - avgSis;
                const dD = Number(v.valor_secundario || 80) - avgDia;
                desvioTxt = `${dS >= 0 ? `+${dS}` : dS} / ${dD >= 0 ? `+${dD}` : dD} mmHg`;
              }
              return `<tr style="border-bottom:1px solid rgba(255,255,255,.06)">
                <td style="padding:6px">${_escH(dt)}</td>
                <td style="padding:6px"><strong>${_escH(v.titulo)}</strong></td>
                <td style="padding:6px">${_escH(desvioTxt)}</td>
                <td style="padding:6px"><span class="badge ${v.gravidade === 'ALTA' ? 'b-danger' : v.gravidade === 'MEDIA' ? 'b-warn' : 'b-ok'}">${_escH(v.detalhes || v.gravidade || 'Normal')}</span></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`
    : `<p class="item-sub">Nenhuma medição de pressão ou glicemia registrada ainda.</p>`;

  // Carteira Vacinal
  const vacinasHtml = vacinasPerfil.length
    ? vacinasPerfil.map((v) => `
        <div class="list-item">
          <div>
            <div class="item-title">${_escH(v.vacina_nome)} <span class="badge ${v.status === 'APLICADA' ? 'b-ok' : v.status === 'ATRASADA' ? 'b-danger' : 'b-warn'}">${_escH(v.status)}</span></div>
            <div class="item-sub">${v.data_aplicacao ? `Aplicada em ${v.data_aplicacao}` : v.data_prevista ? `Prevista: ${v.data_prevista}` : 'Calendário preventivo'}</div>
          </div>
          ${v.status !== 'APLICADA' ? `<button type="button" class="btn-ok" onclick="markVaccineApplied('${v.id}')">✓ Marcar Aplicada</button>` : ''}
        </div>`).join('')
    : `<p class="item-sub">Nenhuma vacina registrada para ${_escH(active.nome)}. Clique em "+ Vacina" ou peça ao R.A.T.C.H.E.T. para montar o calendário vacinal da faixa etária (${_escH(lifecycle.label)}).</p>`;

  const tRow = circStatus.todayRow;

  dynamicRoot.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2>🩺 Prontuário Multi-Etário & Perfis Clínicos</h2>
        <div class="actions-row">
          <button type="button" class="btn-info" onclick="typeof openHealthProfileModal==='function' ? openHealthProfileModal() : alert('Peça ao R.A.T.C.H.E.T. no chat para cadastrar ou editar dados do prontuário!')">Editar Prontuário</button>
          <button type="button" class="btn-ghost" onclick="typeof selectAgent==='function' && (selectAgent('ratchet'), showTab('jarvis'))">Consultar R.A.T.C.H.E.T.</button>
        </div>
      </div>
      <div class="actions-row" style="margin-top:8px;flex-wrap:wrap">${pillsHtml}</div>
      <div class="item-sub" style="margin-top:8px">
        Estágio: <strong>${_escH(lifecycle.label)}</strong> ·
        Altura: <strong>${altCm ? `${altCm} cm` : '—'}</strong> ·
        Envergadura: <strong>${envCm ? `${envCm} cm` : '—'}</strong> ·
        Peso: <strong>${pesoKg ? `${pesoKg} kg` : '—'}</strong> ·
        IMC: <strong>${imc || '—'}</strong> ·
        Tipo Sanguíneo: <strong>${_escH(active.tipo_sanguineo || '—')}</strong>
      </div>
    </div>

    <!-- HOLOGRAMA ANATÔMICO PARAMÉTRICO + CRONOBIOLOGIA CIRCADIANA -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px;margin-bottom:12px">
      <div class="card" style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at center, ${accent}22 0%, rgba(10,15,25,.95) 75%);border:1px solid ${accent}44">
        <div id="hAvatarSideBadge" class="badge" style="border-color:${accent};color:${accent};margin-bottom:6px">
          ${avatarSide === 'FRONT' ? 'Vista Anterior (Frente)' : 'Vista Posterior (Costas)'}
        </div>
        <div id="hAvatarRotator" style="transition:transform .12s linear;display:flex;justify-content:center;width:100%">
          ${buildParametricAvatarSvg(active, lifecycle, avatarSide, activeSpots, lastBio, hasConstip)}
        </div>
        <div class="actions-row" style="margin-top:8px;flex-wrap:wrap;justify-content:center">
          <button type="button" id="btnAvatarSpin" class="btn-ghost" onclick="toggleAvatarSpin()">${avatarAutoSpin ? '⏸ Pausar Giro' : '▶ Girar'}</button>
          <button type="button" class="btn-ghost" onclick="flipAvatarView()">🔄 Frente / Costas</button>
        </div>
        <div class="actions-row" style="margin-top:6px;flex-wrap:wrap;justify-content:center">
          <button type="button" class="${active.usar_anatomia_adaptada !== false ? 'btn-info' : 'btn-ghost'}" onclick="toggleProfileVisualPref('usar_anatomia_adaptada')">
            ${active.usar_anatomia_adaptada !== false ? '🧬 Anatomia Adaptada: ON' : '🛡️ Versão Curinga: ON'}
          </button>
          <button type="button" class="${active.mostrar_sinais_alerta !== false ? 'btn-info' : 'btn-ghost'}" onclick="toggleProfileVisualPref('mostrar_sinais_alerta')">
            ${active.mostrar_sinais_alerta !== false ? '🚨 Sinais: Visíveis' : '🙈 Sinais: Ocultos'}
          </button>
        </div>
        <div style="margin-top:8px;text-align:center">${spotsBadgesHtml}</div>
      </div>

      <!-- RELÓGIO CIRCADIANO (BORBÉLY) & HIDRATAÇÃO -->
      <div style="display:flex;flex-direction:column;gap:10px">
        <div class="card" style="margin:0;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          ${buildCircadianClockSvg(circStatus)}
          <div style="flex:1;min-width:150px">
            <div class="item-title">🌙 Cronobiologia Hoje</div>
            <div class="item-sub">Despertar: <strong>${_escH(circStatus.wakeLabel)}</strong></div>
            <div class="item-sub">Desacelerar às: <strong>${_escH(circStatus.windDownTime)}</strong></div>
            <div class="item-sub">Corte cafeína: <strong>${_escH(circStatus.caffeineCutoff)}</strong></div>
            <div class="item-sub">Saldo semanal sono: <strong>${circStatus.sleepDebtHours >= 0 ? `+${circStatus.sleepDebtHours}h` : `${circStatus.sleepDebtHours}h`}</strong></div>
            ${circStatus.dormiuZero ? `<span class="badge b-danger" style="margin-top:4px">⚠️ Protocolo 0h Sono Ativo</span>` : ''}
          </div>
        </div>

        <div class="card" style="margin:0">
          <div class="item-sub">💧 Hidratação Adaptativa Hoje</div>
          <div class="item-title" style="font-size:1.25rem">${aguaHoje} ml <span style="font-size:.85rem;color:var(--muted)">(${pctAgua}% de ${metaAgua} ml)</span></div>
          <div class="item-sub">Ritmo circadiano: ~${Math.round(metaAgua * 0.7)} ml até 17h · ~${Math.round(metaAgua * 0.3)} ml até 21h</div>
        </div>

        <div class="card" style="margin:0">
          <div class="item-sub">🧠 Estado Subjetivo Hoje</div>
          <div class="item-sub">
            Energia: <strong>${tRow?.energia_nivel ? `${tRow.energia_nivel}/10` : '5/10 (neutro)'}</strong> ·
            Humor: <strong>${tRow?.humor_nivel ? `${tRow.humor_nivel}/10` : '5/10'}</strong> ·
            Foco: <strong>${tRow?.clareza_mental ? `${tRow.clareza_mental}/10` : '5/10'}</strong> ·
            Apetite: <strong>${tRow?.apetite_nivel ? `${tRow.apetite_nivel}/10` : '5/10'}</strong>
          </div>
        </div>
      </div>
    </div>

    <!-- REGISTRO RÁPIDO (1 TOQUE) -->
    <div class="card">
      <h2>⚡ Registro Rápido & Telemetria Diária</h2>
      <div class="actions-row" style="margin-top:8px;flex-wrap:wrap">
        <button type="button" class="btn-info" onclick="quickLogWater(250)">+250 ml Água</button>
        <button type="button" class="btn-info" onclick="quickLogWater(500)">+500 ml Água</button>
        <button type="button" class="btn-ok" onclick="logWakeUpAdjust()">☀️ Acordei / Sono (0h+)</button>
        <button type="button" class="btn-ghost" onclick="logDaytimeNap()">💤 Cochilo / Sesta</button>
        <button type="button" class="btn-ghost" onclick="logWellnessPulse()">⚡ Energia / Humor / Apetite</button>
        <button type="button" class="btn-ghost" onclick="quickLogBioimpedanceAndTape()">📏 Bioimpedância + Fita</button>
        <button type="button" class="btn-ghost" onclick="quickLogBloodPressure()">🩺 Pressão (mmHg)</button>
        <button type="button" class="btn-ghost" onclick="quickLogGlucose()">🩸 Glicemia (mg/dL)</button>
      </div>
    </div>

    ${cycleCardHtml}

    <!-- PRESSÃO ARTERIAL, GLICEMIA & HISTÓRICO COM TIMESTAMP -->
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2>📊 Pressão Arterial, Glicemia & Histórico Clínico</h2>
        <span class="item-sub">${avgSis ? `Média habitual: <strong>${avgSis}/${avgDia} mmHg</strong>` : 'Referência: 120/80 mmHg'}</span>
      </div>
      ${buildBpSparklineSvg(bpRows)}
      ${vitalsTableHtml}
    </div>

    <!-- CARTEIRA VACINAL & CAMPANHAS PREVENTIVAS -->
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2>💉 Carteira Vacinal & Campanhas Preventivas</h2>
        <button type="button" class="btn-info" onclick="addVaccineRecord()">+ Vacina</button>
      </div>
      <div style="margin-top:8px">${vacinasHtml}</div>
    </div>

    <!-- ROTINAS & LEMBRETES ATIVOS -->
    <div class="card">
      <h2>⏰ Rotinas & Lembretes Ativos (R.A.T.C.H.E.T.)</h2>
      <div id="hRoutinesList"></div>
    </div>

    <!-- LINHA DO TEMPO CLÍNICA RECENTE -->
    <div class="card">
      <h2>📋 Registros Clínicos Recentes</h2>
      <div id="hTimelineList"></div>
    </div>
  `;

  renderHealthRoutines();
  renderHealthTimeline(registrosPerfil);
  ensureAvatarSpinLoop();
}

function renderHealthRoutines() {
  const box = document.getElementById('hRoutinesList');
  if (!box) return;
  const active = getActiveHealthProfile();
  if (!active) return;

  const list = rotinasSaudeCache.filter((r) =>
    r.perfil_saude_id === active.id || (!r.perfil_saude_id && r.usuario_id === currentProfile?.id)
  );

  if (!list.length) {
    box.innerHTML = `<p class="item-sub">Nenhuma rotina automática vinculada a ${_escH(active.nome)}. Peça ao R.A.T.C.H.E.T. no chat para criar ou ajustar seus lembretes.</p>`;
    return;
  }

  box.innerHTML = list.map((r) => {
    const pa = r.payload_acao || {};
    const doseTxt = pa.valor ? ` · <strong>${pa.valor} ${_escH(pa.unidade || '')}</strong> por aviso` : '';
    return `
      <div class="list-item">
        <div>
          <div class="item-title">
            ${_escH(r.titulo)}
            <span class="badge ${r.ativa ? 'b-ok' : 'b-warn'}">${r.ativa ? 'Ativa' : 'Pausada'}</span>
          </div>
          <div class="item-sub">
            Janela: <strong>${String(r.janela_inicio || '08:00').slice(0, 5)} às ${String(r.janela_fim || '21:30').slice(0, 5)}</strong>
            · A cada <strong>${r.intervalo_minutos} min</strong>${doseTxt}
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
  const intervalo = prompt('Intervalo entre lembretes (em minutos — ex: 75 ou 90):', String(r.intervalo_minutos || 90));
  if (intervalo === null) return;
  const janela = prompt('Janela de horário (ex: 08:00-21:00):', `${String(r.janela_inicio || '08:00').slice(0, 5)}-${String(r.janela_fim || '21:00').slice(0, 5)}`);
  if (janela === null) return;

  const mins = Math.max(15, parseInt(intervalo, 10) || 90);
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

function renderHealthTimeline(registros) {
  const box = document.getElementById('hTimelineList');
  if (!box) return;
  if (!registros.length) {
    box.innerHTML = '<p class="item-sub">Nenhum registro clínico neste perfil ainda.</p>';
    return;
  }
  box.innerHTML = registros.slice(0, 20).map((r) => `
    <div class="list-item">
      <div>
        <div class="item-title">${_escH(r.titulo)} <span class="badge">${_escH(r.categoria)}</span></div>
        <div class="item-sub">${_escH(r.data_registro)}${r.detalhes ? ` · ${_escH(r.detalhes)}` : ''}</div>
      </div>
    </div>`).join('');
}

document.addEventListener('DOMContentLoaded', () => {
  if (typeof db !== 'undefined') loadHealthData().catch(() => {});
});
