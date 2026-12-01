import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-pulse-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const brl = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));

function getBelemDateISO(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(now);
}

function getBelemHHMM(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Belem',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
}

function brDate(iso: string | null | undefined): string {
  return iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '';
}

function isWithinWindow(horaAtual: string, inicioRaw: string, fimRaw: string): boolean {
  const ini = String(inicioRaw || '08:00').slice(0, 5);
  const fim = String(fimRaw || '21:30').slice(0, 5);
  return ini <= fim
    ? horaAtual >= ini && horaAtual <= fim
    : horaAtual >= ini || horaAtual <= fim;
}

// Busca os avatares já salvos em agentes_conselho.visual_config.avatar_2d_url
async function loadAgentIcons(admin: ReturnType<typeof createClient>): Promise<Record<string, string>> {
  const { data } = await admin.from('agentes_conselho').select('slug, visual_config');
  const map: Record<string, string> = {};
  for (const row of data || []) {
    const url = (row.visual_config as Record<string, unknown> | null)?.avatar_2d_url;
    if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
      map[String(row.slug)] = url.trim();
    }
  }
  return map;
}

async function sendWebPushToUser(
  admin: ReturnType<typeof createClient>,
  usuarioId: string,
  pushPayload: Record<string, unknown>,
) {
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('usuario_id', usuarioId)
    .eq('ativa', true);

  if (!subs?.length) return { enviados: 0, falhas: 0, ultimo_erro: null, sem_assinatura: true };

  let enviados = 0;
  let falhas = 0;
  let ultimoErro: string | null = null;

  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(pushPayload),
        { TTL: 3600, urgency: 'high' },
      );
      enviados++;
      await admin
        .from('push_subscriptions')
        .update({ ultimo_envio_em: new Date().toISOString() })
        .eq('id', s.id);
    } catch (err: unknown) {
      falhas++;
      const e = err as { statusCode?: number; body?: string; message?: string };
      ultimoErro = `[${e?.statusCode || 'ERR'}] ${e?.body || e?.message || String(err)}`.slice(0, 220);
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await admin.from('push_subscriptions').update({ ativa: false }).eq('id', s.id);
      }
    }
  }

  return { enviados, falhas, ultimo_erro: ultimoErro, sem_assinatura: false };
}

interface FinancialCandidate {
  chave_evento: string;
  titulo: string;
  corpo: string;
  prioridade: 'NORMAL' | 'ALTA' | 'URGENTE';
  tag: string;
  requer_investimentos: boolean;
  responsavel_id?: string | null;
  payload_acao: Record<string, unknown>;
  actions: Array<{ action: string; title: string }>;
}

