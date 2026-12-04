// === R.A.T.C.H.E.T. 3.1 — MOTOR CLÍNICO MULTI-ETÁRIO, AVATAR 3D, NUTRIÇÃO & CRONOBIOLOGIA ===
let perfisSaudeCache = [];
let diarioSaudeCache = [];
let rotinasSaudeCache = [];
let rotinasBasaisCache = [];
let circadianCache = [];
let vacinasCache = [];
let activeHealthProfileId = localStorage.getItem('jarvis_active_health_profile') || null;
let lastBoundLoginUserId = null;
let avatarAutoSpin = true;
let avatarViewPreset = 'FRONT'; // 'FRONT' | 'SIDE' | 'BACK'
let threeSceneState = null;
let threeLoadPromise = null;

function _escH(s) {
  return typeof esc === 'function'
    ? esc(s)
    : String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function normStr(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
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

// Vincula o perfil clínico padrão ao usuário autenticado no aparelho (evita cruzar Pedro x Letícia)
function getActiveHealthProfile() {
  if (!perfisSaudeCache.length) return null;

  const loginId = typeof currentProfile !== 'undefined' && currentProfile?.id ? currentProfile.id : null;
  const loginName = typeof currentProfile !== 'undefined' && currentProfile?.nome ? normStr(currentProfile.nome) : '';

  if (loginId && lastBoundLoginUserId !== loginId) {
    lastBoundLoginUserId = loginId;
    const matchedByLogin = loginName
      ? perfisSaudeCache.find((p) => {
          const pNorm = normStr(p.nome);
          return pNorm === loginName || pNorm.includes(loginName) || loginName.includes(pNorm);
        })
      : null;
    if (matchedByLogin) {
      activeHealthProfileId = matchedByLogin.id;
      localStorage.setItem('jarvis_active_health_profile', matchedByLogin.id);
      return matchedByLogin;
    }
  }

  const found = perfisSaudeCache.find((p) => p.id === activeHealthProfileId);
  if (found) return found;

  const matchedByName = loginName
    ? perfisSaudeCache.find((p) => normStr(p.nome).includes(loginName) || loginName.includes(normStr(p.nome)))
    : null;
  const fallback = matchedByName || perfisSaudeCache.find((p) => /titular/i.test(p.relacao || '')) || perfisSaudeCache[0];
  activeHealthProfileId = fallback.id;
  localStorage.setItem('jarvis_active_health_profile', fallback.id);
  return fallback;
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
    db.from('diario_saude').select('*').order('data_registro', { ascending: false }).order('criado_em', { ascending: false }).limit(300),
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
  const isGest = profile.gestante_ativa || String(profile.modo_ciclo || '').toUpperCase() === 'GESTANTE';
  if (isGest) {
    const dum = profile.dum_gestacional
      ? new Date(`${profile.dum_gestacional}T12:00:00`)
      : profile.data_provavel_parto
        ? new Date(new Date(`${profile.data_provavel_parto}T12:00:00`).getTime() - 280 * 86400000)
        : profile.data_ultima_menstruacao
          ? new Date(`${profile.data_ultima_menstruacao}T12:00:00`)
          : null;
    if (dum) semanasGest = Math.min(42, Math.max(4, Math.floor((hoje - dum) / (7 * 86400000))));
  }

  if (!profile.data_nascimento) {
    return {
      stage: isGest ? 'GESTANTE' : 'ADULTO',
      label: isGest ? `Gestante (${semanasGest || '?'} sem)` : 'Idade não informada',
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
  if (isGest) {
    return { stage: 'GESTANTE', label: `${ageYears} anos · Gestante (${semanasGest || '?'} sem)`, semanasGestacionais: semanasGest, ageYears, ageMonths };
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

// === 2. MOTOR ANATÔMICO 3D VOLUMÉTRICO (WEBGL / THREE.JS) ===
const ANATOMY_HOTSPOTS_3D = [
  { id: 'head', label: 'Cabeça / Seios Nasais', side: 'FRONT', pos: [0, 0.94, 0.08], r: 0.09, re: /cabe[cç]a|cefaleia|enxaqueca|tontura|sinusite|rinite|febre/i },
  { id: 'thyroid', label: 'Região Cervical / Tireoide', side: 'FRONT', pos: [0, 0.72, 0.07], r: 0.065, re: /tireoide|tsh|garganta|pesco[cç]o anterior/i },
  { id: 'nape', label: 'Nuca / Cervical (Alerta PA)', side: 'BACK', pos: [0, 0.78, -0.08], r: 0.075, re: /nuca|cervical|pesco[cç]o|hipertens|press[aã]o alta/i },
  { id: 'chest', label: 'Tórax / Cardiorrespiratório', side: 'FRONT', pos: [0, 0.46, 0.13], r: 0.11, re: /peito|t[oó]rax|falta de ar|palpita|taquicardia|tosse/i },
  { id: 'abdomen', label: 'Abdômen / Pelve / Trânsito', side: 'FRONT', pos: [0, 0.06, 0.13], r: 0.12, re: /abd[oô]m|est[oô]mago|barriga|c[oó]lica|n[aá]usea|intestin|pris[aã]o de ventre|constipa|h[eé]rnia|di[aá]stase|menstrua/i },
  { id: 'lumbar', label: 'Coluna / Região Lombar', side: 'BACK', pos: [0, 0.12, -0.12], r: 0.11, re: /lombar|costas|coluna|escoliose|cifose|rim|dorsal/i },
  { id: 'arm_l', label: 'Ombro / Braço Esquerdo', side: 'FRONT', pos: [-0.30, 0.36, 0.02], r: 0.08, re: /ombro|bra[cç]o|cotovelo|punho|m[aã]o/i },
  { id: 'arm_r', label: 'Ombro / Braço Direito', side: 'BACK', pos: [0.30, 0.36, 0.02], r: 0.08, re: /ombro|bra[cç]o|cotovelo|punho|m[aã]o/i },
  { id: 'leg_r', label: 'Pernas / Panturrilha / Câimbras', side: 'FRONT', pos: [-0.11, -0.58, 0.05], r: 0.09, re: /joelho|perna|coxa|tornozelo|p[eé]|panturrilha|c[aã]imbra/i },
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

    for (const spot of ANATOMY_HOTSPOTS_3D) {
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

function ensureThreeJs() {
  if (window.THREE) return Promise.resolve(window.THREE);
  if (threeLoadPromise) return threeLoadPromise;
  threeLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
    s.async = true;
    s.onload = () => (window.THREE ? resolve(window.THREE) : reject(new Error('Three.js não inicializado')));
    s.onerror = () => reject(new Error('Falha ao carregar motor 3D'));
    document.head.appendChild(s);
  });
  return threeLoadPromise;
}

function destroy3DScene() {
  if (!threeSceneState) return;
  try {
    if (threeSceneState.animId) cancelAnimationFrame(threeSceneState.animId);
    if (threeSceneState.cleanup) threeSceneState.cleanup();
    if (threeSceneState.renderer) threeSceneState.renderer.dispose();
  } catch {}
  threeSceneState = null;
}

function updateSideBadgeFromAngle(rad) {
  const lbl = document.getElementById('hAvatarSideBadge');
  if (!lbl) return;
  const deg = (((rad * 180) / Math.PI) % 360 + 360) % 360;
  if (deg >= 315 || deg < 45) lbl.textContent = '3D · Vista Anterior (Frente)';
  else if (deg >= 45 && deg < 135) lbl.textContent = '3D · Perfil Lateral Direito';
  else if (deg >= 135 && deg < 225) lbl.textContent = '3D · Vista Posterior (Costas)';
  else lbl.textContent = '3D · Perfil Lateral Esquerdo';
}

async function mount3DAnatomyViewport(profile, lifecycle, activeSpots, lastBio, hasConstipation) {
  const host = document.getElementById('hAvatar3DHost');
  if (!host) return;
  destroy3DScene();

  let THREE;
  try {
    THREE = await ensureThreeJs();
  } catch {
    host.innerHTML = `<div class="item-sub" style="padding:24px;text-align:center">Motor 3D aguardando conexão inicial para cache offline.</div>`;
    return;
  }

  if (!document.body.contains(host)) return;
  host.innerHTML = '';

  const width = host.clientWidth || 280;
  const height = 310;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
  camera.position.set(0, 0.08, 4.15);
  camera.lookAt(0, 0.02, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.appendChild(renderer.domElement);

  const female = isFemaleProfile(profile);
  const adaptada = profile.usar_anatomia_adaptada !== false;
  const mostrarSinais = profile.mostrar_sinais_alerta !== false;
  const isFetusProfile = lifecycle.stage === 'FETO';

  const mainHex = isFetusProfile ? 0xc084fc : female ? 0xf472b6 : 0x38bdf8;
  const rimHex = isFetusProfile ? 0xe879f9 : female ? 0xdb2777 : 0x0284c7;

  scene.add(new THREE.AmbientLight(0xffffff, 0.65));
  const keyLight = new THREE.DirectionalLight(mainHex, 1.8);
  keyLight.position.set(2.5, 3.5, 3.0);
  scene.add(keyLight);

  const backRim = new THREE.DirectionalLight(rimHex, 1.3);
  backRim.position.set(-2.5, 1.5, -3.0);
  scene.add(backRim);

  const fillLight = new THREE.PointLight(0xffffff, 0.7, 10);
  fillLight.position.set(0, -1.5, 2.5);
  scene.add(fillLight);

  const avatarGroup = new THREE.Group();
  scene.add(avatarGroup);

  const alt = Number(profile.altura_cm || (female ? 162 : 172));
  const env = Number(profile.envergadura_cm || alt);
  const apeRatio = adaptada && alt > 80 ? Math.min(1.16, Math.max(0.90, env / alt)) : 1.0;
  const peso = lastBio?.valor_numerico ? Number(lastBio.valor_numerico) : (female ? 58 : 72);
  const imc = alt > 80 ? peso / Math.pow(alt / 100, 2) : 22.0;
  const volFactor = adaptada ? Math.min(1.42, Math.max(0.82, imc / 22.0)) : 1.0;

  const extras = lastBio?.dados_extras || {};
  const waistBoost = adaptada && extras.abdomen_cm && alt > 80
    ? Math.min(1.38, Math.max(0.85, (Number(extras.abdomen_cm) / alt) / 0.46))
    : volFactor;

  const scaleBody = lifecycle.stage === 'LACTENTE' ? 0.62
    : lifecycle.stage === 'CRIANCA' ? 0.80
    : lifecycle.stage === 'ADOLESCENTE' ? 0.92
    : 1.0;
  avatarGroup.scale.set(scaleBody, scaleBody, scaleBody);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: mainHex,
    emissive: rimHex,
    emissiveIntensity: 0.28,
    roughness: 0.32,
    metalness: 0.12,
    transparent: true,
    opacity: isFetusProfile ? 0.22 : 0.66,
    clearcoat: 0.45
  });

  const wireMat = new THREE.MeshBasicMaterial({
    color: mainHex,
    wireframe: true,
    transparent: true,
    opacity: isFetusProfile ? 0.08 : 0.13
  });

  function addHoloPart(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.set(sx, sy, sz);
    const wire = new THREE.Mesh(geo, wireMat);
    mesh.add(wire);
    avatarGroup.add(mesh);
    return mesh;
  }

  // Cabeça e Pescoço
  const headR = lifecycle.stage === 'LACTENTE' ? 0.17 : 0.135;
  addHoloPart(new THREE.SphereGeometry(headR, 24, 20), 0, 0.94, 0, 0, 0, 0, 0.92, 1.08, 0.98);
  addHoloPart(new THREE.CylinderGeometry(0.055 * Math.sqrt(volFactor), 0.068 * Math.sqrt(volFactor), 0.14, 18), 0, 0.77, 0);

  // Tronco Paramétrico (considera circunferências se informadas)
  const shoulderHalf = (female ? 0.22 : 0.27) * (adaptada ? Math.min(1.22, Math.max(0.88, volFactor * 0.96)) : 1.0);
  const chestR = (female ? 0.165 : 0.19) * volFactor;
  const waistR = (female ? 0.122 : 0.148) * waistBoost;
  const hipR = (female ? 0.185 : 0.16) * volFactor;

  const torsoPts = [
    new THREE.Vector2(0.02, -0.14),
    new THREE.Vector2(hipR * 0.92, -0.10),
    new THREE.Vector2(hipR, -0.02),
    new THREE.Vector2(waistR, 0.16),
    new THREE.Vector2(chestR, 0.42),
    new THREE.Vector2(shoulderHalf * 0.88, 0.62),
    new THREE.Vector2(0.065, 0.70),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 28);
  addHoloPart(torsoGeo, 0, 0.0, 0, 0, 0, 0, 1.0, 1.0, 0.68);

  // Membros Superiores (proporcionais à envergadura real)
  const cobb = adaptada ? Number(profile.desvio_coluna_graus || 0) : 0;
  const tipoDesvio = adaptada ? String(profile.tipo_desvio_coluna || 'NENHUM').toUpperCase() : 'NENHUM';
  const shoulderOffset = tipoDesvio === 'ESCOLIOSE' && cobb > 0 ? Math.min(0.045, cobb * 0.0015) : 0;

  const armScaleY = apeRatio;
  const armR = 0.048 * Math.sqrt(volFactor);
  [-1, 1].forEach((dir) => {
    const sy = 0.60 + (dir === 1 ? shoulderOffset : -shoulderOffset);
    const sx = dir * (shoulderHalf + 0.02);
    addHoloPart(new THREE.SphereGeometry(armR * 1.25, 16, 14), sx, sy, 0);
    addHoloPart(
      new THREE.CylinderGeometry(armR * 1.05, armR * 0.72, 0.62 * armScaleY, 16),
      sx + dir * 0.055 * armScaleY,
      sy - 0.30 * armScaleY,
      0.01,
      0, 0, dir * 0.16
    );
    addHoloPart(
      new THREE.SphereGeometry(armR * 0.82, 12, 12),
      sx + dir * 0.11 * armScaleY,
      sy - 0.62 * armScaleY,
      0.02,
      0, 0, 0, 0.75, 1.35, 0.55
    );
  });

  // Membros Inferiores
  const legSpread = female ? 0.095 : 0.105;
  const thighR = 0.078 * Math.sqrt(volFactor);
  const calfR = 0.054 * Math.sqrt(volFactor);
  [-1, 1].forEach((dir) => {
    const lx = dir * legSpread;
    addHoloPart(new THREE.CylinderGeometry(thighR, calfR * 1.05, 0.48, 18), lx, -0.34, 0, 0, 0, -dir * 0.03);
    addHoloPart(new THREE.SphereGeometry(calfR * 1.04, 14, 14), lx * 0.94, -0.58, 0.01);
    addHoloPart(new THREE.CylinderGeometry(calfR * 1.02, calfR * 0.65, 0.46, 18), lx * 0.90, -0.82, -0.01);
    addHoloPart(new THREE.BoxGeometry(0.075, 0.045, 0.16), lx * 0.90, -1.06, 0.04);
  });

  // Coluna Vertebral 3D Interna
  const spineGroup = new THREE.Group();
  avatarGroup.add(spineGroup);
  const vertMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.55 });
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const vy = -0.04 + t * 0.74;
    let vx = 0;
    let vz = -0.085;
    if (tipoDesvio === 'ESCOLIOSE' && cobb > 0) {
      vx = Math.sin(t * Math.PI * 1.6) * Math.min(0.065, cobb * 0.0022);
    }
    if (tipoDesvio === 'CIFOSE' || (lifecycle.stage === 'IDOSO' && adaptada && cobb > 0)) {
      vz -= Math.sin(t * Math.PI) * Math.min(0.065, (cobb || 18) * 0.002);
    }
    const vMesh = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), vertMat);
    vMesh.position.set(vx, vy, vz);
    spineGroup.add(vMesh);
  }

  // Geometria Abdominal Diferenciada (Gestação + Feto 3D, Hérnia Umbilical/Diástase ou Estufamento)
  const perfAbd = String(profile.perfil_abdominal || 'PADRAO').toUpperCase();
  if (isFetusProfile || profile.gestante_ativa || perfAbd === 'GESTACIONAL' || String(profile.modo_ciclo || '').toUpperCase() === 'GESTANTE') {
    const sem = lifecycle.semanasGestacionais || 16;
    const bellyR = adaptada ? Math.min(0.22, 0.09 + sem * 0.0035) : 0.15;
    const bellyMat = new THREE.MeshPhysicalMaterial({
      color: mainHex,
      emissive: rimHex,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: isFetusProfile ? 0.25 : 0.52,
      roughness: 0.25
    });
    const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(bellyR, 24, 20), bellyMat);
    bellyMesh.position.set(0, 0.06, waistR * 0.45 + bellyR * 0.42);
    bellyMesh.scale.set(0.95, 1.08, 0.95);
    avatarGroup.add(bellyMesh);

    if (isFetusProfile || (adaptada && sem >= 7)) {
      const fHex = profile.sexo_fetal === 'F' ? 0xf9a8d4 : profile.sexo_fetal === 'M' ? 0x7dd3fc : 0xf8fafc;
      const fetusGroup = new THREE.Group();
      const fScale = Math.min(1.0, Math.max(0.26, sem / 36));
      fetusGroup.scale.set(fScale, fScale, fScale);
      fetusGroup.position.set(0, 0.05, bellyMesh.position.z + 0.01);

      const fMat = new THREE.MeshStandardMaterial({
        color: fHex,
        emissive: fHex,
        emissiveIntensity: 0.65,
        roughness: 0.3
      });
      const fHead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 16), fMat);
      fHead.position.set(0, 0.045, 0.01);
      const fTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.055, 8, 12), fMat);
      fTorso.position.set(0, -0.02, -0.01);
      fTorso.rotation.x = 0.45;
      fetusGroup.add(fHead, fTorso);
      avatarGroup.add(fetusGroup);
    }
  } else if (adaptada && perfAbd === 'HERNIA_DIASTASE') {
    const herniaMesh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 16), bodyMat);
    herniaMesh.position.set(0, 0.01, waistR * 0.68 + 0.025);
    avatarGroup.add(herniaMesh);
  }

  if (adaptada && hasConstipation) {
    const distMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28 });
    const distMesh = new THREE.Mesh(new THREE.SphereGeometry(waistR * 0.92, 18, 16), distMat);
    distMesh.position.set(0, 0.03, 0.04);
    avatarGroup.add(distMesh);
  }

  // Hotspots 3D Pulsantes
  const hotspotsMeshes = [];
  if (mostrarSinais && activeSpots.length) {
    activeSpots.forEach((spot) => {
      const hMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.78 });
      const hMesh = new THREE.Mesh(new THREE.SphereGeometry(spot.r, 16, 16), hMat);
      hMesh.position.set(spot.pos[0], spot.pos[1], spot.pos[2]);

      const haloMat = new THREE.MeshBasicMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.35 });
      const halo = new THREE.Mesh(new THREE.SphereGeometry(spot.r * 1.45, 16, 16), haloMat);
      hMesh.add(halo);

      avatarGroup.add(hMesh);
      hotspotsMeshes.push({ mesh: hMesh, halo });
    });
  }

  // Anéis Orbitais Holográficos 3D
  const ringMat = new THREE.MeshBasicMaterial({ color: mainHex, transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  [0.72, 0.24, -0.32, -1.04].forEach((ry, idx) => {
    const r = idx === 1 ? 0.56 : 0.48;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.008, r, 48), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry;
    scene.add(ring);
  });

  // Controles de Rotação Manual
  let isDragging = false;
  let prevX = 0;
  let prevY = 0;
  avatarGroup.rotation.y = avatarViewPreset === 'BACK' ? Math.PI : avatarViewPreset === 'SIDE' ? Math.PI / 2 : 0;

  const dom = renderer.domElement;
  const onDown = (e) => {
    isDragging = true;
    prevX = e.clientX;
    prevY = e.clientY;
    dom.style.cursor = 'grabbing';
  };
  const onMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;
    avatarGroup.rotation.y += dx * 0.015;
    avatarGroup.rotation.x = Math.max(-0.35, Math.min(0.35, avatarGroup.rotation.x + dy * 0.008));
    updateSideBadgeFromAngle(avatarGroup.rotation.y);
  };
  const onUp = () => {
    isDragging = false;
    dom.style.cursor = 'grab';
  };

  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  const onResize = () => {
    if (!host || !renderer) return;
    const w = host.clientWidth || 280;
    camera.aspect = w / height;
    camera.updateProjectionMatrix();
    renderer.setSize(w, height);
  };
  window.addEventListener('resize', onResize);

  let clockT = 0;
  function animate() {
    if (!threeSceneState) return;
    threeSceneState.animId = requestAnimationFrame(animate);
    clockT += 0.04;

    if (avatarAutoSpin && !isDragging) {
      avatarGroup.rotation.y += 0.011;
      if (Math.round(clockT * 10) % 8 === 0) updateSideBadgeFromAngle(avatarGroup.rotation.y);
    }

    hotspotsMeshes.forEach(({ halo }) => {
      const pulse = 1 + Math.sin(clockT * 1.8) * 0.22;
      halo.scale.set(pulse, pulse, pulse);
    });

    renderer.render(scene, camera);
  }

  threeSceneState = {
    renderer,
    scene,
    camera,
    avatarGroup,
    hotspotsMeshes,
    animId: null,
    cleanup: () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('resize', onResize);
    }
  };
  animate();
}

