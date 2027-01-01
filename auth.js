// =====================================================
// BRUNA RAMOS BEAUTY STUDIO - AUTENTICAÇÃO E PERFIL
// Arquivo: auth.js
// =====================================================

function getSupabase() {
  if (typeof supabaseClient !== 'undefined' && supabaseClient) {
    return supabaseClient;
  }
  if (window.supabaseClient) {
    return window.supabaseClient;
  }
  const cfg = window.BR_STUDIO_SUPABASE_CONFIG || {};
  if (window.supabase && cfg.url && cfg.publishableKey) {
    window.supabaseClient = window.supabase.createClient(cfg.url, cfg.publishableKey);
    return window.supabaseClient;
  }
  throw new Error('Supabase não configurado. Verifique o supabase-config.js.');
}

function apenasNumeros(valor) {
  return String(valor || '').replace(/\D/g, '');
}

// 1. CADASTRAR NOVO CLIENTE (E-mail + Senha + Perfil em `profiles`)
async function cadastrarCliente({ nome, email, telefone, cpf, senha }) {
  const client = getSupabase();

  const emailLimpo = String(email || '').trim().toLowerCase();
  const phoneLimpo = apenasNumeros(telefone);
  const cpfLimpo = apenasNumeros(cpf);

  if (!nome || !emailLimpo || !senha) {
    throw new Error('Preencha nome, e-mail e senha.');
  }
  if (!emailLimpo.includes('@')) {
    throw new Error('No cadastro, informe um e-mail válido.');
  }

  const { data, error } = await client.auth.signUp({
    email: emailLimpo,
    password: senha,
    options: {
      data: {
        full_name: nome.trim(),
        phone: phoneLimpo,
        cpf: cpfLimpo
      }
    }
  });

  if (error) throw error;
  const user = data?.user;

  if (user) {
    const { error: profileError } = await client.from('profiles').upsert({
      id: user.id,
      email: emailLimpo,
      full_name: nome.trim(),
      phone: phoneLimpo,
      cpf: cpfLimpo
    });
    if (profileError) {
      console.warn('Aviso ao salvar perfil em profiles:', profileError.message);
    }
  }

  return user;
}

// 2. LOGIN INTELIGENTE (E-mail, Telefone ou CPF)
async function loginInteligente(identificador, senha) {
  const client = getSupabase();
  const idLimpo = String(identificador || '').trim();

  if (!idLimpo || !senha) {
    throw new Error('Informe seu e-mail, telefone ou CPF e a senha.');
  }

  let emailParaLogin = idLimpo.toLowerCase();

  // Se não tiver "@", resolve telefone/CPF -> email via RPC seguro (ou fallback em profiles)
  if (!idLimpo.includes('@')) {
    const digitos = apenasNumeros(idLimpo);
    if (!digitos) {
      throw new Error('Digite um e-mail, telefone ou CPF válido.');
    }

    let emailEncontrado = null;
    try {
      const { data: rpcEmail } = await client.rpc('buscar_email_login', {
        p_identificador: digitos
      });
      if (rpcEmail) emailEncontrado = rpcEmail;
    } catch (e) {}

    if (!emailEncontrado) {
      const { data: perfil } = await client
        .from('profiles')
        .select('email')
        .or(`cpf.eq.${digitos},phone.eq.${digitos}`)
        .maybeSingle();
      emailEncontrado = perfil?.email || null;
    }

    if (!emailEncontrado) {
      throw new Error('Conta não encontrada para este telefone ou CPF. Confira o cadastro ou entre com seu e-mail.');
    }
    emailParaLogin = String(emailEncontrado).trim().toLowerCase();
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: emailParaLogin,
    password: senha
  });

  if (error) throw new Error('E-mail/telefone/CPF ou senha inválidos.');

  // Garante que email/nome/telefone/cpf estejam sincronizados em `profiles` após o login
  const user = data?.user;
  if (user) {
    const meta = user.user_metadata || {};
    await client.from('profiles').upsert({
      id: user.id,
      email: user.email,
      ...(meta.full_name ? { full_name: meta.full_name } : {}),
      ...(meta.phone ? { phone: apenasNumeros(meta.phone) } : {}),
      ...(meta.cpf ? { cpf: apenasNumeros(meta.cpf) } : {})
    });
  }

  return user;
}

// 3. CARREGAR PERFIL DO CLIENTE LOGADO
async function carregarPerfil() {
  const client = getSupabase();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;

  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    console.warn('Erro ao carregar perfil:', error.message);
    return {
      id: user.id,
      email: user.email,
      full_name: user.user_metadata?.full_name || '',
      phone: user.user_metadata?.phone || '',
      cpf: user.user_metadata?.cpf || ''
    };
  }

  return data;
}

