/* Préférences personnelles par discussion — stockage local, jamais partagé */
const ConversationPreferences = {
  KEY: 'pulsechat_conversation_preferences_v1',
  activeId: null,
  userId: null,
  defaults: { wallpaper: '#eef2f7', outgoing: '#2563eb', incoming: '#ffffff', radius: '16', fontSize: '15' },
  palettes: [
    ['Classique','#eef2f7'],['Nuit','#111827'],['Bleu doux','#dbeafe'],['Vert doux','#dcfce7'],
    ['Rose poudré','#fce7f3'],['Sable','#f5ead8'],['Lavande','#ede9fe'],['Ardoise','#e2e8f0']
  ],
  init() {
    this.userId = window.AppController?.currentUser?.id || window.MessagesModule?.currentUserId || null;
    const actions = document.querySelector('.chat-header-actions');
    if (actions && !document.getElementById('btn-conversation-preferences')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'btn-conversation-preferences';
      button.className = 'icon-btn';
      button.title = 'Personnaliser cette discussion';
      button.setAttribute('aria-label', 'Personnaliser cette discussion');
      button.textContent = '🎨';
      actions.prepend(button);
      button.addEventListener('click', () => this.open());
    }
    this.injectModal();
    this.applyForConversation(this.activeId);
  },
  storageKey() {
    const uid = this.userId || window.AppController?.currentUser?.id || window.MessagesModule?.currentUserId || 'local';
    return this.KEY + ':' + uid;
  },
  all() {
    try { return JSON.parse(localStorage.getItem(this.storageKey()) || '{}') || {}; }
    catch (_) { return {}; }
  },
  get(id = this.activeId) {
    return { ...this.defaults, ...(id ? (this.all()[id] || {}) : {}) };
  },
  save(patch) {
    if (!this.activeId) return;
    const all = this.all();
    all[this.activeId] = { ...this.get(), ...patch };
    try { localStorage.setItem(this.storageKey(), JSON.stringify(all)); }
    catch (error) { console.warn('Préférences locales indisponibles', error); }
    this.applyForConversation(this.activeId);
    this.renderControls();
  },
  applyForConversation(id) {
    this.activeId = id || null;
    const container = document.getElementById('messages-container');
    if (!container) return;
    if (!id) {
      ['--pc-chat-wallpaper','--pc-chat-outgoing','--pc-chat-incoming','--pc-chat-radius','--pc-chat-font-size'].forEach(name => container.style.removeProperty(name));
      container.removeAttribute('data-personal-chat-style');
      return;
    }
    const prefs = this.get(id);
    container.dataset.personalChatStyle = 'true';
    container.style.setProperty('--pc-chat-wallpaper', prefs.wallpaper);
    container.style.setProperty('--pc-chat-outgoing', prefs.outgoing);
    container.style.setProperty('--pc-chat-incoming', prefs.incoming);
    container.style.setProperty('--pc-chat-radius', prefs.radius + 'px');
    container.style.setProperty('--pc-chat-font-size', prefs.fontSize + 'px');
  },
  injectModal() {
    if (document.getElementById('conversation-preferences-modal')) return;
    const modal = document.createElement('section');
    modal.id = 'conversation-preferences-modal';
    modal.className = 'conversation-preferences-modal hidden';
    modal.innerHTML = `
      <div class="conversation-preferences-backdrop" data-pref-close></div>
      <div class="conversation-preferences-card" role="dialog" aria-modal="true" aria-labelledby="conversation-preferences-title">
        <header><div><h2 id="conversation-preferences-title">Personnaliser la discussion</h2><p>Ces réglages restent visibles uniquement sur ton appareil.</p></div><button type="button" class="icon-btn" data-pref-close aria-label="Fermer">×</button></header>
        <label>Fond de discussion<select id="pref-chat-wallpaper">${this.palettes.map(([name,color])=>`<option value="${color}">${name}</option>`).join('')}</select></label>
        <div class="conversation-pref-colors">
          <label>Couleur de tes bulles<input id="pref-chat-outgoing" type="color"></label>
          <label>Couleur des bulles reçues<input id="pref-chat-incoming" type="color"></label>
        </div>
        <label>Forme des bulles<select id="pref-chat-radius"><option value="8">Carrée</option><option value="14">Arrondie</option><option value="20">Très arrondie</option><option value="28">Capsule</option></select></label>
        <label>Taille du texte <output id="pref-chat-font-output">15 px</output><input id="pref-chat-font-size" type="range" min="13" max="20" step="1"></label>
        <footer><button type="button" class="btn-secondary-sm" id="pref-chat-reset">Réinitialiser</button><button type="button" class="btn-primary" id="pref-chat-save">Enregistrer</button></footer>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', event => {
      if (event.target.closest('[data-pref-close]')) this.close();
      if (event.target.closest('#pref-chat-save')) this.save(this.readControls());
      if (event.target.closest('#pref-chat-reset')) this.save({ ...this.defaults });
    });
    modal.querySelector('#pref-chat-font-size').addEventListener('input', event => {
      modal.querySelector('#pref-chat-font-output').textContent = event.target.value + ' px';
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.classList.contains('hidden')) this.close(); });
  },
  readControls() {
    const modal = document.getElementById('conversation-preferences-modal');
    return {
      wallpaper: modal.querySelector('#pref-chat-wallpaper').value,
      outgoing: modal.querySelector('#pref-chat-outgoing').value,
      incoming: modal.querySelector('#pref-chat-incoming').value,
      radius: modal.querySelector('#pref-chat-radius').value,
      fontSize: modal.querySelector('#pref-chat-font-size').value
    };
  },
  renderControls() {
    const modal = document.getElementById('conversation-preferences-modal');
    if (!modal || !this.activeId) return;
    const p = this.get();
    modal.querySelector('#pref-chat-wallpaper').value = p.wallpaper;
    modal.querySelector('#pref-chat-outgoing').value = p.outgoing;
    modal.querySelector('#pref-chat-incoming').value = p.incoming;
    modal.querySelector('#pref-chat-radius').value = p.radius;
    modal.querySelector('#pref-chat-font-size').value = p.fontSize;
    modal.querySelector('#pref-chat-font-output').textContent = p.fontSize + ' px';
  },
  open() {
    if (!this.activeId) return;
    this.renderControls();
    document.getElementById('conversation-preferences-modal')?.classList.remove('hidden');
  },
  close() { document.getElementById('conversation-preferences-modal')?.classList.add('hidden'); }
};
window.ConversationPreferences = ConversationPreferences;
document.addEventListener('DOMContentLoaded', () => ConversationPreferences.init());
window.addEventListener('load', () => ConversationPreferences.init());