window.toggleAvatarSpin = () => {
  avatarAutoSpin = !avatarAutoSpin;
  const btn = document.getElementById('btnAvatarSpin');
  if (btn) btn.textContent = avatarAutoSpin ? '⏸ Pausar Giro' : '▶ Girar 360°';
};

window.flipAvatarView = () => {
  avatarAutoSpin = false;
  const btn = document.getElementById('btnAvatarSpin');
  if (btn) btn.textContent = '▶ Girar 360°';

  const order = ['FRONT', 'SIDE', 'BACK'];
  avatarViewPreset = order[(order.indexOf(avatarViewPreset) + 1) % order.length];
  const rad = avatarViewPreset === 'FRONT' ? 0 : avatarViewPreset === 'SIDE' ? Math.PI / 2 : Math.PI;

  if (threeSceneState?.avatarGroup) {
    threeSceneState.avatarGroup.rotation.x = 0;
    threeSceneState.avatarGroup.rotation.y = rad;
    updateSideBadgeFromAngle(rad);
  }
};

window.toggleProfileVisualPref = async (field) => {
  const active = getActiveHealthProfile();
  if (!active) return;
  const nextVal = !(active[field] !== false);
  const { error } = await db.from('perfis_saude').update({ [field]: nextVal, atualizado_em: new Date().toISOString() }).eq('id', active.id);
  if (error) return alert(`Erro: ${error.message}`);
  await loadHealthData();
};

