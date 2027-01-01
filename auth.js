// 1. INICIALIZAÇÃO DO SUPABASE
const SUPABASE_URL = 'https://bxomaaaxluoiilkpyhup.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_TSSvJmmbyg7zUfagVC9Y3A_fk1HzNtZ';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Helper para limpar CPF ou telefone (deixa só números)
function onlyNumbers(str) {
  return (str || '').replace(/\D/g, '');
}

// 2. LOGIN INTELIGENTE (Aceita E-mail, Telefone ou CPF no mesmo campo)
async function loginInteligente(identificador, senha) {
  const input = identificador.trim();
  let emailParaLogin = input;

  // Se NÃO tiver "@", o usuário digitou CPF ou Telefone
  if (!input.includes('@')) {
    const { data: emailEncontrado, error: rpcError } = await supabaseClient
      .rpc('get_email_by_identifier', { identifier: input });

    if (rpcError) {
      throw new Error('Erro ao verificar cadastro. Tente novamente.');
    }

    if (!emailEncontrado) {
      throw new Error('CPF ou telefone não encontrado.');
    }

    emailParaLogin = emailEncontrado;
  }

  // Faz o login oficial no Supabase Auth usando o e-mail resolvido
  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email: emailParaLogin,
    password: senha,
  });

  if (error) {
    throw new Error('Credenciais inválidas. Verifique seus dados e senha.');
  }

  return data.user;
}

// 3. CADASTRO DE NOVO CLIENTE (Cria conta + salva perfil no banco)
async function cadastrarCliente({ nome, email, telefone, cpf, senha }) {
  const { data: authData, error: authError } = await supabaseClient.auth.signUp({
    email: email.trim().toLowerCase(),
    password: senha,
  });

  if (authError) throw authError;

  const user = authData.user;
  if (!user) throw new Error('Não foi possível criar o usuário.');

  const { error: profileError } = await supabaseClient
    .from('profiles')
    .insert({
      id: user.id,
      email: email.trim().toLowerCase(),
      full_name: nome.trim(),
      phone: onlyNumbers(telefone),
      cpf: onlyNumbers(cpf),
      preferences: {}
    });

  if (profileError) throw profileError;

  return user;
}

// 4. LOGOUT
async function sair() {
  await supabaseClient.auth.signOut();
  // 5. BUSCAR PERFIL DO CLIENTE LOGADO (Dados + Endereço + Preferências)
async function carregarPerfil() {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error) throw error;
  return data;
}

// 6. ATUALIZAR PERFIL E ENDEREÇO
async function atualizarPerfil(dados) {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) throw new Error('Usuário não está logado.');

  const { error } = await supabaseClient
    .from('profiles')
    .update({
      full_name: dados.nome,
      phone: onlyNumbers(dados.telefone),
      cpf: onlyNumbers(dados.cpf),
      cep: onlyNumbers(dados.cep),
      street: dados.rua,
      number: dados.numero,
      complement: dados.complemento,
      neighborhood: dados.bairro,
      city: dados.cidade,
      state: dados.estado,
      updated_at: new Date().toISOString()
    })
    .eq('id', user.id);

  if (error) throw error;
  return true;
}

// 7. SALVAR PREFERÊNCIAS PERSONALIZÁVEIS DO CLIENTE
async function salvarPreferencias(preferenciasObj) {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) throw new Error('Usuário não está logado.');

  const { error } = await supabaseClient
    .from('profiles')
    .update({
      preferences: preferenciasObj,
      updated_at: new Date().toISOString()
    })
    .eq('id', user.id);

  if (error) throw error;
  return true;
}

// 8. TROCAR SENHA
async function trocarSenha(novaSenha) {
  if (!novaSenha || novaSenha.length < 6) {
    throw new Error('A nova senha precisa ter pelo menos 6 caracteres.');
  }

  const { error } = await supabaseClient.auth.updateUser({
    password: novaSenha
  });

  if (error) throw error;
  return true;
  // 9. CRIAR NOVO AGENDAMENTO (Salva direto no Supabase)
async function criarAgendamento({ servico, preco, data, hora, observacoes }) {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) throw new Error('Faça login para agendar um horário.');

  const { data: agendamento, error } = await supabaseClient
    .from('appointments')
    .insert({
      user_id: user.id,
      service_name: servico,
      price: preco || 0,
      appointment_date: data, // formato YYYY-MM-DD
      appointment_time: hora, // formato HH:MM
      status: 'agendado',
      notes: observacoes || ''
    })
    .select()
    .single();

  if (error) throw error;
  return agendamento;
}

// 10. LISTAR HISTÓRICO DE AGENDAMENTOS DO CLIENTE LOGADO
async function carregarAgendamentos() {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabaseClient
    .from('appointments')
    .select('*')
    .eq('user_id', user.id)
    .order('appointment_date', { ascending: false })
    .order('appointment_time', { ascending: false });

  if (error) throw error;
  return data;
}

// 11. CANCELAR AGENDAMENTO
async function cancelarAgendamento(agendamentoId) {
  const { error } = await supabaseClient
    .from('appointments')
    .update({ status: 'cancelado' })
    .eq('id', agendamentoId);

  if (error) throw error;
  return true;
}
}
}
