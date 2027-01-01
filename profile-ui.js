(() => {
  const SELECTORS = {
    name: '#profile-name, #perfil-nome, [name="full_name"]',
    phone: '#profile-phone, #perfil-telefone, [name="phone"]',
    cpf: '#profile-cpf, #perfil-cpf, [name="cpf"]',
    address: '#profile-address, #perfil-endereco, [name="address"]',
    preferences: '#profile-preferences, #perfil-preferencias, [name="preferences"]',
    password: '#new-password, #nova-senha, [name="new_password"]',
    saveBtn: '#btn-salvar-perfil, #save-profile-btn',
    passBtn: '#btn-alterar-senha, #change-password-btn'
  };

  const findEl = (selector) => document.querySelector(selector);

  async function hydrateProfileForm() {
    if (!window.CloudSync) return;
    try {
      const result = await window.CloudSync.carregarPerfilCloud();
      if (!result?.profile) return;
      const p = result.profile;

      const setVal = (sel, val) => {
        const el = findEl(sel);
        if (el && val != null) el.value = val;
      };

      setVal(SELECTORS.name, p.full_name);
      setVal(SELECTORS.phone, p.phone);
      setVal(SELECTORS.cpf, p.cpf);
      setVal(SELECTORS.address, p.address);
      setVal(SELECTORS.preferences, p.preferences);
    } catch (_) {
      // Silencioso até o utilizador abrir a secção de perfil
    }
  }

  function bindProfileEvents() {
    const saveBtn = findEl(SELECTORS.saveBtn);
    if (saveBtn && !saveBtn.dataset.cloudBound) {
      saveBtn.dataset.cloudBound = '1';
      saveBtn.addEventListener('click', async () => {
        try {
          await window.CloudSync.salvarPerfilCloud({
            full_name: findEl(SELECTORS.name)?.value?.trim() || '',
            phone: findEl(SELECTORS.phone)?.value?.trim() || '',
            cpf: findEl(SELECTORS.cpf)?.value?.trim() || '',
            address: findEl(SELECTORS.address)?.value?.trim() || '',
            preferences: findEl(SELECTORS.preferences)?.value?.trim() || ''
          });
          alert('Perfil e preferências guardados na nuvem.');
        } catch (err) {
          alert(err.message);
        }
      });
    }

    const passBtn = findEl(SELECTORS.passBtn);
    if (passBtn && !passBtn.dataset.cloudBound) {
      passBtn.dataset.cloudBound = '1';
      passBtn.addEventListener('click', async () => {
        const pwd = findEl(SELECTORS.password)?.value || '';
        try {
          await window.CloudSync.alterarSenhaCloud(pwd);
          if (findEl(SELECTORS.password)) findEl(SELECTORS.password).value = '';
          alert('Senha atualizada com sucesso.');
        } catch (err) {
          alert(err.message);
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindProfileEvents();
    hydrateProfileForm();
  });

  window.ProfileUI = { hydrateProfileForm, bindProfileEvents };
})();