// === 3. MODAL UNIFICADO DE PRONTUÁRIO, PESO, BIOIMPEDÂNCIA & TODAS AS CIRCUNFERÊNCIAS ===
window.openHealthProfileModal = () => {
  const active = getActiveHealthProfile();
  if (!active) return;

  const registrosPerfil = diarioSaudeCache.filter((d) => d.perfil_saude_id === active.id);
  const lastBio = registrosPerfil.find((r) => r.categoria === 'BIOIMPEDANCIA' && r.valor_numerico) || {};
  const ext = lastBio.dados_extras || {};

  let modal = document.getElementById('healthProfileEditorModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'healthProfileEditorModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;overflow-y:auto';
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="card" style="max-width:560px;width:100%;max-height:92vh;overflow-y:auto;border:1px solid rgba(56,189,248,.45)">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h2>🩺 Prontuário & Antropometria (${_escH(active.nome)} · ${_escH(active.relacao || 'Perfil')})</h2>
        <button type="button" class="btn-ghost" onclick="document.getElementById('healthProfileEditorModal').remove()">✕</button>
      </div>

      <div class="item-sub" style="margin-top:6px;font-weight:600;color:var(--info)">1. Dados Biográficos & Esqueléticos</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px">
        <div>
          <label class="item-sub">Data de Nascimento</label>
          <input id="hpNasc" type="date" value="${_escH(active.data_nascimento || '')}" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Sexo Biológico</label>
          <select id="hpSexo" style="width:100%">
            <option value="M" ${active.sexo_biologico === 'M' ? 'selected' : ''}>Masculino</option>
            <option value="F" ${active.sexo_biologico === 'F' ? 'selected' : ''}>Feminino</option>
          </select>
        </div>
        <div>
          <label class="item-sub">Altura (cm)</label>
          <input id="hpAltura" type="number" step="0.5" value="${_escH(active.altura_cm || '')}" placeholder="Ex: 164" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Envergadura (cm)</label>
          <input id="hpEnverg" type="number" step="0.5" value="${_escH(active.envergadura_cm || '')}" placeholder="Ex: 174" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Perfil Abdominal (Avatar 3D)</label>
          <select id="hpAbd" style="width:100%">
            <option value="PADRAO" ${active.perfil_abdominal === 'PADRAO' ? 'selected' : ''}>Padrão</option>
            <option value="GESTACIONAL" ${active.perfil_abdominal === 'GESTACIONAL' ? 'selected' : ''}>Gestacional</option>
            <option value="HERNIA_DIASTASE" ${active.perfil_abdominal === 'HERNIA_DIASTASE' ? 'selected' : ''}>Hérnia Umbilical / Diástase</option>
            <option value="ADIPOSO" ${active.perfil_abdominal === 'ADIPOSO' ? 'selected' : ''}>Adiposidade Abdominal</option>
          </select>
        </div>
        <div>
          <label class="item-sub">Tipo Sanguíneo</label>
          <input id="hpSangue" type="text" value="${_escH(active.tipo_sanguineo || '')}" placeholder="Ex: A+ / O+" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Desvio de Coluna</label>
          <select id="hpColunaTipo" style="width:100%">
            <option value="NENHUM" ${active.tipo_desvio_coluna === 'NENHUM' ? 'selected' : ''}>Nenhum</option>
            <option value="ESCOLIOSE" ${active.tipo_desvio_coluna === 'ESCOLIOSE' ? 'selected' : ''}>Escoliose</option>
            <option value="CIFOSE" ${active.tipo_desvio_coluna === 'CIFOSE' ? 'selected' : ''}>Hipercifose</option>
          </select>
        </div>
        <div>
          <label class="item-sub">Graus do Desvio (Cobb)</label>
          <input id="hpColunaGraus" type="number" step="0.5" value="${_escH(active.desvio_coluna_graus || 0)}" style="width:100%"/>
        </div>
      </div>

      <div class="item-sub" style="margin-top:12px;font-weight:600;color:var(--info)">2. Peso & Bioimpedância (BIA)</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:6px">
        <div>
          <label class="item-sub">Peso Atual (kg)</label>
          <input id="hpPeso" type="number" step="0.1" value="${_escH(lastBio.valor_numerico || '')}" placeholder="Ex: 64.5" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">% Gordura (BIA)</label>
          <input id="hpGordura" type="number" step="0.1" value="${_escH(ext.gordura_pct || '')}" placeholder="Ex: 19.5" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Massa Magra (kg)</label>
          <input id="hpMassaMagra" type="number" step="0.1" value="${_escH(ext.massa_magra_kg || '')}" placeholder="Ex: 49.0" style="width:100%"/>
        </div>
      </div>

      <div class="item-sub" style="margin-top:12px;font-weight:600;color:var(--info)">3. Circunferências com Fita Métrica (cm)</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:6px">
        <div>
          <label class="item-sub">Abdômen (Umbigo)</label>
          <input id="hpCircAbd" type="number" step="0.5" value="${_escH(ext.abdomen_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Cintura Mínima</label>
          <input id="hpCircCint" type="number" step="0.5" value="${_escH(ext.cintura_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Quadril</label>
          <input id="hpCircQuad" type="number" step="0.5" value="${_escH(ext.quadril_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Tórax / Peitoral</label>
          <input id="hpCircTorax" type="number" step="0.5" value="${_escH(ext.torax_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Pescoço</label>
          <input id="hpCircPesc" type="number" step="0.5" value="${_escH(ext.pescoco_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Braço</label>
          <input id="hpCircBraco" type="number" step="0.5" value="${_escH(ext.braco_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Coxa</label>
          <input id="hpCircCoxa" type="number" step="0.5" value="${_escH(ext.coxa_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Panturrilha</label>
          <input id="hpCircPant" type="number" step="0.5" value="${_escH(ext.panturrilha_cm || '')}" placeholder="cm" style="width:100%"/>
        </div>
      </div>

      <div class="item-sub" style="margin-top:12px;font-weight:600;color:var(--info)">4. Anamnese Clínica & Histórico</div>
      <div style="margin-top:6px">
        <label class="item-sub">Alergias Conhecidas</label>
        <input id="hpAlergias" type="text" value="${_escH(active.alergias || '')}" placeholder="Medicamentos, alimentos, rinite..." style="width:100%"/>
      </div>
      <div style="margin-top:6px">
        <label class="item-sub">Condições Crônicas & Medicamentos Contínuos</label>
        <input id="hpCondicoes" type="text" value="${_escH(active.condicoes_cronicas || '')}" placeholder="Ex: Hipotireoidismo, Levotiroxina..." style="width:100%"/>
      </div>
      <div style="margin-top:6px">
        <label class="item-sub">Histórico Familiar Relevante</label>
        <input id="hpFam" type="text" value="${_escH(active.historico_familiar || '')}" placeholder="Ex: Diabetes materna, hipotensão paterna..." style="width:100%"/>
      </div>

      <div class="actions-row" style="margin-top:14px;justify-content:flex-end">
        <button type="button" class="btn-ghost" onclick="document.getElementById('healthProfileEditorModal').remove()">Cancelar</button>
        <button type="button" class="btn-ok" onclick="saveHealthProfileModal('${active.id}')">💾 Salvar Prontuário & Medidas</button>
      </div>
    </div>`;
};

window.saveHealthProfileModal = async (profileId) => {
  const active = perfisSaudeCache.find((p) => p.id === profileId) || getActiveHealthProfile();
  const numOrNull = (id) => {
    const v = parseFloat(String(document.getElementById(id)?.value || '').replace(',', '.'));
    return Number.isFinite(v) ? v : null;
  };

  const nasc = document.getElementById('hpNasc')?.value || null;
  const sexo = document.getElementById('hpSexo')?.value || null;
  const alt = numOrNull('hpAltura');
  const env = numOrNull('hpEnverg');
  const abd = document.getElementById('hpAbd')?.value || 'PADRAO';
  const sangue = document.getElementById('hpSangue')?.value?.trim() || null;
  const colTipo = document.getElementById('hpColunaTipo')?.value || 'NENHUM';
  const colGraus = numOrNull('hpColunaGraus') || 0;
  const alergias = document.getElementById('hpAlergias')?.value?.trim() || null;
  const condicoes = document.getElementById('hpCondicoes')?.value?.trim() || null;
  const fam = document.getElementById('hpFam')?.value?.trim() || null;

  const peso = numOrNull('hpPeso');
  const extras = {
    gordura_pct: numOrNull('hpGordura'),
    massa_magra_kg: numOrNull('hpMassaMagra'),
    abdomen_cm: numOrNull('hpCircAbd'),
    cintura_cm: numOrNull('hpCircCint'),
    quadril_cm: numOrNull('hpCircQuad'),
    torax_cm: numOrNull('hpCircTorax'),
    pescoco_cm: numOrNull('hpCircPesc'),
    braco_cm: numOrNull('hpCircBraco'),
    coxa_cm: numOrNull('hpCircCoxa'),
    panturrilha_cm: numOrNull('hpCircPant'),
  };

  const metas = { ...(active?.metas_saude || {}) };
  if (peso && peso > 10) {
    metas.agua_ml_dia = Math.round((peso * 35) / 50) * 50;
  }

  const { error } = await db.from('perfis_saude').update({
    data_nascimento: nasc,
    sexo_biologico: sexo,
    altura_cm: alt,
    envergadura_cm: env,
    perfil_abdominal: abd,
    gestante_ativa: abd === 'GESTACIONAL',
    tipo_sanguineo: sangue,
    tipo_desvio_coluna: colTipo,
    desvio_coluna_graus: colGraus,
    alergias,
    condicoes_cronicas: condicoes,
    historico_familiar: fam,
    metas_saude: metas,
    atualizado_em: new Date().toISOString()
  }).eq('id', profileId);

  if (error) return alert(`Erro ao salvar prontuário: ${error.message}`);

  // Grava snapshot de Bioimpedância & Circunferências se houver peso ou qualquer medida preenchida
  const hasAnyMeasure = peso !== null || Object.values(extras).some((v) => v !== null);
  if (hasAnyMeasure) {
    const parts = [];
    if (peso !== null) parts.push(`${peso} kg`);
    if (extras.gordura_pct !== null) parts.push(`${extras.gordura_pct}% GC`);
    if (extras.massa_magra_kg !== null) parts.push(`MM ${extras.massa_magra_kg} kg`);
    if (extras.abdomen_cm !== null) parts.push(`Abd ${extras.abdomen_cm} cm`);
    if (extras.cintura_cm !== null) parts.push(`Cint ${extras.cintura_cm} cm`);
    if (extras.quadril_cm !== null) parts.push(`Quad ${extras.quadril_cm} cm`);
    if (extras.panturrilha_cm !== null) parts.push(`Pant ${extras.panturrilha_cm} cm`);

    await db.from('diario_saude').insert({
      perfil_saude_id: profileId,
      registrado_por_usuario_id: currentProfile?.id || null,
      data_registro: todayBelemISO(),
      categoria: 'BIOIMPEDANCIA',
      titulo: `Antropometria: ${parts.join(' · ')}`,
      valor_numerico: peso,
      valor_secundario: extras.gordura_pct,
      unidade: 'kg',
      dados_extras: extras,
      gravidade: 'BAIXA'
    });
  }

  document.getElementById('healthProfileEditorModal')?.remove();
  await loadHealthData();
};

// === 4. NUTRIÇÃO, REFEIÇÕES COM FOTO & METAS DE CALORIAS / MACROS (MIFFLIN-ST JEOR) ===
function computeNutritionalTargets(profile, lifecycle, pesoKg) {
  const metas = profile.metas_saude || {};
  if (metas.calorias_ideal_kcal) {
    const kcal = Number(metas.calorias_ideal_kcal);
    return {
      kcal,
      prot: Number(metas.proteina_ideal_g || Math.round((kcal * 0.25) / 4)),
      carb: Number(metas.carbo_ideal_g || Math.round((kcal * 0.48) / 4)),
      gord: Number(metas.gordura_ideal_g || Math.round((kcal * 0.27) / 9)),
      estimado: false
    };
  }

  const female = isFemaleProfile(profile);
  const peso = pesoKg || (female ? 55 : 68);
  const alt = Number(profile.altura_cm || (female ? 158 : 170));
  const idade = lifecycle.ageYears || 24;

  // Equação de Mifflin-St Jeor + fator atividade leve/moderada (1.42)
  const tmb = 10 * peso + 6.25 * alt - 5 * idade + (female ? -161 : 5);
  let kcal = Math.round((tmb * 1.42) / 10) * 10;
  if (lifecycle.stage === 'GESTANTE') kcal += 300;

  const prot = Math.round(peso * 1.6); // 1.6 g/kg para preservação/ganho magro
  const gord = Math.round((kcal * 0.27) / 9);
  const carb = Math.max(80, Math.round((kcal - prot * 4 - gord * 9) / 4));

  return { kcal, prot, carb, gord, estimado: true };
}

function compressMealImageToDataUrl(file) {
  return new Promise((resolve) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 680;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve(null);
      img.src = ev.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

window.openMealLogModal = () => {
  const active = getActiveHealthProfile();
  if (!active) return;

  let modal = document.getElementById('mealLogModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'mealLogModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;overflow-y:auto';
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="card" style="max-width:480px;width:100%;max-height:90vh;overflow-y:auto;border:1px solid rgba(16,185,129,.45)">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h2>🍽️ Registrar Refeição (${_escH(active.nome)})</h2>
        <button type="button" class="btn-ghost" onclick="document.getElementById('mealLogModal').remove()">✕</button>
      </div>
      <div style="margin-top:8px">
        <label class="item-sub">Tipo de Refeição</label>
        <select id="mlTipo" style="width:100%">
          <option value="Café da Manhã">☕ Café da Manhã</option>
          <option value="Almoço" selected>🍛 Almoço</option>
          <option value="Lanche">🥪 Lanche / Pré-Treino</option>
          <option value="Jantar">🥗 Jantar</option>
          <option value="Ceia / Extra">🍵 Ceia / Extra</option>
        </select>
      </div>
      <div style="margin-top:8px">
        <label class="item-sub">Foto do Prato / Lanche (Câmera ou Galeria)</label>
        <input id="mlFoto" type="file" accept="image/*" capture="environment" style="width:100%"/>
      </div>
      <div style="margin-top:8px">
        <label class="item-sub">Descrição dos Alimentos & Quantidades</label>
        <input id="mlDesc" type="text" placeholder="Ex: 150g frango grelhado, 120g arroz integral, feijão e salada" style="width:100%"/>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
        <div>
          <label class="item-sub">Calorias Estimadas (kcal)</label>
          <input id="mlKcal" type="number" placeholder="Ex: 520" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Proteínas (g)</label>
          <input id="mlProt" type="number" step="0.5" placeholder="Ex: 42" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Carboidratos (g)</label>
          <input id="mlCarb" type="number" step="0.5" placeholder="Ex: 55" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Gorduras (g)</label>
          <input id="mlGord" type="number" step="0.5" placeholder="Ex: 14" style="width:100%"/>
        </div>
      </div>
      <div class="actions-row" style="margin-top:12px;justify-content:flex-end">
        <button type="button" class="btn-ghost" onclick="document.getElementById('mealLogModal').remove()">Cancelar</button>
        <button type="button" id="btnSaveMeal" class="btn-ok" onclick="saveMealLog('${active.id}')">💾 Salvar Refeição</button>
      </div>
    </div>`;
};

window.saveMealLog = async (profileId) => {
  const btn = document.getElementById('btnSaveMeal');
  if (btn) { btn.disabled = true; btn.textContent = 'Processando...'; }

  const tipo = document.getElementById('mlTipo')?.value || 'Refeição';
  const desc = document.getElementById('mlDesc')?.value?.trim() || 'Refeição registrada';
  const kcal = parseFloat(document.getElementById('mlKcal')?.value || '0') || 0;
  const prot = parseFloat(document.getElementById('mlProt')?.value || '0') || 0;
  const carb = parseFloat(document.getElementById('mlCarb')?.value || '0') || 0;
  const gord = parseFloat(document.getElementById('mlGord')?.value || '0') || 0;
  const fileInput = document.getElementById('mlFoto');
  const photoDataUrl = fileInput?.files?.[0] ? await compressMealImageToDataUrl(fileInput.files[0]) : null;

  const { error } = await db.from('diario_saude').insert({
    perfil_saude_id: profileId,
    registrado_por_usuario_id: currentProfile?.id || null,
    data_registro: todayBelemISO(),
    categoria: 'REFEICAO',
    titulo: `${tipo} (${nowBelemTimeHHMM()}): ${desc}`,
    valor_numerico: kcal,
    valor_secundario: prot,
    unidade: 'kcal',
    foto_url: photoDataUrl,
    dados_extras: { tipo_refeicao: tipo, kcal, proteina_g: prot, carbo_g: carb, gordura_g: gord },
    detalhes: `${kcal} kcal · P: ${prot}g · C: ${carb}g · G: ${gord}g`,
    gravidade: 'BAIXA'
  });

  if (error) {
    if (btn) { btn.disabled = false; btn.textContent = '💾 Salvar Refeição'; }
    return alert(`Erro ao registrar refeição: ${error.message}`);
  }

  document.getElementById('mealLogModal')?.remove();
  await loadHealthData();
};

// === 5. CRONOBIOLOGIA CIRCADIANA (BORBÉLY), SONO 0H, SESTAS & WELLNESS ===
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

  let sleepDebtHours = 0;
  for (const r of recent7) {
    if (r.duracao_sono_horas != null) {
      sleepDebtHours += (Number(r.duracao_sono_horas) - metaSono);
    }
  }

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
  let targetBedMins = realWakeMins + 945;

  const dormiuZero = todayRow && Number(todayRow.duracao_sono_horas) === 0;
  if (dormiuZero) {
    targetBedMins -= 75;
  } else if (todayRow?.nota_sono != null && Number(todayRow.nota_sono) <= 5) {
    targetBedMins -= 35;
  }

  const cochilos = Array.isArray(todayRow?.cochilos_json) ? todayRow.cochilos_json : [];
  const totalNapMins = cochilos.reduce((acc, n) => acc + Number(n.duracao_min || 0), 0);
  if (totalNapMins >= 40) {
    targetBedMins += Math.min(50, Math.round(totalNapMins * 0.45));
  }

  const idealBedtimeToday = minutesToHHMM(targetBedMins);
  const windDownTime = minutesToHHMM(targetBedMins - 45);
  const caffeineCutoff = minutesToHHMM(targetBedMins - 540);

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
  const minStr = prompt('Duração do cochilo / sesta durante o dia (minutos — ex: 20 para power nap, 60 para sesta longa):', '20');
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

// === 6. CICLO MENSTRUAL (TODAS AS 4 FASES) & TODOS OS ESTADOS REPRODUTIVOS ===
const FEMALE_STATES_LABELS = {
  REGULAR: 'Ciclo Menstrual Ativo (4 Fases)',
  GESTANTE: 'Gestação em Curso',
  POS_PARTO: 'Puerpério / Amamentação',
  PERIMENOPAUSA: 'Perimenopausa (STRAW+10)',
  MENOPAUSA: 'Menopausa / Pós-Menopausa',
  CONTRACEPTIVO: 'Contraceptivo Contínuo / Sem Ovulação'
};

function computeCycleAnalysis(profile, registros) {
  let dumStr = profile.data_ultima_menstruacao || profile.dum_gestacional || null;
  if (!dumStr) {
    const regCiclo = registros.find((r) => r.categoria === 'CICLO_MENSTRUAL');
    if (regCiclo) dumStr = regCiclo.data_registro;
  }
  const cicloDias = Math.max(21, Math.min(45, Number(profile.duracao_ciclo_dias || 28)));
  const mensDias = Math.max(2, Math.min(10, Number(profile.duracao_menstruacao_dias || 5)));
  const modo = profile.gestante_ativa ? 'GESTANTE' : String(profile.modo_ciclo || 'REGULAR').toUpperCase();

  if (modo === 'GESTANTE') {
    const lc = computeLifecycleStage(profile);
    const sem = lc.semanasGestacionais || 12;
    const trim = sem <= 13 ? '1º Trimestre' : sem <= 27 ? '2º Trimestre' : '3º Trimestre';
    return {
      configurado: true,
      modo,
      faseKey: 'GESTANTE',
      fase: `Gestação · ${sem}ª Semana (${trim})`,
      cor: '#f472b6',
      propensaoGravidez: 'Gestação Confirmada',
      orientacao: 'Acompanhamento pré-natal ativo: hidratação reforçada, monitoramento de pressão arterial, ácido fólico/ferro conforme prescrição e biometria fetal no avatar 3D.'
    };
  }

  if (modo === 'POS_PARTO') {
    return {
      configurado: true,
      modo,
      faseKey: 'POS_PARTO',
      fase: 'Puerpério / Lactação',
      cor: '#38bdf8',
      propensaoGravidez: 'Reduzida (Amenorreia Lactacional)',
      orientacao: 'Foco em recuperação tecidual, hidratação elevada (+700 ml/dia durante amamentação), suporte de ferro/proteínas e descanso fracionado.'
    };
  }

  if (modo === 'MENOPAUSA') {
    return {
      configurado: true,
      modo,
      faseKey: 'MENOPAUSA',
      fase: 'Pós-Menopausa',
      cor: '#a855f7',
      propensaoGravidez: 'Nula',
      orientacao: 'Prioridade para densidade mineral óssea, treino de força, saúde cardiovascular e preservação de massa magra.'
    };
  }

  if (modo === 'CONTRACEPTIVO') {
    return {
      configurado: true,
      modo,
      faseKey: 'CONTRACEPTIVO',
      fase: 'Uso Contínuo de Contraceptivo',
      cor: '#10b981',
      propensaoGravidez: 'Muito Baixa (Bloqueio Ovulatório)',
      orientacao: 'Ciclo hormonal estabilizado externamente. R.A.T.C.H.E.T. acompanha retenção hídrica, enxaquecas hormonais e adesão diária.'
    };
  }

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
      faseKey: 'PERIMENOPAUSA',
      dumStr,
      diaCiclo,
      emAndamento,
      fase: emAndamento ? `Sangramento Ativo (Dia ${diaCiclo})` : `Dia ${diaCiclo} do Intervalo (Perimenopausa)`,
      cor: '#c084fc',
      propensaoGravidez: 'Baixa / Irregular (STRAW+10)',
      orientacao: 'Monitoramento da variabilidade dos intervalos, duração de sangramento, ondas de calor (fogachos) e preservação muscular.',
      alertaSangramento: emAndamento && diaCiclo > 8
    };
  }

  // Ciclo Regular: 4 Fases Completas (Menstrual -> Folicular -> Ovulatória/Fértil -> Lútea)
  const atrasoDias = diaCiclo > cicloDias ? diaCiclo - cicloDias : 0;
  const ovulacaoDia = cicloDias - 14;
  const fertilIni = Math.max(mensDias + 1, ovulacaoDia - 4);
  const fertilFim = ovulacaoDia + 1;

  let fase = '2. Fase Folicular';
  let faseKey = 'FOLICULAR';
  let cor = '#38bdf8';
  let propensaoGravidez = 'Baixa';
  let orientacao = 'Ascensão de estrogênio: energia crescente, ótima clareza mental e boa resposta a exercícios.';

  if (atrasoDias > 0) {
    fase = `Ciclo em Atraso (+${atrasoDias}d)`;
    faseKey = 'ATRASO';
    cor = '#ef4444';
    propensaoGravidez = 'A investigar';
    orientacao = 'Atraso registrado. R.A.T.C.H.E.T. cruza sintomas associados (náusea, sensibilidade, fadiga) e pode enviar relatório reservado ao responsável.';
  } else if (emAndamento || diaCiclo <= mensDias) {
    fase = `1. Fase Menstrual (Dia ${diaCiclo}${emAndamento ? ' · Fluxo Ativo' : ''})`;
    faseKey = 'MENSTRUAL';
    cor = '#ec4899';
    propensaoGravidez = 'Muito Baixa';
    orientacao = 'Priorize hidratação, alimentos ricos em ferro e magnésio, caminhadas leves e descanso adequado.';
  } else if (diaCiclo >= fertilIni && diaCiclo <= fertilFim) {
    fase = diaCiclo === ovulacaoDia ? '3. Fase Ovulatória (Pico Fértil)' : '3. Fase Ovulatória / Janela Fértil';
    faseKey = 'OVULATORIA';
    cor = '#f59e0b';
    propensaoGravidez = 'Alta (Janela Fértil)';
    orientacao = 'Maior propensão à concepção nestes dias. Observe temperatura basal e sinais ovulatórios naturais.';
  } else if (diaCiclo > fertilFim) {
    fase = diaCiclo >= cicloDias - 4 ? '4. Fase Lútea Tardia (Pré-Menstrual)' : '4. Fase Lútea';
    faseKey = 'LUTEA';
    cor = '#a855f7';
    propensaoGravidez = 'Baixa';
    orientacao = 'Predomínio de progesterona: reforce água, fibras e magnésio para prevenir retenção hídrica, compulsões e oscilações de humor.';
  }

  const proxMenstruacao = new Date(dum.getTime() + cicloDias * 86400000);
  const diasParaProxima = Math.ceil((proxMenstruacao - hoje) / 86400000);
  const proxFertilIni = new Date(dum.getTime() + (fertilIni - 1) * 86400000);
  const proxFertilFim = new Date(dum.getTime() + (fertilFim - 1) * 86400000);

  return {
    configurado: true,
    modo: 'REGULAR',
    faseKey,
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
    modo_ciclo: 'REGULAR',
    gestante_ativa: false,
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

window.configureCycleModal = () => {
  const active = getActiveHealthProfile();
  if (!active) return;

  let modal = document.getElementById('cycleConfigModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'cycleConfigModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px';
    document.body.appendChild(modal);
  }

  const curModo = active.gestante_ativa ? 'GESTANTE' : (active.modo_ciclo || 'REGULAR');
  modal.innerHTML = `
    <div class="card" style="max-width:440px;width:100%;border:1px solid rgba(236,72,153,.45)">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h2>🌸 Configurar Saúde Feminina (${_escH(active.nome)})</h2>
        <button type="button" class="btn-ghost" onclick="document.getElementById('cycleConfigModal').remove()">✕</button>
      </div>
      <div style="margin-top:8px">
        <label class="item-sub">Estado Fisiológico / Reprodutivo</label>
        <select id="ccModo" style="width:100%">
          ${Object.entries(FEMALE_STATES_LABELS).map(([k, lbl]) => `<option value="${k}" ${curModo === k ? 'selected' : ''}>${_escH(lbl)}</option>`).join('')}
        </select>
      </div>
      <div style="margin-top:8px">
        <label class="item-sub">1º Dia da Última Menstruação (DUM)</label>
        <input id="ccDum" type="date" value="${_escH(active.data_ultima_menstruacao || active.dum_gestacional || todayBelemISO())}" style="width:100%"/>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
        <div>
          <label class="item-sub">Duração Média do Ciclo (dias)</label>
          <input id="ccCiclo" type="number" min="21" max="45" value="${_escH(active.duracao_ciclo_dias || 28)}" style="width:100%"/>
        </div>
        <div>
          <label class="item-sub">Dias de Sangramento (média)</label>
          <input id="ccMens" type="number" min="2" max="12" value="${_escH(active.duracao_menstruacao_dias || 5)}" style="width:100%"/>
        </div>
      </div>
      <div class="actions-row" style="margin-top:12px;justify-content:flex-end">
        <button type="button" class="btn-ghost" onclick="document.getElementById('cycleConfigModal').remove()">Cancelar</button>
        <button type="button" class="btn-ok" onclick="saveCycleConfigModal('${active.id}')">💾 Salvar Configuração</button>
      </div>
    </div>`;
};

window.saveCycleConfigModal = async (profileId) => {
  const modo = document.getElementById('ccModo')?.value || 'REGULAR';
  const dum = document.getElementById('ccDum')?.value || null;
  const ciclo = Math.max(21, Math.min(45, parseInt(document.getElementById('ccCiclo')?.value || '28', 10) || 28));
  const mens = Math.max(2, Math.min(12, parseInt(document.getElementById('ccMens')?.value || '5', 10) || 5));
  const isGest = modo === 'GESTANTE';

  const { error } = await db.from('perfis_saude').update({
    modo_ciclo: modo,
    gestante_ativa: isGest,
    perfil_abdominal: isGest ? 'GESTACIONAL' : 'PADRAO',
    data_ultima_menstruacao: dum,
    dum_gestacional: isGest ? dum : null,
    duracao_ciclo_dias: ciclo,
    duracao_menstruacao_dias: mens,
    atualizado_em: new Date().toISOString()
  }).eq('id', profileId);

  if (error) return alert(`Erro: ${error.message}`);
  document.getElementById('cycleConfigModal')?.remove();
  await loadHealthData();
};

// === 7. SINAIS VITAIS, ÁGUA & VACINAÇÃO ===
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

// === 8. RENDERIZAÇÃO COMPLETA DO PAINEL CLÍNICO ===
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

  const lastBio = registrosPerfil.find((r) => r.categoria === 'BIOIMPEDANCIA');
  const bioExt = lastBio?.dados_extras || {};
  const pesoKg = lastBio?.valor_numerico ? Number(lastBio.valor_numerico) : null;
  const altCm = Number(active.altura_cm || 0);
  const envCm = Number(active.envergadura_cm || 0);
  const imc = pesoKg && altCm > 80 ? (pesoKg / Math.pow(altCm / 100, 2)).toFixed(1) : null;

  const metaAgua = Number(metas.agua_ml_dia || (pesoKg ? Math.round((pesoKg * 35) / 50) * 50 : 2500));
  const aguaHoje = registrosPerfil
    .filter((r) => r.categoria === 'HIDRATACAO' && r.data_registro === hoje)
    .reduce((acc, r) => acc + Number(r.valor_numerico || 0), 0);
  const pctAgua = Math.min(100, Math.round((aguaHoje / Math.max(1, metaAgua)) * 100));

  // Nutrição hoje (Consumido vs. Ideal)
  const nutTargets = computeNutritionalTargets(active, lifecycle, pesoKg);
  const mealsToday = registrosPerfil.filter((r) => r.categoria === 'REFEICAO' && r.data_registro === hoje);
  const sumKcal = Math.round(mealsToday.reduce((a, r) => a + Number(r.dados_extras?.kcal ?? r.valor_numerico ?? 0), 0));
  const sumProt = Math.round(mealsToday.reduce((a, r) => a + Number(r.dados_extras?.proteina_g ?? r.valor_secundario ?? 0), 0));
  const sumCarb = Math.round(mealsToday.reduce((a, r) => a + Number(r.dados_extras?.carbo_g ?? 0), 0));
  const sumGord = Math.round(mealsToday.reduce((a, r) => a + Number(r.dados_extras?.gordura_g ?? 0), 0));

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

  // Cartão de Ciclo Menstrual (com barra visual das 4 fases + todos os estados)
  let cycleCardHtml = '';
  if (cycleInfo) {
    if (!cycleInfo.configurado) {
      cycleCardHtml = `
        <div class="card" style="border-left:3px solid #ec4899">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <h2>🌸 Ciclo Menstrual & Saúde Feminina (${_escH(active.nome)})</h2>
            <button type="button" class="btn-info" onclick="configureCycleModal()">⚙️ Configurar Ciclo / Estado</button>
          </div>
          <p class="item-sub">Configure a última menstruação ou estado reprodutivo (Ciclo Ativo com 4 Fases, Gestação, Puerpério, Perimenopausa, Menopausa ou Contraceptivo).</p>
        </div>`;
    } else {
      const fourPhasesBar = cycleInfo.modo === 'REGULAR'
        ? `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:8px 0">
            ${[
              { k: 'MENSTRUAL', lbl: '1. Menstrual', c: '#ec4899' },
              { k: 'FOLICULAR', lbl: '2. Folicular', c: '#38bdf8' },
              { k: 'OVULATORIA', lbl: '3. Ovulatória', c: '#f59e0b' },
              { k: 'LUTEA', lbl: '4. Lútea', c: '#a855f7' }
            ].map((ph) => {
              const isCur = cycleInfo.faseKey === ph.k;
              return `<div style="padding:5px 4px;text-align:center;border-radius:6px;font-size:.73rem;border:1px solid ${isCur ? ph.c : 'rgba(255,255,255,.12)'};background:${isCur ? `${ph.c}33` : 'rgba(255,255,255,.03)'};font-weight:${isCur ? '700' : '400'};color:${isCur ? '#fff' : 'var(--muted)'}">${ph.lbl}</div>`;
            }).join('')}
          </div>`
        : '';

      cycleCardHtml = `
        <div class="card" style="border-left:3px solid ${cycleInfo.cor}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <h2>🌸 Saúde Feminina (${_escH(active.nome)})</h2>
            <div class="actions-row" style="flex-wrap:wrap">
              ${cycleInfo.modo === 'REGULAR' || cycleInfo.modo === 'PERIMENOPAUSA'
                ? (cycleInfo.emAndamento
                  ? `<button type="button" class="btn-ok" onclick="logCycleEndToday()">✅ Encerrou Hoje</button>`
                  : `<button type="button" class="btn-info" onclick="logCycleStartToday()">🩸 Iniciou Hoje</button>`)
                : ''}
              <button type="button" class="btn-ghost" onclick="configureCycleModal()">⚙️ Estado / Ciclo</button>
            </div>
          </div>
          ${fourPhasesBar}
          ${cycleInfo.alertaSangramento ? `<div class="badge b-danger" style="margin-top:6px">⚠️ Sangramento ativo há ${cycleInfo.diaCiclo} dias (acima da média)</div>` : ''}
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:8px 0">
            <div class="list-item" style="margin:0"><div><div class="item-sub">Fase / Estado Atual</div><div class="item-title" style="color:${cycleInfo.cor}">${_escH(cycleInfo.fase)}</div></div></div>
            <div class="list-item" style="margin:0"><div><div class="item-sub">Propensão à Gravidez</div><div class="item-title">${_escH(cycleInfo.propensaoGravidez)}</div></div></div>
            ${cycleInfo.proxMenstruacaoISO ? `<div class="list-item" style="margin:0"><div><div class="item-sub">Próxima Menstruação</div><div class="item-title">${cycleInfo.proxMenstruacaoISO.split('-').reverse().join('/')} (${cycleInfo.diasParaProxima >= 0 ? `em ${cycleInfo.diasParaProxima}d` : `${Math.abs(cycleInfo.diasParaProxima)}d atraso`})</div></div></div>` : ''}
            ${cycleInfo.proxFertilIniISO ? `<div class="list-item" style="margin:0"><div><div class="item-sub">Janela Fértil Prevista</div><div class="item-title">${cycleInfo.proxFertilIniISO.slice(5).split('-').reverse().join('/')} a ${cycleInfo.proxFertilFimISO.slice(5).split('-').reverse().join('/')}</div></div></div>` : ''}
          </div>
          <p class="item-sub">💡 <strong>Conduta R.A.T.C.H.E.T.:</strong> ${_escH(cycleInfo.orientacao)}</p>
        </div>`;
    }
  }

  // Barra de progresso nutricional auxiliar
  const macroBar = (lbl, cur, target, unit, color) => {
    const pct = Math.min(100, Math.round((cur / Math.max(1, target)) * 100));
    return `
      <div style="background:rgba(255,255,255,.03);padding:8px;border-radius:8px;border:1px solid rgba(255,255,255,.07)">
        <div style="display:flex;justify-content:space-between;font-size:.78rem">
          <span>${lbl}</span>
          <strong>${cur} / ${target} ${unit} (${pct}%)</strong>
        </div>
        <div style="height:6px;background:rgba(255,255,255,.1);border-radius:4px;margin-top:5px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:${color}"></div>
        </div>
      </div>`;
  };

  const mealsListHtml = mealsToday.length
    ? `<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">${mealsToday.map((m) => `
        <div class="list-item" style="margin:0;align-items:center">
          ${m.foto_url ? `<img src="${_escH(m.foto_url)}" alt="Prato" style="width:52px;height:52px;object-fit:cover;border-radius:8px;margin-right:10px"/>` : ''}
          <div style="flex:1">
            <div class="item-title">${_escH(m.titulo)}</div>
            <div class="item-sub">${_escH(m.detalhes || '')}</div>
          </div>
        </div>`).join('')}</div>`
    : `<p class="item-sub" style="margin-top:6px">Nenhuma refeição registrada hoje para ${_escH(active.nome)}.</p>`;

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

  const vacinasHtml = vacinasPerfil.length
    ? vacinasPerfil.map((v) => `
        <div class="list-item">
          <div>
            <div class="item-title">${_escH(v.vacina_nome)} <span class="badge ${v.status === 'APLICADA' ? 'b-ok' : v.status === 'ATRASADA' ? 'b-danger' : 'b-warn'}">${_escH(v.status)}</span></div>
            <div class="item-sub">${v.data_aplicacao ? `Aplicada em ${v.data_aplicacao}` : v.data_prevista ? `Prevista: ${v.data_prevista}` : 'Calendário preventivo'}</div>
          </div>
          ${v.status !== 'APLICADA' ? `<button type="button" class="btn-ok" onclick="markVaccineApplied('${v.id}')">✓ Marcar Aplicada</button>` : ''}
        </div>`).join('')
    : `<p class="item-sub">Nenhuma vacina registrada para ${_escH(active.nome)}. Clique em "+ Vacina" ou peça ao R.A.T.C.H.E.T. para montar o calendário vacinal (${_escH(lifecycle.label)}).</p>`;

  const tRow = circStatus.todayRow;

  // Resumo antropométrico visível no cabeçalho
  const bioSummaryBits = [
    `Estágio: <strong>${_escH(lifecycle.label)}</strong>`,
    `Altura: <strong>${altCm ? `${altCm} cm` : '—'}</strong>`,
    `Envergadura: <strong>${envCm ? `${envCm} cm` : '—'}</strong>`,
    `Peso: <strong>${pesoKg ? `${pesoKg} kg` : '—'}</strong>`,
    `IMC: <strong>${imc || '—'}</strong>`,
    bioExt.gordura_pct ? `%GC: <strong>${bioExt.gordura_pct}%</strong>` : null,
    bioExt.massa_magra_kg ? `MM: <strong>${bioExt.massa_magra_kg} kg</strong>` : null,
    bioExt.abdomen_cm ? `Abd: <strong>${bioExt.abdomen_cm} cm</strong>` : null,
    bioExt.cintura_cm ? `Cint: <strong>${bioExt.cintura_cm} cm</strong>` : null,
    bioExt.quadril_cm ? `Quad: <strong>${bioExt.quadril_cm} cm</strong>` : null,
    bioExt.panturrilha_cm ? `Pant: <strong>${bioExt.panturrilha_cm} cm</strong>` : null,
    `Sangue: <strong>${_escH(active.tipo_sanguineo || '—')}</strong>`
  ].filter(Boolean).join(' · ');

  dynamicRoot.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2>🩺 Prontuário & Antropometria (${_escH(active.nome)})</h2>
        <div class="actions-row">
          <button type="button" class="btn-info" onclick="openHealthProfileModal()">Editar Prontuário & Medidas</button>
          <button type="button" class="btn-ghost" onclick="typeof selectAgent==='function' && (selectAgent('ratchet'), showTab('jarvis'))">Consultar R.A.T.C.H.E.T.</button>
        </div>
      </div>
      <div class="actions-row" style="margin-top:8px;flex-wrap:wrap">${pillsHtml}</div>
      <div class="item-sub" style="margin-top:8px;line-height:1.5">${bioSummaryBits}</div>
    </div>

    <!-- HOLOGRAMA ANATÔMICO 3D VOLUMÉTRICO + CRONOBIOLOGIA CIRCADIANA -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px;margin-bottom:12px">
      <div class="card" style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at center, ${accent}22 0%, rgba(10,15,25,.96) 76%);border:1px solid ${accent}44">
        <div id="hAvatarSideBadge" class="badge" style="border-color:${accent};color:${accent};margin-bottom:4px">
          3D · Vista Anterior (Frente)
        </div>
        <div class="item-sub" style="font-size:.72rem;margin-bottom:4px">Arraste com o dedo para girar 360°</div>
        <div id="hAvatar3DHost" style="width:100%;height:310px;display:flex;align-items:center;justify-content:center;touch-action:none;cursor:grab">
          <span class="item-sub">Inicializando malha 3D...</span>
        </div>
        <div class="actions-row" style="margin-top:8px;flex-wrap:wrap;justify-content:center">
          <button type="button" id="btnAvatarSpin" class="btn-ghost" onclick="toggleAvatarSpin()">${avatarAutoSpin ? '⏸ Pausar Giro' : '▶ Girar 360°'}</button>
          <button type="button" class="btn-ghost" onclick="flipAvatarView()">🔄 Frente / Perfil / Costas</button>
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
        <button type="button" class="btn-ok" onclick="openMealLogModal()">🍽️ Refeição / Foto</button>
        <button type="button" class="btn-ok" onclick="logWakeUpAdjust()">☀️ Acordei / Sono (0h+)</button>
        <button type="button" class="btn-ghost" onclick="logDaytimeNap()">💤 Cochilo / Sesta</button>
        <button type="button" class="btn-ghost" onclick="logWellnessPulse()">⚡ Energia / Humor / Apetite</button>
        <button type="button" class="btn-ghost" onclick="openHealthProfileModal()">📏 Peso & Circunferências</button>
        <button type="button" class="btn-ghost" onclick="quickLogBloodPressure()">🩺 Pressão (mmHg)</button>
        <button type="button" class="btn-ghost" onclick="quickLogGlucose()">🩸 Glicemia (mg/dL)</button>
      </div>
    </div>

    <!-- NUTRIÇÃO, REFEIÇÕES & CALORIAS / MACROS (CONSUMIDO VS IDEAL) -->
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2>🥗 Nutrição, Refeições & Metas Diárias (${_escH(active.nome)})</h2>
        <button type="button" class="btn-info" onclick="openMealLogModal()">+ Registrar Prato / Foto</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-top:8px">
        ${macroBar('🔥 Calorias', sumKcal, nutTargets.kcal, 'kcal', '#f59e0b')}
        ${macroBar('🥩 Proteínas', sumProt, nutTargets.prot, 'g', '#10b981')}
        ${macroBar('🌾 Carboidratos', sumCarb, nutTargets.carb, 'g', '#38bdf8')}
        ${macroBar('🥑 Gorduras', sumGord, nutTargets.gord, 'g', '#a855f7')}
      </div>
      ${mealsListHtml}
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
  mount3DAnatomyViewport(active, lifecycle, activeSpots, lastBio, hasConstip);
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
