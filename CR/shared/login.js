// Entrada con correo y código para el panel instalado: en iPhone una app instalada no comparte la sesión con Safari,
// y al abrir un enlace desde WhatsApp en Chrome tampoco hay sesión. Los permisos los decide después tg_can_view().
import { sb, net, isNetworkError } from './sb.js?v=11';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=4';

export function showLogin(root, { title, icon, done }) {
  root.className = '';
  root.innerHTML = `<form class="cr-login">
    <img src="${icon}" alt="">
    <h1>${title}</h1>
    <p>Введите почту, с которой вы входите в приложение команды. Мы отправим код.</p>
    <label>Электронная почта<input name="email" type="email" autocomplete="email" required></label>
    <label hidden>Код из письма<input name="code" inputmode="numeric" autocomplete="one-time-code"></label>
    <p role="status"></p>
    <button class="btn btn-main" type="submit">Получить код</button>
  </form>`;
  const form = root.querySelector('form');
  const { email, code } = form.elements;
  const status = form.querySelector('[role=status]');
  const button = form.querySelector('button');
  const post = async (path, body) => {
    const r = await net(`${SUPABASE_URL}/functions/v1/coffee-api/auth/${path}`, {
      method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const value = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(value.error || 'Не получилось. Попробуйте ещё раз.');
    return value;
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    status.textContent = '';
    const address = email.value.trim().toLowerCase();
    try {
      if (code.parentElement.hidden) {
        await post('request', { email: address });
        code.parentElement.hidden = false;
        code.required = true;
        email.readOnly = true;
        status.textContent = 'Код отправлен на почту.';
        button.textContent = 'Войти';
        code.focus();
      } else {
        const { session } = await post('verify', { email: address, token: code.value.trim() });
        const { error } = await sb.auth.setSession(session);
        if (error) throw error;
        await done();
      }
    } catch (err) {
      status.textContent = isNetworkError(err) ? 'Нет связи. Попробуйте ещё раз.' : err.message;
    } finally {
      button.disabled = false;
    }
  });
}
