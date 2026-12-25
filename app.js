// Holds no secrets and talks to no server. The signing key sits in the phone's secure storage and
// Telegram releases it only after a fingerprint or face check. The signature goes back through the bot.
const tg = window.Telegram.WebApp;
const bio = tg.BiometricManager;
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const KEY = { name: 'ECDSA', namedCurve: 'P-256' };

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const say = (text) => { $('message').textContent = text; };
const call = (method, ...args) => new Promise((resolve) => bio[method](...args, (...r) => resolve(r)));
const sign = async (key, text) => b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(text)));

// What kind of request it is. Nothing about its contents is in the page address.
const KINDS = {
  send_email: ['✉️', 'Send this email?'], reply_email: ['↩️', 'Send this reply?'], calendar_change: ['🗓', 'Change your calendar?'],
  site_login: ['🔑', 'Sign in to this website?'], site_fill: ['📝', 'Type this into the website?'], site_press: ['🌐', 'Press this button?'],
  webchat_session: ['💬', 'Start this web chat?'], webchat_message: ['💬', 'Send this chat message?'],
};

function finish(data) {
  tg.HapticFeedback?.notificationOccurred('success');
  tg.sendData(JSON.stringify(data)); // also closes this window
}

async function enrol() {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 8) return say('Enter the 8-character code shown on your PC.');
  const [granted] = await call('requestAccess', { reason: 'To sign Hermes approvals with your fingerprint or face' });
  if (!granted) return say('Fingerprint or face access is needed. You can allow it in Telegram settings.');
  const pair = await crypto.subtle.generateKey(KEY, true, ['sign', 'verify']);
  const publicKey = b64(await crypto.subtle.exportKey('spki', pair.publicKey));
  const [saved] = await call('updateBiometricToken', b64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)));
  if (!saved) return say('The signing key could not be saved on this phone.');
  finish({ type: 'enrol', code, publicKey, signature: await sign(pair.privateKey, `hermes-enrol|${code}|${publicKey}`) });
}

async function decide(decision) {
  const [ok, token] = await call('authenticate', { reason: decision === 'approve' ? 'Approve this request' : 'Deny this request' });
  if (!ok || !token) return say('Not signed. Try again.');
  const key = await crypto.subtle.importKey('pkcs8', bytes(token), KEY, false, ['sign']);
  const [id, nonce, digest] = ['id', 'n', 'd'].map((k) => query.get(k));
  finish({ type: 'decision', id, nonce, decision, signature: await sign(key, `hermes-approval|${id}|${nonce}|${digest}|${decision}`) });
}

function button(id, text, run) {
  $(id).textContent = text;
  $(id).onclick = async () => {
    $('yes').disabled = $('no').disabled = true;
    try {
      await run();
    } catch {
      say('Something went wrong. Nothing was approved.');
    }
    $('yes').disabled = $('no').disabled = false;
  };
}

async function main() {
  tg.ready();
  tg.expand?.();
  if (!tg.isVersionAtLeast('7.2')) return say('Update Telegram, then try again.');
  if (!bio.isInited) await call('init');
  if (!bio.isBiometricAvailable) return say('Open this on your phone, with fingerprint or face unlock turned on.');
  if (query.get('mode') === 'enrol') {
    $('icon').textContent = '🔐';
    $('title').textContent = 'Set up signing';
    say('This creates a signing key that stays on this phone. It replaces any earlier key.');
    $('code-row').hidden = false;
    button('yes', 'Create key', enrol);
    $('no').hidden = true;
  } else {
    if (!bio.isBiometricTokenSaved) return say('This phone has no signing key yet. Run the enrol command on your PC.');
    const [icon, title] = (Object.hasOwn(KINDS, query.get('k') ?? '') && KINDS[query.get('k')]) || ['🛡️', 'Approve this request?'];
    $('icon').textContent = icon;
    $('title').textContent = title;
    say('The full details are in the chat. Check that this code matches.');
    $('ref').textContent = (query.get('d') ?? '').slice(0, 6).toUpperCase();
    $('ref').hidden = false;
    button('yes', 'Approve and sign', () => decide('approve'));
    button('no', 'Deny', () => decide('deny'));
  }
  $('buttons').hidden = false;
}
main().catch(() => say('This page only works inside Telegram.'));