// === SENTINELAS FINANCEIRAS DO J.A.R.V.I.S. (TÍTULOS LIMPOS + AVATAR) ===
async function runFinancialSentinels(
  admin: ReturnType<typeof createClient>,
  pulseUrl: string,
  agentIcons: Record<string, string>,
  now: Date,
  horaLocal: string,
  ignorarJanela = false,
) {
  if (!ignorarJanela && !isWithinWindow(horaLocal, '08:30', '20:30')) {
    return { fin_enviadas: 0, fin_adiadas: 0, fin_fora_janela: true };
  }

  const hojeISO = getBelemDateISO(now);
  const mesAtual = hojeISO.slice(0, 7);

  const [usersRes, radarRes, saldosRes, metasRes] = await Promise.all([
    admin.from('usuarios').select('id, nome, estado_atencao, permissoes_modulos'),
    admin.from('vw_radar_vencimentos').select('*').eq('pago_mes', false),
    admin.from('vw_saldos_e_limites').select('*'),
    admin.from('vw_painel_metas_mes').select('*'),
  ]);

  const usuarios = (usersRes.data || []) as Array<{
    id: string;
    nome: string;
    estado_atencao: string;
    permissoes_modulos?: Record<string, boolean> | null;
  }>;
  const saldos = (saldosRes.data || []) as Array<Record<string, unknown>>;
  const radar = (radarRes.data || []) as Array<Record<string, unknown>>;
  const metas = (metasRes.data || []) as Array<Record<string, unknown>>;

  // Caixa livre estrito em CONTA (nunca mistura VA)
  const contas = saldos.filter((c) => c.tipo === 'CONTA');
  const caixaLivreConta = contas.reduce((s, c) => s + Number(c.saldo_disponivel || 0), 0);
  const fallbackContaId = (contas[0]?.id as string | undefined) || null;

  const candidatos: FinancialCandidate[] = [];

  // SENTINELA 1: VENCIMENTOS E FATURAS
  for (const r of radar) {
    const st = String(r.status_vencimento || '');
    if (!['ATRASADO', 'ALERTA'].includes(st)) continue;

    const dias = Number(r.dias_restantes ?? 99);
    const val = Number(r.valor_previsto || 0);
    const urgente = st === 'ATRASADO' || dias <= 0;
    const faltaCaixa = dias <= 2 && caixaLivreConta < val;

    const prazoTxt = st === 'ATRASADO'
      ? `atrasado há ${Math.abs(dias)}d`
      : dias === 0 ? 'vence HOJE' : `vence em ${dias}d (${brDate(String(r.data_vencimento))})`;

    const avisoCaixa = faltaCaixa
      ? ` ⚠️ Caixa em CONTA (${brl(caixaLivreConta)}) abaixo do valor.`
      : '';

    const isFixoExato = r.origem_tipo === 'CUSTO_FIXO' && r.valor_exato === true;

    candidatos.push({
      chave_evento: `fin:venc:${r.origem_tipo}:${r.origem_id}:${hojeISO}`,
      titulo: urgente ? `🚨 ${String(r.titulo)}` : String(r.titulo),
      corpo: `${brl(val)} — ${prazoTxt}.${avisoCaixa}`,
      prioridade: urgente || faltaCaixa ? 'URGENTE' : 'NORMAL',
      tag: `jarvis-venc-${String(r.origem_id)}`,
      requer_investimentos: false,
      responsavel_id: (r.responsavel_id as string | null) || null,
      payload_acao: isFixoExato
        ? {
            tipo_acao: 'PAGAR_FIXO',
            compromisso_id: r.origem_id,
            valor_pago: val,
            carteira_id: r.carteira_padrao ? null : fallbackContaId,
          }
        : { tipo_acao: 'CIENTE_FINANCEIRO', origem_id: r.origem_id },
      actions: isFixoExato
        ? [{ action: 'confirmar', title: '✅ Já paguei' }, { action: 'adiar', title: '⏰ +3h' }]
        : [{ action: 'confirmar', title: '✓ Ciente' }, { action: 'adiar', title: '⏰ +3h' }],
    });
  }

  // SENTINELA 2: METAS E RITMO DO MÊS (IGNORA USO LIVRE SEM CULPA)
  for (const m of metas) {
    const st = String(m.status_alerta || '');
    if (m.uso_livre_sem_culpa === true) continue;
    if (!['AMARELO', 'VERMELHO'].includes(st)) continue;

    const cat = String(m.categoria || 'Categoria');
    const pct = Math.round(Number(m.pct_consumido || 0));
    const gasto = Number(m.gasto_atual || 0);
    const teto = Number(m.teto_mensal || 0);
    const resta = Number(m.saldo_restante || 0);

    candidatos.push({
      chave_evento: `fin:meta:${mesAtual}:${cat.toLowerCase()}:${st}`,
      titulo: st === 'VERMELHO' ? `🔴 Teto de ${cat} (${pct}%)` : `🟡 ${cat} em ${pct}% do teto`,
      corpo: `${brl(gasto)} de ${brl(teto)}. ${resta > 0 ? `Resta ${brl(resta)} no mês.` : 'Limite mensal atingido.'}`,
      prioridade: st === 'VERMELHO' ? 'ALTA' : 'NORMAL',
      tag: `jarvis-meta-${cat.toLowerCase()}`,
      requer_investimentos: false,
      payload_acao: { tipo_acao: 'CIENTE_FINANCEIRO', categoria: cat },
      actions: [{ action: 'confirmar', title: '✓ Ciente' }, { action: 'adiar', title: '⏰ +3h' }],
    });
  }

  // SENTINELA 3: VIRADA DE TAXAS PROMOCIONAIS & TETO POR CPF
  for (const w of saldos) {
    if (!['RESERVA', 'INVESTIMENTO'].includes(String(w.tipo || ''))) continue;

    const diasFim = w.dias_para_fim_taxa != null ? Number(w.dias_para_fim_taxa) : null;
    if (diasFim !== null && diasFim <= 31) {
      const marco = diasFim < 0 ? 'encerrada'
        : diasFim <= 1 ? '1d'
        : diasFim <= 3 ? '3d'
        : diasFim <= 7 ? '7d'
        : diasFim <= 15 ? '15d'
        : '31d';

      const posTxt = w.taxa_pos_promocao ? ` (cairá para ${w.taxa_pos_promocao}%)` : '';
      const corpoTaxa = diasFim < 0
        ? `Taxa de ${w.taxa_contratada}% ${w.indexador || 'CDI'} encerrou em ${brDate(String(w.data_vencimento_ativo))}. Avalie realocar ${brl(Number(w.saldo_disponivel || 0))}.`
        : `Faltam ${diasFim}d para o fim de ${w.taxa_contratada}% ${w.indexador || 'CDI'} (${brDate(String(w.data_vencimento_ativo))})${posTxt}. Saldo: ${brl(Number(w.saldo_disponivel || 0))}.`;

      candidatos.push({
        chave_evento: `fin:taxa:${w.id}:${String(w.data_vencimento_ativo || '')}:${marco}`,
        titulo: `Taxa · ${String(w.nome)}`,
        corpo: corpoTaxa,
        prioridade: diasFim <= 3 ? 'ALTA' : 'NORMAL',
        tag: `jarvis-taxa-${String(w.id)}`,
        requer_investimentos: true,
        payload_acao: { tipo_acao: 'CIENTE_FINANCEIRO', carteira_id: w.id },
        actions: [{ action: 'confirmar', title: '✓ Ciente' }, { action: 'adiar', title: '⏰ +3h' }],
      });
    }

    const pctTeto = Number(w.pct_teto_promocional || 0);
    if (w.teto_promocional && pctTeto >= 90) {
      candidatos.push({
        chave_evento: `fin:teto:${w.id}:${mesAtual}`,
        titulo: `Teto ${String(w.nome)} (${pctTeto}%)`,
        corpo: `Saldo ${brl(Number(w.saldo_disponivel || 0))} próximo do teto promocional (${brl(Number(w.teto_promocional))}).`,
        prioridade: 'NORMAL',
        tag: `jarvis-teto-${String(w.id)}`,
        requer_investimentos: true,
        payload_acao: { tipo_acao: 'CIENTE_FINANCEIRO', carteira_id: w.id },
        actions: [{ action: 'confirmar', title: '✓ Ciente' }, { action: 'adiar', title: '⏰ +3h' }],
      });
    }
  }

  let finEnviadas = 0;
  let finAdiadas = 0;

  for (const usr of usuarios) {
    const perms = (usr.permissoes_modulos || {}) as Record<string, boolean>;
    if (perms.jarvis === false) continue;

    // Veto de sono absoluto do R.A.T.C.H.E.T.
    if (usr.estado_atencao === 'DORMINDO') {
      finAdiadas += candidatos.length;
      continue;
    }

    const { count: subCount } = await admin
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('usuario_id', usr.id)
      .eq('ativa', true);
    if (!subCount) continue;

    const limite35d = new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000).toISOString();
    const { data: enviadasRows } = await admin
      .from('notificacoes_proativas')
      .select('chave_evento')
      .eq('usuario_id', usr.id)
      .not('chave_evento', 'is', null)
      .gte('criado_em', limite35d);
    const jaEnviadas = new Set((enviadasRows || []).map((x) => String(x.chave_evento)));

    for (const c of candidatos) {
      if (c.requer_investimentos && perms.investimentos === false) continue;
      if (c.responsavel_id && c.responsavel_id !== usr.id) continue;
      if (jaEnviadas.has(c.chave_evento)) continue;

      if (usr.estado_atencao === 'FOCO' && c.prioridade !== 'URGENTE') {
        finAdiadas++;
        continue;
      }

      const { data: nRow } = await admin
        .from('notificacoes_proativas')
        .insert({
          usuario_id: usr.id,
          agente_slug: 'jarvis',
          titulo: c.titulo,
          corpo: c.corpo,
          prioridade: c.prioridade,
          chave_evento: c.chave_evento,
          payload_acao: c.payload_acao,
          status: 'ENVIADA',
        })
        .select('action_token')
        .single();

      const envio = await sendWebPushToUser(admin, usr.id, {
        title: c.titulo,
        body: c.corpo,
        icon: agentIcons.jarvis || null,
        tag: c.tag,
        pulse_url: pulseUrl,
        action_token: nRow?.action_token,
        actions: c.actions,
      });

      if (envio.enviados > 0) {
        finEnviadas++;
        jaEnviadas.add(c.chave_evento);
      }
    }
  }

  return { fin_enviadas: finEnviadas, fin_adiadas: finAdiadas, fin_candidatos: candidatos.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonRes({ error: 'Use método POST.' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? req.headers.get('apikey') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const vapidPublic = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim();
    const vapidPrivate = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim();
    const cronSecret = (Deno.env.get('PULSE_CRON_SECRET') || '').trim();

    if (!vapidPublic || !vapidPrivate) {
      return jsonRes({ error: 'Configure VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY nos Secrets.' }, 500);
    }

    webpush.setVapidDetails('https://pedroaolive-myself.github.io/jarvis-financas/', vapidPublic, vapidPrivate);
    const admin = createClient(supabaseUrl, serviceKey);
    const pulseUrl = `${supabaseUrl}/functions/v1/council_pulse`;

    const payload = await req.json().catch(() => ({}));
    const acao = String(payload.acao || 'pulsar');

    // === 1. RESPOSTA EM SEGUNDO PLANO (BOTÕES DO SW VIA TOKEN EFÊMERO) ===
    if (acao === 'responder_notificacao') {
      const token = String(payload.action_token || '').trim();
      const decisao = String(payload.decisao || '').toLowerCase();
      if (!token || !['confirmar', 'adiar', 'pular'].includes(decisao)) {
        return jsonRes({ error: 'Token ou decisão inválida.' }, 400);
      }

      const { data: notif } = await admin
        .from('notificacoes_proativas')
        .select('*')
        .eq('action_token', token)
        .maybeSingle();

      if (!notif) return jsonRes({ error: 'Notificação não encontrada.' }, 404);
      if (notif.status !== 'ENVIADA') return jsonRes({ ok: true, ja_processada: true });

      const agoraIso = new Date().toISOString();
      const pa = (notif.payload_acao || {}) as Record<string, unknown>;

      if (decisao === 'confirmar') {
        if (pa.tipo_acao === 'PAGAR_FIXO' && pa.compromisso_id && pa.valor_pago) {
          await admin.rpc('pagar_compromisso_fixo', {
            p_usuario_id: notif.usuario_id,
            p_compromisso_id: String(pa.compromisso_id),
            p_valor_pago: Number(pa.valor_pago),
            p_carteira_id: pa.carteira_id ? String(pa.carteira_id) : null,
            p_data_pagamento: getBelemDateISO(),
          });
        } else if (pa.categoria) {
          let perfilSaudeId = (pa.perfil_saude_id as string | null) || null;
          if (!perfilSaudeId && notif.rotina_id) {
            const { data: rot } = await admin
              .from('rotinas_proativas')
              .select('perfil_saude_id')
              .eq('id', notif.rotina_id)
              .maybeSingle();
            perfilSaudeId = rot?.perfil_saude_id || null;
          }
          if (!perfilSaudeId) {
            const { data: usr } = await admin.from('usuarios').select('nome').eq('id', notif.usuario_id).maybeSingle();
            const firstName = String(usr?.nome || '').split(' ')[0];
            const { data: ps } = await admin.from('perfis_saude').select('id, nome').eq('ativo', true);
            const match = (ps || []).find((p) => p.nome.toLowerCase() === firstName.toLowerCase()) || ps?.[0];
            perfilSaudeId = match?.id || null;
          }

          if (perfilSaudeId) {
            await admin.from('diario_saude').insert({
              perfil_saude_id: perfilSaudeId,
              registrado_por_usuario_id: notif.usuario_id,
              data_registro: getBelemDateISO(),
              categoria: String(pa.categoria),
              titulo: String(pa.titulo || notif.titulo),
              valor_numerico: pa.valor != null ? Number(pa.valor) : null,
              unidade: pa.unidade ? String(pa.unidade) : null,
              gravidade: 'BAIXA',
            });
          }
        }
        await admin
          .from('notificacoes_proativas')
          .update({ status: 'CONFIRMADA', resposta_usuario: 'confirmar', respondido_em: agoraIso })
          .eq('id', notif.id);
      } else if (decisao === 'adiar') {
        if (notif.rotina_id) {
          const daqui20m = new Date(Date.now() + 20 * 60 * 1000).toISOString();
          await admin.from('rotinas_proativas').update({ proximo_disparo_em: daqui20m }).eq('id', notif.rotina_id);
          await admin
            .from('notificacoes_proativas')
            .update({ status: 'ADIADA_USUARIO', resposta_usuario: 'adiar', respondido_em: agoraIso })
            .eq('id', notif.id);
        } else {
          const daqui3h = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
          await admin
            .from('notificacoes_proativas')
            .update({ status: 'ADIADA_USUARIO', resposta_usuario: 'adiar', respondido_em: agoraIso, relembrar_em: daqui3h })
            .eq('id', notif.id);
        }
      } else {
        await admin
          .from('notificacoes_proativas')
          .update({ status: 'PULADA', resposta_usuario: 'pular', respondido_em: agoraIso })
          .eq('id', notif.id);
      }

      return jsonRes({ ok: true, decisao });
    }

    // === 2. ROTAS AUTENTICADAS DO APP (CHAVE PÚBLICA & TESTES) ===
    if (acao === 'get_public_key' || acao === 'teste_push' || acao === 'teste_financeiro') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) return jsonRes({ error: 'Token de autenticação ausente.' }, 401);

      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user }, error: authErr } = await userClient.auth.getUser();
      if (authErr || !user) return jsonRes({ error: 'Sessão inválida.' }, 401);

      if (acao === 'get_public_key') return jsonRes({ public_key: vapidPublic });

      const agentIcons = await loadAgentIcons(admin);
      if (acao === 'teste_financeiro') {
        const resFin = await runFinancialSentinels(admin, pulseUrl, agentIcons, new Date(), getBelemHHMM(), true);
        return jsonRes({ ok: true, ...resFin });
      }

      const { data: perfil } = await admin
        .from('usuarios')
        .select('id, nome, estado_atencao')
        .eq('auth_user_id', user.id)
        .maybeSingle();

      if (!perfil) return jsonRes({ error: 'Perfil não vinculado em public.usuarios.' }, 404);

      const paTeste = { categoria: 'HIDRATACAO', titulo: 'Água (Lembrete)', valor: 250, unidade: 'ml' };
      const { data: nRow } = await admin
        .from('notificacoes_proativas')
        .insert({
          usuario_id: perfil.id,
          agente_slug: 'ratchet',
          titulo: 'Hora de hidratar',
          corpo: `${perfil.nome.split(' ')[0]}, toque em "Já bebi" para gravar +250 ml sem abrir o app.`,
          prioridade: 'NORMAL',
          payload_acao: paTeste,
          status: 'ENVIADA',
        })
        .select('action_token')
        .single();

      const envio = await sendWebPushToUser(admin, perfil.id, {
        title: 'Hora de hidratar',
        body: `${perfil.nome.split(' ')[0]}, toque em "Já bebi" para gravar +250 ml sem abrir o app.`,
        icon: agentIcons.ratchet || null,
        tag: 'ratchet-teste',
        pulse_url: pulseUrl,
        action_token: nRow?.action_token,
        actions: [
          { action: 'confirmar', title: '✅ Já bebi' },
          { action: 'adiar', title: '⏰ +20 min' },
        ],
      });

      if (envio.enviados === 0 && envio.ultimo_erro) {
        return jsonRes({ ok: false, error: `Falha no disparo Push: ${envio.ultimo_erro}`, ...envio });
      }
      return jsonRes({ ok: true, estado_atencao: perfil.estado_atencao, ...envio });
    }

    // === 3. PULSO AGENDADO DO CONSELHO (CRON A CADA 15 MIN) ===
    const headerSecret = req.headers.get('x-pulse-secret') || String(payload.secret || '');
    if (!cronSecret || headerSecret !== cronSecret) {
      return jsonRes({ error: 'Não autorizado para pulsar.' }, 401);
    }

    const now = new Date();
    const horaLocal = getBelemHHMM(now);
    const agentIcons = await loadAgentIcons(admin);

    // 3A. ROTINAS PERIÓDICAS (R.A.T.C.H.E.T. & PERSONALIZADAS)
    const { data: rotinas } = await admin
      .from('rotinas_proativas')
      .select('*, usuarios:usuario_id(id, nome, estado_atencao)')
      .eq('ativa', true)
      .lte('proximo_disparo_em', now.toISOString());

    let disparadas = 0;
    let adiadasAtencao = 0;
    let foraJanela = 0;

    for (const r of rotinas || []) {
      const usr = r.usuarios as { id: string; nome: string; estado_atencao: string } | null;
      if (!usr) continue;

      if (!isWithinWindow(horaLocal, r.janela_inicio, r.janela_fim)) {
        foraJanela++;
        continue;
      }

      const bloqueado = (usr.estado_atencao === 'DORMINDO' || usr.estado_atencao === 'FOCO') && r.prioridade !== 'URGENTE';
      if (bloqueado) {
        adiadasAtencao++;
        const daqui30m = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
        await admin.from('rotinas_proativas').update({ proximo_disparo_em: daqui30m }).eq('id', r.id);
        await admin.from('notificacoes_proativas').insert({
          rotina_id: r.id,
          usuario_id: usr.id,
          agente_slug: r.agente_slug,
          titulo: r.titulo,
          corpo: r.mensagem,
          prioridade: r.prioridade,
          payload_acao: r.payload_acao || {},
          status: 'ADIADA_ATENCAO',
        });
        continue;
      }

      const pa = { ...(r.payload_acao || {}), perfil_saude_id: r.perfil_saude_id || null };
      const { data: nRow } = await admin
        .from('notificacoes_proativas')
        .insert({
          rotina_id: r.id,
          usuario_id: usr.id,
          agente_slug: r.agente_slug,
          titulo: r.titulo,
          corpo: r.mensagem,
          prioridade: r.prioridade,
          payload_acao: pa,
          status: 'ENVIADA',
        })
        .select('action_token')
        .single();

      const actions = r.tipo === 'HIDRATACAO'
        ? [{ action: 'confirmar', title: '✅ Já bebi' }, { action: 'adiar', title: '⏰ +20 min' }]
        : [{ action: 'confirmar', title: '✅ Feito' }, { action: 'adiar', title: '⏰ +20 min' }];

      const envio = await sendWebPushToUser(admin, usr.id, {
        title: r.titulo,
        body: r.mensagem,
        icon: agentIcons[String(r.agente_slug)] || null,
        tag: `pulse-${r.agente_slug}-${r.tipo}`,
        pulse_url: pulseUrl,
        action_token: nRow?.action_token,
        actions,
      });

      if (envio.enviados > 0) disparadas++;
      const proximo = new Date(now.getTime() + Math.max(15, Number(r.intervalo_minutos || 120)) * 60 * 1000).toISOString();
      await admin
        .from('rotinas_proativas')
        .update({ ultimo_disparo_em: now.toISOString(), proximo_disparo_em: proximo })
        .eq('id', r.id);
    }

    // 3B. REENVIO DE ALERTAS FINANCEIROS ADIADOS (+3h)
    let reenviados = 0;
    const { data: sonecas } = await admin
      .from('notificacoes_proativas')
      .select('*, usuarios:usuario_id(id, estado_atencao)')
      .eq('status', 'ADIADA_USUARIO')
      .not('relembrar_em', 'is', null)
      .lte('relembrar_em', now.toISOString());

    for (const s of sonecas || []) {
      const usr = s.usuarios as { id: string; estado_atencao: string } | null;
      if (!usr || usr.estado_atencao === 'DORMINDO') continue;

      const { data: nNova } = await admin
        .from('notificacoes_proativas')
        .insert({
          usuario_id: usr.id,
          agente_slug: s.agente_slug,
          titulo: `🔁 ${s.titulo}`,
          corpo: s.corpo,
          prioridade: s.prioridade,
          chave_evento: s.chave_evento,
          payload_acao: s.payload_acao || {},
          status: 'ENVIADA',
        })
        .select('action_token')
        .single();

      const pa = (s.payload_acao || {}) as Record<string, unknown>;
      const actions = pa.tipo_acao === 'PAGAR_FIXO'
        ? [{ action: 'confirmar', title: '✅ Já paguei' }, { action: 'adiar', title: '⏰ +3h' }]
        : [{ action: 'confirmar', title: '✓ Ciente' }, { action: 'adiar', title: '⏰ +3h' }];

      const envio = await sendWebPushToUser(admin, usr.id, {
        title: `🔁 ${s.titulo}`,
        body: s.corpo,
        icon: agentIcons[String(s.agente_slug)] || null,
        tag: `jarvis-snooze-${s.id}`,
        pulse_url: pulseUrl,
        action_token: nNova?.action_token,
        actions,
      });
      if (envio.enviados > 0) reenviados++;
      await admin.from('notificacoes_proativas').update({ status: 'REENVIADA', relembrar_em: null }).eq('id', s.id);
    }

    // 3C. SENTINELAS FINANCEIRAS DO J.A.R.V.I.S.
    const finRes = await runFinancialSentinels(admin, pulseUrl, agentIcons, now, horaLocal, false);

    // 3D. LIMPEZA DIÁRIA DE REGISTROS > 90 DIAS (03:00–03:19 BELÉM)
    let limpos90d = 0;
    if (horaLocal >= '03:00' && horaLocal < '03:20') {
      const { data: qtd } = await admin.rpc('limpar_registros_efemeros_90d');
      limpos90d = Number(qtd || 0);
    }

    return jsonRes({
      ok: true,
      hora_belem: horaLocal,
      disparadas_rotinas: disparadas,
      adiadas_atencao: adiadasAtencao,
      fora_janela: foraJanela,
      reenviados_soneca: reenviados,
      ...finRes,
      limpos_90d: limpos90d,
    });
  } catch (err) {
    return jsonRes({ error: err instanceof Error ? err.message : 'Erro interno no pulso.' }, 500);
  }
});
