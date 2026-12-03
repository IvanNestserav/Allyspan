(async () => {
  const form = document.getElementById('newsletter-form');
  if (!form) return;

  const api = 'https://allyspan-journal-submissions.ivannestserav-msw.workers.dev';
  const button = form.querySelector('button[type="submit"]');
  const status = document.getElementById('newsletter-status');
  const say = message => { status.textContent = window.AllyspanI18n?.t(message) || message; };
  let token = '';
  let widget;
  let sending = false;
  const setToken = value => {
    token = value;
    button.disabled = sending || !token;
  };
  try {
    const response = await fetch(api + '/config', {cache:'no-store', credentials:'omit'});
    const config = await response.json();
    if (!response.ok || !config.newsletter || !config.newsletterSiteKey) throw new Error('Unavailable');
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.addEventListener('error', () => say('Newsletter signup is temporarily unavailable.'));
    script.addEventListener('load', () => {
      widget = window.turnstile.render('#newsletter-security', {
        sitekey:config.newsletterSiteKey, action:'newsletter-signup', appearance:'interaction-only',
        callback:setToken,
        'expired-callback':() => setToken(''),
        'error-callback':() => setToken('')
      });
    });
    document.head.append(script);
  } catch {
    say('Newsletter signup is temporarily unavailable.');
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!token || sending || !form.reportValidity()) return;
    sending = true;
    button.disabled = true;
    say('Saving your signup…');
    try {
      const data = new FormData(form);
      data.set('cf-turnstile-response', token);
      const response = await fetch(api + '/newsletter', {
        method:'POST', body:new URLSearchParams(data), credentials:'omit'
      });
      if (!response.ok || !(await response.json()).subscribed) throw new Error('Signup failed');
      form.reset();
      say('Thanks for signing up for Allyspan updates.');
    } catch {
      say('We couldn’t save your signup. Please try again.');
    } finally {
      sending = false;
      setToken('');
      if (widget !== undefined) window.turnstile.reset(widget);
    }
  });
})();
