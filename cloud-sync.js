 (() => {
  const getDb = () => window.supabaseClient || window.client || null;

  function normalizeAppointmentInput(input = {}) {
    return {
      service_name: input.serviceName || input.service_name || '',
      price: Number(input.servicePrice ?? input.price ?? 0),
      appointment_date: input.date || input.appointment_date || '',
      appointment_time: input.time || input.appointment_time || '',
      notes: input.notes || ''
    };
  }

  async function criarAgendamentoSupabase(input) {
    const db = getDb();
    if (!db) throw new Error('Cliente Supabase não inicializado.');

    const { data: { user }, error: authErr } = await db.auth.getUser();
    if (authErr || !user) throw new Error('Faça login para agendar.');

    const { data: profile } = await db
      .from('profiles')
      .select('full_name, phone')
      .eq('id', user.id)
      .maybeSingle();

    const payload = normalizeAppointmentInput(input);

    const { data, error } = await db
      .from('appointments')
      .insert({
        user_id: user.id,
        client_id: user.id,
        client_name: profile?.full_name || user.email || '',
        client_phone: profile?.phone || '',
        ...payload
      })
      .select()
      .single();

    if (error) throw new Error('Erro ao salvar agendamento: ' + error.message);
    return data;
  }

  async function listarMeusAgendamentos() {
    const db = getDb();
    if (!db) return [];

    const { data: { user } } = await db.auth.getUser();
    if (!user) return [];

    const { data, error } = await db
      .from('appointments')
      .select('*')
      .or(`user_id.eq.${user.id},client_id.eq.${user.id}`)
      .order('appointment_date', { ascending: false })
      .order('appointment_time', { ascending: false });

    if (error) throw new Error('Erro ao carregar agendamentos: ' + error.message);
    return data || [];
  }

  async function listarTodosAgendamentosDona() {
    const db = getDb();
    if (!db) return [];

    const { data, error } = await db
      .from('appointments')
      .select('*')
      .order('appointment_date', { ascending: true })
      .order('appointment_time', { ascending: true });

    if (error) throw new Error('Erro ao carregar agenda do estúdio: ' + error.message);
    return data || [];
  }

  async function atualizarStatusAgendamento(id, novoStatus) {
    const db = getDb();
    if (!db) throw new Error('Cliente Supabase não inicializado.');

    const { error } = await db
      .from('appointments')
      .update({ status: novoStatus })
      .eq('id', id);

    if (error) throw new Error('Erro ao atualizar status: ' + error.message);
  }

  async function carregarPerfilCloud() {
    const db = getDb();
    if (!db) return null;

    const { data: { user } } = await db.auth.getUser();
    if (!user) return null;

    const { data, error } = await db
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (error) throw new Error('Erro ao carregar perfil: ' + error.message);
    return { user, profile: data || {} };
  }

  async function salvarPerfilCloud(fields = {}) {
    const db = getDb();
    if (!db) throw new Error('Cliente Supabase não inicializado.');

    const { data: { user } } = await db.auth.getUser();
    if (!user) throw new Error('Faça login para salvar o perfil.');

    const { error } = await db
      .from('profiles')
      .upsert({
        id: user.id,
        full_name: fields.full_name ?? '',
        phone: fields.phone ?? '',
        cpf: fields.cpf ?? '',
        address: fields.address ?? '',
        preferences: fields.preferences ?? ''
      }, { onConflict: 'id' });

    if (error) throw new Error('Erro ao salvar perfil: ' + error.message);
  }

  async function alterarSenhaCloud(newPassword) {
    const db = getDb();
    if (!db) throw new Error('Cliente Supabase não inicializado.');
    if (!newPassword || newPassword.length < 6) {
      throw new Error('A nova senha precisa de pelo menos 6 caracteres.');
    }

    const { error } = await db.auth.updateUser({ password: newPassword });
    if (error) throw new Error('Erro ao alterar senha: ' + error.message);
  }

  window.CloudSync = {
    criarAgendamentoSupabase,
    listarMeusAgendamentos,
    listarTodosAgendamentosDona,
    atualizarStatusAgendamento,
    carregarPerfilCloud,
    salvarPerfilCloud,
    alterarSenhaCloud
  };
})();
