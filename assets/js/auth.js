// ==========================================================
// Veltrix accounts: sign up / log in modal, nav account chip,
// and download buttons that ask for an account first.
// Uses Supabase Auth (settings in config.js). With no Supabase keys,
// accounts are off and download buttons work for everyone.
// ==========================================================
(function () {
  const cfg = window.VELTRIX_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const listeners = [];
  let sb = null;
  let user = null;
  let pendingDownload = false;
  let resolveReady, isReady = false;
  const ready = new Promise(r => (resolveReady = () => { isReady = true; r(); }));

  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };

  // ---------- helpers ----------
  function displayName(u) {
    if (!u) return '';
    const m = u.user_metadata || {};
    return m.username || m.user_name || m.preferred_username || m.full_name || m.name || (u.email || 'Player').split('@')[0];
  }
  function friendlyError(err) {
    const msg = (err && (err.message || err.error_description)) || String(err || 'Something went wrong.');
    if (/invalid login credentials/i.test(msg)) return 'Wrong email or password.';
    if (/already registered|already exists/i.test(msg)) return 'An account with this email already exists. Try logging in instead.';
    if (/email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox (and spam folder).';
    if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.';
    if (/password should be at least/i.test(msg)) return 'Your password needs to be at least 6 characters.';
    if (/failed to fetch|network/i.test(msg)) return 'Could not reach the account server. Check your internet connection.';
    return msg;
  }
  function toast(text) {
    let t = $('.toast');
    if (!t) { t = el('div', { className: 'toast', role: 'status' }); document.body.appendChild(t); }
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3600);
  }
  // ---------- bans ----------
  // Ban a user in Supabase (Authentication > Users > Ban user). Supabase then refuses
  // their logins; this turns the site red for them and blocks the download buttons.
  const BAN_KEY = 'veltrix-banned';
  let banned = null;
  try { banned = JSON.parse(localStorage.getItem(BAN_KEY) || 'null'); } catch (e) { banned = null; }
  const isBanError = err => /banned/i.test((err && (err.code || '')) + ' ' + (err && (err.message || '')));
  function banText() {
    const until = banned && banned.until ? new Date(banned.until) : null;
    const forever = !until || until.getFullYear() > 2200;
    return forever ? 'permanently' : 'until ' + until.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  function applyBan() {
    document.documentElement.classList.toggle('banned', !!banned);
    let bar = document.getElementById('ban-bar');
    if (!banned) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = el('div', { id: 'ban-bar', role: 'alert' });
      document.body.insertBefore(bar, document.body.firstChild);
    }
    bar.innerHTML = '<strong>⛔ BANNED</strong><span></span>';
    bar.querySelector('span').textContent = (banned.name ? banned.name + ' has' : 'This account has') + ' been banned from Veltrix ' + banText() + '. You can\'t download Veltrix or use your account.';
  }
  function setBanned(info) {
    banned = info;
    if (info) localStorage.setItem(BAN_KEY, JSON.stringify(info)); else localStorage.removeItem(BAN_KEY);
    applyBan();
    renderNav();
    listeners.forEach(fn => { try { fn(user, info ? 'BANNED' : 'UNBANNED'); } catch (err) { console.error(err); } });
  }
  // A ban that has run out clears itself.
  if (banned && banned.until && new Date(banned.until) < new Date()) { banned = null; localStorage.removeItem(BAN_KEY); }
  if (document.body) applyBan(); else document.addEventListener('DOMContentLoaded', applyBan);

  // Ask Supabase whether this visitor is (still) banned. Signed in: ask for the user record.
  // Signed out (banned users get logged out): ask the veltrix_ban_status database function
  // (see supabase-setup.sql). When the ban is lifted, the site goes back to normal by itself.
  let checking = false;
  async function checkBan() {
    if (!sb || checking) return;
    checking = true;
    try {
      const { data: sess } = await sb.auth.getSession();
      if (sess.session) {
        const { data, error } = await sb.auth.getUser();
        const u = data && data.user, until = u && u.banned_until;
        if (isBanError(error) || (until && new Date(until) > new Date())) {
          setBanned({ id: sess.session.user.id, email: sess.session.user.email, name: displayName(sess.session.user), until: until || (banned && banned.until) || null });
        } else if (u && banned) {
          liftBan();
        }
        return;
      }
      if (!banned) return;
      const { data, error } = await sb.rpc('veltrix_ban_status', { uid: banned.id || null, mail: banned.email || null });
      if (error) return; // function not installed yet, or offline
      if (!data || new Date(data) <= new Date()) liftBan();
      else if (data !== banned.until) setBanned(Object.assign({}, banned, { until: data }));
    } finally {
      checking = false;
    }
  }
  function liftBan() {
    setBanned(null);
    toast('✅ Your ban has been lifted. Welcome back to Veltrix!');
  }

  function startDownload() {
    if (banned) return toast('⛔ Banned accounts can\'t download Veltrix.');
    toast('Your download is starting…');
    window.location.href = cfg.downloadUrl;
  }

  // ---------- modal ----------
  const OAUTH_LABEL = { discord: 'Discord', google: 'Google', github: 'GitHub' };
  let modal, mode = 'signup';

  function buildModal() {
    const oauth = (cfg.oauthProviders || []).map(p =>
      `<button type="button" class="btn btn-ghost btn-block" data-oauth="${p}">Continue with ${OAUTH_LABEL[p] || p}</button>`).join('');
    modal = el('div', { className: 'modal-backdrop', id: 'auth-modal' }, `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <img class="modal-logo" src="assets/emblem.png" alt="">
        <h2 id="auth-title">Create your account</h2>
        <p class="sub" id="auth-sub">Join Veltrix to download the engine.</p>
        <div id="auth-main">
          <div class="auth-tabs" role="tablist">
            <button type="button" data-mode="signup">Sign up</button>
            <button type="button" data-mode="login">Log in</button>
          </div>
          ${oauth ? `<div class="oauth">${oauth}</div><div class="divider">or with email</div>` : ''}
          <form class="auth-form" novalidate>
            <div class="field" data-only="signup">
              <label for="auth-username">Username</label>
              <input class="input" id="auth-username" name="username" autocomplete="username" maxlength="20" placeholder="CoolDev42">
            </div>
            <div class="field" data-only="signup login forgot">
              <label for="auth-email">Email</label>
              <input class="input" id="auth-email" name="email" type="email" autocomplete="email" placeholder="you@example.com">
            </div>
            <div class="field" data-only="signup login newpass">
              <label for="auth-password" id="auth-password-label">Password</label>
              <input class="input" id="auth-password" name="password" type="password" autocomplete="current-password" placeholder="At least 6 characters">
            </div>
            <div class="row" data-only="login">
              <span></span><button type="button" class="link" data-mode="forgot">Forgot password?</button>
            </div>
            <p class="form-msg" id="auth-msg" aria-live="polite"></p>
            <button class="btn btn-primary btn-block btn-lg" type="submit" id="auth-submit">Create account</button>
            <p class="row" data-only="forgot" style="justify-content:center"><button type="button" class="link" data-mode="login">Back to log in</button></p>
          </form>
          <p class="auth-note" data-only="signup">By signing up you agree to use Veltrix responsibly. We'll never share your email.</p>
        </div>
        <div id="auth-done" class="auth-done" hidden></div>
      </div>`);
    document.body.appendChild(modal);

    modal.addEventListener('click', e => { if (e.target === modal) closeAuth(); });
    $('.modal-close', modal).addEventListener('click', closeAuth);
    modal.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    modal.querySelectorAll('[data-oauth]').forEach(b => b.addEventListener('click', () => oauthSignIn(b.dataset.oauth)));
    $('form', modal).addEventListener('submit', onSubmit);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')) closeAuth(); });
  }

  const TEXT = {
    signup: ['Create your account', 'Join Veltrix to download the engine.', 'Create account'],
    login: ['Welcome back', 'Log in to your Veltrix account.', 'Log in'],
    forgot: ['Reset your password', "Enter your email and we'll send you a reset link.", 'Send reset link'],
    newpass: ['Choose a new password', 'Enter a new password for your account.', 'Save new password'],
  };

  function setMode(m, subOverride) {
    mode = m;
    const [title, sub, btn] = TEXT[m];
    $('#auth-title', modal).textContent = title;
    $('#auth-sub', modal).textContent = subOverride || sub;
    $('#auth-submit', modal).textContent = btn;
    $('#auth-password-label', modal).textContent = m === 'newpass' ? 'New password' : 'Password';
    $('#auth-password', modal).autocomplete = m === 'login' ? 'current-password' : 'new-password';
    modal.querySelectorAll('[data-only]').forEach(n => { n.hidden = !n.dataset.only.split(' ').includes(m); });
    modal.querySelectorAll('.auth-tabs button').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    $('.auth-tabs', modal).hidden = m === 'forgot' || m === 'newpass';
    const oauth = $('.oauth', modal); if (oauth) { oauth.hidden = !(m === 'signup' || m === 'login'); oauth.nextElementSibling.hidden = oauth.hidden; }
    $('#auth-main', modal).hidden = false;
    $('#auth-done', modal).hidden = true;
    msg('');
    setTimeout(() => { const first = modal.querySelector('.field:not([hidden]) input'); if (first) first.focus(); }, 30);
  }

  function msg(text, kind = 'error') { const m = $('#auth-msg', modal); m.textContent = text; m.className = 'form-msg ' + (text ? kind : ''); }

  function showDone(icon, title, body, button) {
    $('#auth-main', modal).hidden = true;
    $('#auth-title', modal).textContent = title;
    $('#auth-sub', modal).textContent = '';
    const done = $('#auth-done', modal);
    done.hidden = false;
    done.innerHTML = `<div class="big-icon">${icon}</div><p style="color:var(--muted)"></p>`;
    done.querySelector('p').textContent = body;
    if (button) done.appendChild(button);
  }

  function openAuth(m = 'signup', opts = {}) {
    if (!modal) buildModal();
    setMode(m, opts.sub);
    if (!enabled) {
      const dl = el('a', { className: 'btn btn-primary btn-lg btn-block', href: cfg.downloadUrl, textContent: 'Download Veltrix now' });
      dl.addEventListener('click', e => { e.preventDefault(); closeAuth(); startDownload(); });
      showDone('🔒', 'Accounts are coming soon', 'Veltrix accounts are almost ready. Until then you can download the engine without an account.', dl);
    }
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeAuth() {
    if (!modal) return;
    modal.classList.remove('open');
    document.body.style.overflow = '';
    pendingDownload = false;
  }

  async function onSubmit(e) {
    e.preventDefault();
    const username = $('#auth-username', modal).value.trim();
    const email = $('#auth-email', modal).value.trim();
    const password = $('#auth-password', modal).value;
    const btn = $('#auth-submit', modal);

    if (mode === 'signup' && !/^[A-Za-z0-9_]{3,20}$/.test(username)) return msg('Username must be 3–20 letters, numbers or underscores.');
    if (mode !== 'newpass' && !/^\S+@\S+\.\S+$/.test(email)) return msg('Please enter a valid email address.');
    if ((mode === 'signup' || mode === 'newpass') && password.length < 6) return msg('Your password needs to be at least 6 characters.');
    if (mode === 'login' && !password) return msg('Please enter your password.');

    btn.disabled = true; msg('');
    try {
      await ready;
      if (!sb) throw new Error('Could not reach the account server (network).');
      const here = location.origin + location.pathname.replace(/[^/]*$/, '');
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { username }, emailRedirectTo: here + 'account.html' } });
        if (error) throw error;
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('User already registered');
        if (!data.session) {
          pendingDownload = false;
          showDone('✉', 'Check your email', `We sent a confirmation link to ${email}. Click it to activate your account, then you can download Veltrix.`);
        } else {
          afterSignIn(`Welcome to Veltrix, ${username}!`);
        }
      } else if (mode === 'login') {
        const { data: li, error } = await sb.auth.signInWithPassword({ email, password });
        if (error && isBanError(error)) {
          closeAuth();
          setBanned({ name: null, email, until: null });
          return checkBan(); // fills in the ban end date
        }
        if (error) throw error;
        if (banned) setBanned(null);
        afterSignIn('Logged in. Welcome back!');
        checkBan();
      } else if (mode === 'forgot') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: here + 'account.html' });
        if (error) throw error;
        showDone('✉', 'Check your email', `If an account exists for ${email}, you'll get a link to reset your password.`);
      } else if (mode === 'newpass') {
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw error;
        showDone('✓', 'Password updated', 'Your new password is saved.');
      }
    } catch (err) {
      msg(friendlyError(err));
    } finally {
      btn.disabled = false;
    }
  }

  function afterSignIn(text) {
    const wantDownload = pendingDownload;
    closeAuth();
    toast(text);
    if (wantDownload) setTimeout(startDownload, 600);
  }

  async function oauthSignIn(provider) {
    await ready;
    if (pendingDownload) sessionStorage.setItem('veltrix-download-after-login', '1');
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.href.split('#')[0] } });
    if (error) msg(friendlyError(error));
  }

  async function signOut() {
    if (!sb) return;
    await sb.auth.signOut();
    toast('You have been signed out.');
  }

  // ---------- nav account chip ----------
  function renderNav() {
    const slot = document.getElementById('account-slot');
    if (!slot) return;
    if (banned) {
      slot.innerHTML = '<span class="ban-chip">⛔ Banned</span>';
      return;
    }
    if (!user) {
      slot.innerHTML = `<button type="button" class="btn btn-ghost btn-sm" data-auth="login">Log in</button>
                        <button type="button" class="btn btn-ghost btn-sm hide-mobile" data-auth="signup">Sign up</button>`;
      slot.querySelectorAll('[data-auth]').forEach(b => b.addEventListener('click', () => openAuth(b.dataset.auth)));
      return;
    }
    const name = displayName(user);
    slot.innerHTML = `<div class="account-chip" tabindex="0" aria-haspopup="true">
        <span class="avatar"></span><span class="name"></span>
        <div class="account-menu" role="menu">
          <a href="account.html" role="menuitem">My account</a>
          <a href="${cfg.downloadUrl}" data-download role="menuitem">Download Veltrix</a>
          <div class="sep"></div>
          <button type="button" class="danger" data-signout role="menuitem">Sign out</button>
        </div></div>`;
    $('.avatar', slot).textContent = name.charAt(0);
    $('.name', slot).textContent = name;
    const chip = $('.account-chip', slot), menu = $('.account-menu', slot);
    chip.addEventListener('click', e => { if (!e.target.closest('.account-menu')) menu.classList.toggle('open'); });
    chip.addEventListener('keydown', e => { if (e.key === 'Enter') menu.classList.toggle('open'); });
    document.addEventListener('click', e => { if (!chip.contains(e.target)) menu.classList.remove('open'); });
    $('[data-signout]', slot).addEventListener('click', signOut);
  }

  // ---------- download buttons ----------
  document.addEventListener('click', async e => {
    const a = e.target.closest('[data-download]');
    if (!a) return;
    e.preventDefault();
    if (banned) return startDownload();
    if (!enabled || !cfg.requireAccountToDownload) return startDownload();
    await ready;
    if (!sb || user) return startDownload();
    pendingDownload = true;
    openAuth('signup', { sub: 'Create a free account to download Veltrix Engine.' });
  });

  // ---------- public API ----------
  window.VeltrixAuth = {
    enabled, ready,
    get user() { return user; },
    get client() { return sb; },
    get banned() { return banned; },
    banText,
    displayName, openAuth, signOut, startDownload, toast, friendlyError,
    onChange(fn) { listeners.push(fn); if (!enabled || isReady) fn(user, 'INITIAL'); },
  };

  // ---------- boot ----------
  function setUser(u, event) {
    user = u;
    renderNav();
    listeners.forEach(fn => { try { fn(user, event); } catch (err) { console.error(err); } });
  }

  if (!enabled) {
    resolveReady();
    document.addEventListener('DOMContentLoaded', renderNav);
    return;
  }

  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  s.onload = async () => {
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data } = await sb.auth.getSession();
    setUser(data.session ? data.session.user : null, 'INITIAL');
    resolveReady();
    checkBan();
    addEventListener('focus', checkBan);
    setInterval(() => { if (banned) checkBan(); }, 20000);
    sb.auth.onAuthStateChange((event, session) => {
      setUser(session ? session.user : null, event);
      if (event === 'PASSWORD_RECOVERY') openAuth('newpass');
      if (event === 'SIGNED_IN' && sessionStorage.getItem('veltrix-download-after-login')) {
        sessionStorage.removeItem('veltrix-download-after-login');
        setTimeout(startDownload, 600);
      }
    });
  };
  s.onerror = () => { console.error('Could not load Supabase'); resolveReady(); };
  document.head.appendChild(s);
  document.addEventListener('DOMContentLoaded', renderNav);
})();
