/* Préférences par discussion : style personnel + arrière-plan partagé facultatif. */
const ConversationPreferences = {
  KEY: 'pulsechat_conversation_preferences_v1',
  BUCKET: 'pulse-chat-backgrounds',
  activeId: null,
  userId: null,
  appearanceChannel: null,
  appearanceRequest: 0,
  defaults: { wallpaper: '#eef2f7', outgoing: '#2563eb', incoming: '#ffffff', radius: '16', fontSize: '15', personalImagePath: '', backgroundMode: 'shared' },
  palettes: [
    ['Classique','#eef2f7'],['Nuit','#111827'],['Bleu doux','#dbeafe'],['Vert doux','#dcfce7'],
    ['Rose poudré','#fce7f3'],['Sable','#f5ead8'],['Lavande','#ede9fe'],['Ardoise','#e2e8f0']
  ],
  init() {
    this.userId = window.AppController?.currentUser?.id || window.MessagesModule?.currentUserId || null;
    const actions = document.querySelector('.chat-header-actions');
    if (actions && !document.getElementById('btn-conversation-preferences')) {
      const button = document.createElement('button');
      button.type = 'button'; button.id = 'btn-conversation-preferences'; button.className = 'icon-btn';
      button.title = 'Personnaliser cette discussion'; button.setAttribute('aria-label', button.title);
      button.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.3-3.1 1.8 1.8 0 0 1 1.3-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z"/><circle cx="7.5" cy="10" r="1"/><circle cx="11" cy="6.8" r="1"/><circle cx="16" cy="8.2" r="1"/></svg>';
      actions.prepend(button); button.addEventListener('click', () => this.open());
    }
    this.injectModal();
    this.applyForConversation(this.activeId);
  },
  storageKey() {
    const uid = this.userId || window.AppController?.currentUser?.id || window.MessagesModule?.currentUserId || 'local';
    return this.KEY + ':' + uid;
  },
  all() { try { return JSON.parse(localStorage.getItem(this.storageKey()) || '{}') || {}; } catch (_) { return {}; } },
  get(id = this.activeId) { return { ...this.defaults, ...(id ? (this.all()[id] || {}) : {}) }; },
  save(patch) {
    if (!this.activeId) return;
    const all = this.all(); all[this.activeId] = { ...this.get(), ...patch };
    try { localStorage.setItem(this.storageKey(), JSON.stringify(all)); } catch (error) { console.warn('Préférences locales indisponibles', error); }
    this.applyForConversation(this.activeId); this.renderControls();
  },
  client() { return window.supabaseClient || window.supabase || null; },
  async signedUrl(path) {
    if (!path) return null;
    const { data, error } = await this.client().storage.from(this.BUCKET).createSignedUrl(path, 60 * 60);
    if (error) throw error;
    return data?.signedUrl || null;
  },
  setBackgroundImage(url) {
    const container = document.getElementById('messages-container');
    if (!container) return;
    if (url) {
      container.style.setProperty('--pc-chat-bg-image', 'url("' + String(url).replace(/"/g, '%22') + '")');
      container.style.setProperty('--pc-chat-bg-size', 'cover');
      container.style.setProperty('--pc-chat-bg-repeat', 'no-repeat');
    } else {
      ['--pc-chat-bg-image','--pc-chat-bg-size','--pc-chat-bg-repeat'].forEach(name => container.style.removeProperty(name));
    }
  },
  async refreshBackground(id) {
    const request = ++this.appearanceRequest;
    const prefs = this.get(id);
    const mode = prefs.backgroundMode || 'shared';
    try {
      let url = null;
      if (mode === 'shared') {
        const { data, error } = await this.client().from('conversation_appearance').select('background_type,background_value,storage_path,updated_at').eq('conversation_id', id).maybeSingle();
        if (error) throw error;
        if (data?.storage_path) url = await this.signedUrl(data.storage_path);
      }
      if (!url && prefs.personalImagePath) url = await this.signedUrl(prefs.personalImagePath);
      if (request === this.appearanceRequest && id === this.activeId) this.setBackgroundImage(url);
    } catch (error) {
      console.warn('Chargement du fond de discussion impossible :', error);
      if (request === this.appearanceRequest && id === this.activeId) this.setBackgroundImage(null);
    }
  },
  subscribeAppearance(id) {
    if (this.appearanceChannel) this.client()?.removeChannel(this.appearanceChannel);
    this.appearanceChannel = null;
    if (!id || !this.client()) return;
    this.appearanceChannel = this.client().channel('conversation-appearance-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_appearance', filter: 'conversation_id=eq.' + id }, () => this.refreshBackground(id))
      .subscribe();
  },
  applyForConversation(id) {
    this.userId = window.AppController?.currentUser?.id || window.MessagesModule?.currentUserId || this.userId;
    this.activeId = id || null;
    const container = document.getElementById('messages-container');
    if (!container) return;
    if (!id) {
      ['--pc-chat-wallpaper','--pc-chat-outgoing','--pc-chat-incoming','--pc-chat-radius','--pc-chat-font-size','--pc-chat-bg-image'].forEach(name => container.style.removeProperty(name));
      container.removeAttribute('data-personal-chat-style');
      if (this.appearanceChannel) this.client()?.removeChannel(this.appearanceChannel);
      this.appearanceChannel = null;
      return;
    }
    const saved = this.all()[id] || {};
    const prefs = this.get(id);
    const hasCustomStyle = ['wallpaper','outgoing','incoming','radius','fontSize'].some(key => Object.prototype.hasOwnProperty.call(saved, key));
    if (hasCustomStyle) {
      container.dataset.personalChatStyle = 'true';
      container.style.setProperty('--pc-chat-wallpaper', prefs.wallpaper);
      container.style.setProperty('--pc-chat-outgoing', prefs.outgoing);
      container.style.setProperty('--pc-chat-incoming', prefs.incoming);
      container.style.setProperty('--pc-chat-radius', prefs.radius + 'px');
      container.style.setProperty('--pc-chat-font-size', prefs.fontSize + 'px');
    } else {
      container.removeAttribute('data-personal-chat-style');
      ['--pc-chat-wallpaper','--pc-chat-outgoing','--pc-chat-incoming','--pc-chat-radius','--pc-chat-font-size'].forEach(name => container.style.removeProperty(name));
    }
    container.dataset.conversationBackground = 'true';
    this.setBackgroundImage(null);
    this.subscribeAppearance(id);
    this.refreshBackground(id);
  },
  injectModal() {
    if (document.getElementById('conversation-preferences-modal')) return;
    const modal = document.createElement('section');
    modal.id = 'conversation-preferences-modal'; modal.className = 'conversation-preferences-modal hidden';
    modal.innerHTML = `
      <div class="conversation-preferences-backdrop" data-pref-close></div>
      <div class="conversation-preferences-card" role="dialog" aria-modal="true" aria-labelledby="conversation-preferences-title">
        <header><div><h2 id="conversation-preferences-title">Personnaliser la discussion</h2><p>Le thème général de PulseChat reste indépendant de ce réglage.</p></div><button type="button" class="icon-btn" data-pref-close aria-label="Fermer">×</button></header>
        <section class="conversation-pref-background">
          <strong>Arrière-plan de la discussion</strong>
          <p>Choisissez un fond personnel ou un fond partagé avec tous les participants.</p>
          <div class="conversation-pref-mode">
            <label><input type="radio" name="pref-background-mode" value="shared"> Partagé : visible par tous</label>
            <label><input type="radio" name="pref-background-mode" value="personal"> Personnel : visible uniquement par moi</label>
          </div>
          <label class="conversation-pref-upload">Importer une image depuis mon téléphone
            <input id="pref-chat-image" type="file" accept="image/jpeg,image/png,image/webp">
          </label>
          <small>JPG, PNG ou WebP · 10 Mo maximum. L’image sera envoyée dans le stockage sécurisé de PulseChat.</small>
          <div id="pref-chat-image-status" class="conversation-pref-status" role="status"></div>
          <button type="button" class="btn-secondary-sm" id="pref-chat-remove-image">Retirer l’image de fond</button>
        </section>
        <label>Fond de couleur personnel<select id="pref-chat-wallpaper">${this.palettes.map(([name,color])=>`<option value="${color}">${name}</option>`).join('')}</select></label>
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
      if (event.target.closest('#pref-chat-remove-image')) this.removeBackgroundImage();
    });
    modal.querySelector('#pref-chat-font-size').addEventListener('input', event => { modal.querySelector('#pref-chat-font-output').textContent = event.target.value + ' px'; });
    modal.querySelector('#pref-chat-image').addEventListener('change', event => this.uploadBackgroundImage(event.target.files?.[0]));
    modal.querySelectorAll('input[name="pref-background-mode"]').forEach(input => input.addEventListener('change', () => {
      this.save({ backgroundMode: input.value });
      this.setStatus(input.value === 'shared' ? 'Le fond partagé sera affiché s’il existe.' : 'Ton fond personnel sera affiché.');
    }));
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.classList.contains('hidden')) this.close(); });
  },
  setStatus(message, isError = false) {
    const el = document.getElementById('pref-chat-image-status');
    if (el) { el.textContent = message; el.classList.toggle('error', isError); }
  },
  async uploadBackgroundImage(file) {
    if (!file || !this.activeId || !this.userId) return;
    const allowed = ['image/jpeg','image/png','image/webp'];
    if (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024) {
      this.setStatus('Format non accepté ou image supérieure à 10 Mo.', true); return;
    }
    const mode = this.get().backgroundMode || 'shared';
    const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
    const path = this.userId + '/' + mode + '/' + this.activeId + '/' + Date.now() + '.' + ext;
    const input = document.getElementById('pref-chat-image');
    if (input) input.disabled = true;
    this.setStatus('Importation de l’image en cours…');
    try {
      const { error: uploadError } = await this.client().storage.from(this.BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      if (mode === 'shared') {
        const { error } = await this.client().from('conversation_appearance').upsert({
          conversation_id: this.activeId, background_type: 'image', background_value: '', storage_path: path,
          updated_by: this.userId, updated_at: new Date().toISOString()
        }, { onConflict: 'conversation_id' });
        if (error) throw error;
      } else {
        this.save({ personalImagePath: path });
      }
      await this.refreshBackground(this.activeId);
      this.setStatus(mode === 'shared' ? 'Image partagée avec les participants de la discussion.' : 'Image personnelle enregistrée sur ton compte.');
    } catch (error) {
      console.error('Importation du fond impossible :', error);
      this.setStatus('Importation impossible : ' + (error.message || 'erreur inconnue'), true);
    } finally {
      if (input) { input.disabled = false; input.value = ''; }
    }
  },
  async removeBackgroundImage() {
    if (!this.activeId) return;
    const mode = this.get().backgroundMode || 'shared';
    try {
      if (mode === 'shared') {
        const { error } = await this.client().from('conversation_appearance').delete().eq('conversation_id', this.activeId);
        if (error) throw error;
      } else {
        const path = this.get().personalImagePath;
        this.save({ personalImagePath: '' });
        if (path) await this.client().storage.from(this.BUCKET).remove([path]);
      }
      this.setBackgroundImage(null);
      await this.refreshBackground(this.activeId);
      this.setStatus('Image de fond retirée.');
    } catch (error) {
      this.setStatus('Suppression impossible : ' + (error.message || 'erreur inconnue'), true);
    }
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
    modal.querySelectorAll('input[name="pref-background-mode"]').forEach(input => { input.checked = input.value === (p.backgroundMode || 'shared'); });
  },
  open() {
    if (!this.activeId) return;
    this.renderControls();
    this.setStatus('');
    document.getElementById('conversation-preferences-modal')?.classList.remove('hidden');
  },
  close() { document.getElementById('conversation-preferences-modal')?.classList.add('hidden'); }
};
window.ConversationPreferences = ConversationPreferences;
document.addEventListener('DOMContentLoaded', () => ConversationPreferences.init());
window.addEventListener('load', () => ConversationPreferences.init());
