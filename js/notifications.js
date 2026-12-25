/* Centre de notifications PulseChat */
const NotificationsModule = {
  userId: null,
  items: [],
  filter: 'all',
  panel: null,
  badge: null,

  async init(userId) {
    this.userId = userId;
    this.ensureUI();
    await this.load();
  },

  ensureUI() {
    if (this.panel) return;
    const actions = document.querySelector('.sidebar-header-actions');
    if (actions && !document.getElementById('btn-notification-center')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'btn-notification-center';
      button.className = 'icon-btn notification-center-trigger';
      button.title = 'Notifications';
      button.setAttribute('aria-label', 'Ouvrir les notifications');
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span id="notification-center-badge" class="notification-center-badge hidden">0</span>';
      actions.prepend(button);
      button.addEventListener('click', () => this.toggle());
    }
    const overlay = document.createElement('div');
    overlay.id = 'notification-center-panel';
    overlay.className = 'notification-center-overlay hidden';
    overlay.innerHTML = '<section class="notification-center" role="dialog" aria-modal="true" aria-labelledby="notification-center-title"><header class="notification-center-head"><div><h2 id="notification-center-title">Notifications</h2><p id="notification-center-summary">Votre activité récente</p></div><button type="button" class="icon-btn" data-notification-close aria-label="Fermer">×</button></header><div class="notification-center-toolbar"><div class="notification-center-filters" role="group" aria-label="Filtrer les notifications"><button type="button" data-notification-filter="all" class="active">Tout</button><button type="button" data-notification-filter="unread">Non lues</button><button type="button" data-notification-filter="group_task">Tâches</button><button type="button" data-notification-filter="message">Messages</button></div><button type="button" id="notification-mark-all" class="notification-mark-all">Tout lire</button></div><div id="notification-center-list" class="notification-center-list" aria-live="polite"><p class="notification-center-empty">Chargement…</p></div></section>';
    document.body.append(overlay);
    this.panel = overlay;
    this.badge = document.getElementById('notification-center-badge');
    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target.closest('[data-notification-close]')) this.close();
      const filter = e.target.closest('[data-notification-filter]');
      if (filter) { this.filter = filter.dataset.notificationFilter; this.render(); }
      const item = e.target.closest('[data-notification-id]');
      if (item) this.openItem(item.dataset.notificationId);
    });
    document.getElementById('notification-mark-all')?.addEventListener('click', () => this.markAllRead());
    document.addEventListener('keydown', e => { if (e.key === 'Escape') this.close(); });
  },

  async load() {
    if (!this.userId || !window.supabaseClient) return;
    const { data, error } = await supabaseClient.from('notifications')
      .select('id,category,title,body,data,is_read,created_at')
      .eq('user_id', this.userId).order('created_at', { ascending: false }).limit(50);
    if (error) { console.warn('Centre de notifications indisponible :', error.message); return; }
    this.items = data || [];
    this.render();
  },

  onIncoming(notification) {
    if (!notification || notification.user_id !== this.userId) return;
    this.items = [notification, ...this.items.filter(item => item.id !== notification.id)].slice(0, 50);
    this.render();
  },

  render() {
    if (!this.panel) return;
    const unread = this.items.filter(item => !item.is_read).length;
    if (this.badge) {
      this.badge.textContent = unread > 99 ? '99+' : String(unread);
      this.badge.classList.toggle('hidden', unread === 0);
    }
    const summary = document.getElementById('notification-center-summary');
    if (summary) summary.textContent = unread ? unread + ' notification(s) non lue(s)' : 'Vous êtes à jour';
    const list = document.getElementById('notification-center-list');
    if (!list) return;
    const filtered = this.items.filter(item => {
      if (this.filter === 'unread') return !item.is_read;
      if (this.filter === 'group_task') return ['group_task','group_task_due'].includes(item.category);
      if (this.filter === 'message') return item.category === 'message';
      return true;
    });
    list.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement('p'); empty.className = 'notification-center-empty';
      empty.textContent = 'Aucune notification dans cette catégorie.'; list.append(empty); return;
    }
    filtered.forEach(item => {
      const row = document.createElement('button'); row.type = 'button';
      row.className = 'notification-center-item' + (item.is_read ? '' : ' is-unread');
      row.dataset.notificationId = item.id;
      const icon = document.createElement('span'); icon.className = 'notification-center-icon';
      icon.textContent = ['group_task','group_task_due'].includes(item.category) ? '✓' : item.category === 'message' ? '✉' : '•';
      const copy = document.createElement('span'); copy.className = 'notification-center-copy';
      const title = document.createElement('strong'); title.textContent = item.title || 'Notification PulseChat';
      const body = document.createElement('span'); body.textContent = item.body || '';
      const date = document.createElement('small');
      const parsed = new Date(item.created_at); date.textContent = Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleString('fr-FR');
      copy.append(title, body, date); row.append(icon, copy);
      if (!item.is_read) { const dot = document.createElement('i'); dot.className = 'notification-center-dot'; dot.setAttribute('aria-label','Non lue'); row.append(dot); }
      list.append(row);
    });
    this.panel.querySelectorAll('[data-notification-filter]').forEach(button => {
      const active = button.dataset.notificationFilter === this.filter;
      button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
    });
  },

  async markRead(id) {
    const { error } = await supabaseClient.from('notifications').update({ is_read: true })
      .eq('id', id).eq('user_id', this.userId);
    if (error) { console.warn('Impossible de marquer la notification comme lue :', error.message); return false; }
    this.items = this.items.map(item => item.id === id ? { ...item, is_read: true } : item);
    this.render(); return true;
  },

  async markAllRead() {
    const ids = this.items.filter(item => !item.is_read).map(item => item.id);
    if (!ids.length) return;
    const { error } = await supabaseClient.from('notifications').update({ is_read: true })
      .eq('user_id', this.userId).eq('is_read', false);
    if (error) { console.warn('Impossible de marquer toutes les notifications :', error.message); return; }
    this.items = this.items.map(item => ({ ...item, is_read: true }));
    this.render();
  },

  async openItem(id) {
    const item = this.items.find(entry => entry.id === id);
    if (!item) return;
    await this.markRead(id);
    this.close();
    const conversationId = item.data?.conversation_id || item.data?.conversationId;
    if (conversationId) document.dispatchEvent(new CustomEvent('pulsechat:open-conversation', { detail: { conversationId } }));
  },

  toggle() {
    if (!this.panel) return;
    const opening = this.panel.classList.contains('hidden');
    this.panel.classList.toggle('hidden', !opening);
    if (opening) this.load();
  },
  close() { this.panel?.classList.add('hidden'); }
};