// 4. ATUALIZAR PERFIL / ENDEREÇO / PREFERÊNCIAS
async function atualizarPerfil(dados) {
  const client = getSupabase();
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Usuário não autenticado.');

  const payload = {
    id: user.id,
    email: user.email,
    ...dados
  };
  if (payload.phone) payload.phone = apenasNumeros(payload.phone);
  if (payload.cpf) payload.cpf = apenasNumeros(payload.cpf);

  const { data, error } = await client
    .from('profiles')
    .upsert(payload)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// 5. SAIR DA CONTA
async function sair() {
  const client = getSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
  return true;
}

// 6. TROCAR SENHA
async function trocarSenha(novaSenha) {
  const client = getSupabase();
  if (!novaSenha || String(novaSenha).length < 6) {
    throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
  }
  const { error } = await client.auth.updateUser({ password: novaSenha });
  if (error) throw error;
  return true;
}

// 7. CRIAR AGENDAMENTO (tabela `bookings`)
async function criarAgendamento({ servico, preco, data, hora, nome, telefone, serviceId }) {
  const client = getSupabase();
  const { data: agendamento, error } = await client
    .from('bookings')
    .insert({
      service_id: serviceId || null,
      service_name: servico,
      price: preco || 0,
      booking_date: data,
      booking_time: hora,
      client_name: nome || '',
      client_phone: telefone || '',
      status: 'pendente'
    })
    .select()
    .single();

  if (error) throw error;
  return agendamento;
}

// 8. LISTAR HISTÓRICO DE AGENDAMENTOS
async function carregarAgendamentos() {
  const client = getSupabase();
  const { data, error } = await client
    .from('bookings')
    .select('*')
    .order('booking_date', { ascending: false })
    .order('booking_time', { ascending: false });

  if (error) throw error;
  return data;
}

// 9. CANCELAR AGENDAMENTO
async function cancelarAgendamento(agendamentoId) {
  const client = getSupabase();
  const { error } = await client
    .from('bookings')
    .update({ status: 'cancelado' })
    .eq('id', agendamentoId);

  if (error) throw error;
  return true;
}

// EXPÕE TODAS AS FUNÇÕES NO ESCOPO GLOBAL (WINDOW)
window.cadastrarCliente = cadastrarCliente;
window.loginInteligente = loginInteligente;
window.carregarPerfil = carregarPerfil;
window.atualizarPerfil = atualizarPerfil;
window.sair = sair;
window.trocarSenha = trocarSenha;
window.criarAgendamento = criarAgendamento;
// Salva um novo agendamento no Supabase
async function criarAgendamentoSupabase({ serviceName, servicePrice, date, time, notes = '' }) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Faça login para agendar.');

  const { data: profile } = await client
    .from('profiles')
    .select('full_name, phone')
    .eq('id', user.id)
    .single();

  const { data, error } = await client
    .from('appointments')
    .insert({
      client_id: user.id,
      client_name: profile?.full_name || user.email,
      client_phone: profile?.phone || '',
      service_name: serviceName,
      service_price: servicePrice,
      appointment_date: date,
      appointment_time: time,
      notes
    })
    .select()
    .single();

  if (error) throw new Error('Erro ao salvar agendamento: ' + error.message);
  return data;
}

// Lista os agendamentos da cliente logada
async function listarMeusAgendamentos() {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return [];

  const { data, error } = await client
    .from('appointments')
    .select('*')
    .eq('client_id', user.id)
    .order('appointment_date', { ascending: false })
    .order('appointment_time', { ascending: false });

  if (error) throw new Error('Erro ao carregar agendamentos: ' + error.message);
  return data || [];
}

// Lista TODOS os agendamentos (para o Painel da Dona)
async function listarTodosAgendamentosDona() {
  const { data, error } = await client
    .from('appointments')
    .select('*')
    .order('appointment_date', { ascending: true })
    .order('appointment_time', { ascending: true });

  if (error) throw new Error('Erro ao carregar agenda do estúdio: ' + error.message);
  return data || [];
}

// Atualiza o status (ex.: cancelar ou concluir)
async function atualizarStatusAgendamento(id, novoStatus) {
  const { error } = await client
    .from('appointments')
    .update({ status: novoStatus })
    .eq('id', id);

  if (error) throw new Error('Erro ao atualizar status: ' + error.message);
}
window.carregarAgendamentos = carregarAgendamentos;
window.cancelarAgendamento = cancelarAgendamento;
