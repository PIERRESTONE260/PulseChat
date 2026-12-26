/**
 * PAGE PARAMÈTRES PULSECHAT
 *
 * À placer dans : js/settings.js
 * À charger dans index.html APRÈS safety.js et whatsapp-pro.js :
 *     <script src="js/settings.js"></script>
 * Et la feuille de style, juste après css/style.css :
 *     <link rel="stylesheet" href="css/settings.css">
 *
 * Le module crée lui-même la page (aucun autre HTML à modifier) et remplace l'action
 * du bouton ⚙ de la barre latérale : il ouvre désormais cette page. Le profil reste
 * modifiable depuis la carte « Mon compte ».
 *
 * POUR AJOUTER UNE FONCTIONNALITÉ PLUS TARD, enregistrer une nouvelle carte :
 *     SettingsModule.registerSection({
 *         id: 'ma-fonction',          // identifiant unique
 *         title: 'Ma fonctionnalité', // titre de la carte
 *         order: 35,                  // position (10 compte, 20 contacts, 30 apparence, 40 confidentialité…)
 *         render(body, settings) { body.innerHTML = '<p>Contenu…</p>'; }
 *     });
 *
 * Contacts : les numéros restent sur l'appareil (stockage local). Ils sont envoyés au
 * serveur uniquement pour détecter qui utilise PulseChat (fonction
 * find_contacts_on_pulsechat de migration_parametres_v7.sql) ; aucun numéro n'y est conservé.
 */

const SettingsModule = {
    currentUserId: null,
    page: null,
    sections: [],
    activeSection: 'account',
    appLockConfigured: false,

    NOTIFICATIONS_KEY: 'pulsechat_notifications_v1',
    GENERAL_PREFS_KEY: 'pulsechat_general_prefs_v1',
    generalPrefs: { fontSize: '100', wallpaper: 'plain' },
    notificationPrefs: { enabled: true, sound: true, browser: true, soundId: 'classic' },
    pendingNotificationSound: null,
    pushBusy: false,
    pushStatus: 'unknown',
    // À renseigner avec la clé publique VAPID du projet. Ne jamais mettre la clé privée ici.
    PUSH_VAPID_PUBLIC_KEY: PULSECHAT_VAPID_PUBLIC_KEY,

    CONTACTS_KEY: 'pulsechat_contacts_v1',
    LEGACY_DIGITS_KEY: 'pulsechat_phone_contacts_v23',
    MAX_CONTACTS: 500,

    contacts: [],              // [{ digits, name, raw }]
    matches: new Map(),        // digits normalisés -> utilisateur PulseChat trouvé
    detecting: false,
    contactsImporting: false,
    detectError: null,
    lastDetectAt: null,
    blockedProfiles: [],

    COUNTRIES: [
        ['+243|CD', 'République Démocratique du Congo (+243)'],
        ['+33|FR', 'France (+33)'],
        ['+32|BE', 'Belgique (+32)'],
        ['+1|CA', 'Canada (+1)'],
        ['+225|CI', "Côte d'Ivoire (+225)"],
        ['+237|CM', 'Cameroun (+237)'],
        ['+221|SN', 'Sénégal (+221)'],
        ['+250|RW', 'Rwanda (+250)'],
        ['+255|TZ', 'Tanzanie (+255)'],
        ['+27|ZA', 'Afrique du Sud (+27)']
    ],

    // ------------------------------------------------------------------
    // INITIALISATION
    // ------------------------------------------------------------------
    async init() {
        const { data } = await supabaseClient.auth.getSession();
        const user = data?.session?.user;
        if (!user) return;

        this.currentUserId = user.id;
        await this.loadPrivacyPrefs();
        this.loadNotificationPrefs();
        this.loadGeneralPrefs();
        this.appLockConfigured = Boolean(localStorage.getItem('pulsechat_lock_hash'));
        this.loadContacts();

        // L'import des contacts a quitté la page Statuts : il se fait maintenant ici (section Contacts)
        document.getElementById('btn-sync-phone-contacts')?.remove();

        if (!this.injectPage()) return;

        this.registerBuiltInSections();
        this.bindEvents();
        this.hookOtherModules();
        this.renderAll();
    },

    esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    injectPage() {
        if (document.getElementById('settings-page')) {
            this.page = document.getElementById('settings-page');
            return true;
        }
        const anchor = document.getElementById('statuses-page');
        if (!anchor) return false;

        const page = document.createElement('section');
        page.id = 'settings-page';
        page.className = 'statuses-page settings-page hidden';
        page.setAttribute('aria-label', 'Paramètres');
        page.innerHTML = `
            <header class="statuses-page-header">
                <button type="button" class="icon-btn" id="btn-back-from-settings" title="Retour" aria-label="Retour">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <line x1="19" y1="12" x2="5" y2="12"></line>
                        <polyline points="12 19 5 12 12 5"></polyline>
                    </svg>
                </button>
                <div class="statuses-header-titles">
                    <h2>Paramètres</h2>
                    <small>Compte, contacts et préférences</small>
                </div>
            </header>
            <nav class="settings-nav" id="settings-nav" aria-label="Catégories des paramètres"></nav>
            <div class="statuses-scroll-body settings-body" id="settings-body"></div>
        `;
        anchor.insertAdjacentElement('afterend', page);
        this.page = page;
        return true;
    },

    registerSection(def) {
        if (!def || !def.id || typeof def.render !== 'function') return;
        if (!this.sections.some((s) => s.id === def.id)) {
            this.sections.push(def);
        }
        this.sections.sort((a, b) => (a.order || 50) - (b.order || 50));
        if (this.page && this.currentUserId) this.renderAll();
    },

    registerBuiltInSections() {
        this.registerSection({ id: 'account', title: 'Mon compte', order: 10, render: (body) => this.renderAccount(body) });
        this.registerSection({ id: 'contacts', title: 'Contacts', order: 20, render: (body) => this.renderContactsSection(body) });
        this.registerSection({ id: 'appearance', title: 'Apparence', order: 30, render: (body) => this.renderAppearance(body) });
        this.registerSection({ id: 'themes', title: 'Thèmes des conversations', order: 32, render: (body) => this.renderConversationThemes(body) });
        this.registerSection({ id: 'bubbles', title: 'Bulles de messages', order: 34, render: (body) => this.renderBubbleStyles(body) });
        this.registerSection({ id: 'notifications', title: 'Notifications', order: 35, render: (body) => this.renderNotifications(body) });
        this.registerSection({ id: 'privacy', title: 'Confidentialité et sécurité', order: 40, render: (body) => this.renderPrivacy(body) });
        this.registerSection({ id: 'session', title: 'Session', order: 100, render: (body) => this.renderSession(body) });
    },

    renderAll() {
        const container = document.getElementById('settings-body');
        if (!container) return;
        container.innerHTML = '';
        const nav = document.getElementById('settings-nav');
        if (nav) {
            nav.innerHTML = this.sections.map((def) => `<button type="button" class="settings-nav-item" data-settings-section="${this.esc(def.id)}" aria-current="${def.id === this.activeSection ? 'page' : 'false'}">${this.esc(def.title || '')}</button>`).join('');
        }

        this.sections.forEach((def) => {
            const card = document.createElement('section');
            card.className = 'settings-card';
            card.dataset.section = def.id;
            card.innerHTML = `<h3 class="settings-card-title">${this.esc(def.title || '')}</h3><div class="settings-card-body"></div>`;
            container.appendChild(card);
            try {
                def.render(card.querySelector('.settings-card-body'), this);
            } catch (err) {
                console.error(`Erreur section paramètres "${def.id}" :`, err);
            }
        });
        if (!this.sections.some((section) => section.id === this.activeSection)) {
            this.activeSection = this.sections[0]?.id || null;
        }
        this.setActiveSection(this.activeSection);
    },

    setActiveSection(id) {
        if (!this.sections.some((section) => section.id === id)) return;
        this.activeSection = id;
        document.querySelectorAll('#settings-body [data-section]').forEach((card) => {
            const active = card.dataset.section === id;
            card.hidden = !active;
            card.setAttribute('aria-hidden', String(!active));
        });
        document.querySelectorAll('#settings-nav [data-settings-section]').forEach((button) => {
            const active = button.dataset.settingsSection === id;
            button.classList.toggle('active', active);
            button.setAttribute('aria-current', active ? 'page' : 'false');
        });
    },

    rerenderSection(id) {
        const card = document.querySelector(`#settings-body [data-section="${id}"] .settings-card-body`);
        const def = this.sections.find((s) => s.id === id);
        if (card && def) def.render(card, this);
    },

    // ------------------------------------------------------------------
    // OUVERTURE / FERMETURE
    // ------------------------------------------------------------------
    open() {
        if (!this.page) return;
        this._origStatusesClose?.();
        this.page.classList.remove('hidden');
        if (window.innerWidth <= 768) {
            window.history.pushState({ settingsPageOpen: true }, '');
        }
        this.renderAll();
        this.loadBlocked();
        this.detectContacts();
        this.refreshPushStatus();
    },

    close() {
        if (!this.page || this.page.classList.contains('hidden')) return;
        this.page.classList.add('hidden');
    },

    bindEvents() {
        // Le bouton ⚙ de la barre latérale ouvre maintenant la page Paramètres
        document.addEventListener('click', (e) => {
            const gear = e.target.closest('#btn-open-profile');
            if (!gear) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            this.open();
        }, true);

        document.getElementById('btn-back-from-settings')?.addEventListener('click', () => {
            if (window.history.state && window.history.state.settingsPageOpen) {
                window.history.back();
            } else {
                this.close();
            }
        });

        window.addEventListener('popstate', () => this.close());

        const nav = document.getElementById('settings-nav');
        nav?.addEventListener('click', (e) => this.handleClick(e));

        const body = document.getElementById('settings-body');
        body?.addEventListener('click', (e) => this.handleClick(e));
        body?.addEventListener('change', (e) => {
            if (e.target.matches('[data-privacy-key]')) {
                this.savePrivacyPref(e.target.dataset.privacyKey, e.target);
            }
            if (e.target.matches('[data-sound-select]')) this.pendingNotificationSound = e.target.value;
            if (e.target.id === 'settings-font-size') {
                this.generalPrefs.fontSize = e.target.value;
                this.applyComfortPrefs();
                this.saveGeneralPrefs();
            }
            if (e.target.id === 'app-lock-timeout') {
                localStorage.setItem('pulsechat_lock_timeout_minutes', e.target.value);
                AppController?.resetLockTimer?.();
            }
            if (e.target.id === 'app-lock-background') {
                localStorage.setItem('pulsechat_lock_on_background', String(e.target.checked));
            }
        });
        body?.addEventListener('submit', (e) => this.handleSubmit(e));

        // Le numéro vient d'être enregistré ou modifié : on rafraîchit
        document.addEventListener('phone:updated', () => {
            this.rerenderSection('account');
        });
    },

    // Quand l'application ferme la page Statuts (navigation), on ferme aussi les Paramètres
    hookOtherModules() {
        if (typeof StatusesPageModule === 'undefined') return;
        if (this._hooked) return;
        this._hooked = true;

        this._origStatusesClose = StatusesPageModule.closePage?.bind(StatusesPageModule);
        const origOpen = StatusesPageModule.openPage?.bind(StatusesPageModule);

        if (this._origStatusesClose) {
            StatusesPageModule.closePage = () => {
                this._origStatusesClose();
                this.close();
            };
        }
        if (origOpen) {
            StatusesPageModule.openPage = () => {
                this.close();
                origOpen();
            };
        }
    },

    handleClick(e) {
        const sectionButton = e.target.closest('[data-settings-section]');
        if (sectionButton) {
            this.setActiveSection(sectionButton.dataset.settingsSection);
            return;
        }
        const el = e.target.closest('[data-act]');
        if (!el) return;
        const act = el.dataset.act;

        switch (act) {
            case 'edit-profile':
                ProfileModule?.openEditModal?.();
                break;
            case 'edit-phone':
                WhatsAppPro?.openPhoneOnboardingModal?.();
                break;
            case 'import-contacts':
                this.importFromPhone();
                break;
            case 'toggle-add-number':
                document.getElementById('add-number-form')?.classList.toggle('hidden');
                document.getElementById('add-number-phone')?.focus();
                break;
            case 'refresh-contacts':
                this.detectContacts(true);
                break;
            case 'remove-contact':
                this.removeContact(el.dataset.digits);
                break;
            case 'write-to':
                this.startChat(el.dataset.userId);
                break;
            case 'invite':
                this.invite(el.dataset.digits);
                break;
            case 'theme':
                this.setTheme(el.dataset.value);
                break;
            case 'pulse-theme': {
                const selected = el.dataset.value;
                if (window.PulseThemes?.apply) window.PulseThemes.apply(selected);
                else {
                    document.documentElement.setAttribute('data-theme', selected);
                    try { localStorage.setItem('pulsechat_theme', selected); } catch (_) {}
                    document.querySelectorAll('[data-pulse-theme]').forEach(button => {
                        const active = button.dataset.pulseTheme === selected;
                        button.classList.toggle('active', active);
                        button.setAttribute('aria-pressed', String(active));
                    });
                }
                this.rerenderSection('appearance');
                break;
            }
            case 'accent':
                this.setAccent(el.dataset.value);
                break;
            case 'wallpaper':
                this.setWallpaper(el.dataset.value);
                break;
            case 'chat-wallpaper-style':
                this.setChatWallpaperStyle(el.dataset.value);
                break;
            case 'conversation-theme':
                this.setConversationTheme(el.dataset.value);
                break;
            case 'chat-bubble-style':
                this.setChatBubbleStyle(el.dataset.value);
                break;
            case 'lock-now':
                AppController?.lockApp?.();
                break;
            case 'notification-toggle':
                this.toggleNotificationPref(el.dataset.key);
                break;
            case 'notification-permission':
                this.requestNotificationPermission();
                break;
            case 'notification-test-sound':
                MessagesModule?.playNotificationSound?.(this.pendingNotificationSound || this.notificationPrefs.soundId || 'classic');
                break;
            case 'notification-apply-sound':
                this.notificationPrefs.soundId = this.pendingNotificationSound || this.notificationPrefs.soundId || 'classic';
                this.notificationPrefs.sound = true;
                this.saveNotificationPrefs(true);
                this.rerenderSection('notifications');
                break;
            case 'push-enable':
                this.enablePushNotifications();
                break;
            case 'push-disable':
                this.disablePushNotifications();
                break;
            case 'unblock':
                this.unblock(el.dataset.userId);
                break;
            case 'logout':
                document.getElementById('btn-logout')?.click();
                break;
            case 'delete-account':
                document.getElementById('btn-open-delete-account')?.click();
                break;
            default:
                break;
        }
    },

    handleSubmit(e) {
        if (e.target && e.target.id === 'add-number-form') {
            e.preventDefault();
            this.addManualNumber();
            return;
        }
        if (e.target && e.target.id === 'app-lock-form') {
            e.preventDefault();
            this.saveAppLock();
            return;
        }
        if (e.target && e.target.id === 'app-unlock-disable-form') {
            e.preventDefault();
            this.disableAppLock();
        }
    },

    // ------------------------------------------------------------------
    // SECTION : MON COMPTE
    // ------------------------------------------------------------------
    renderAccount(body) {
        const profile = (typeof ProfileModule !== 'undefined' && ProfileModule.currentProfile) || {};
        const name = profile.full_name || 'Mon profil';
        const username = profile.username ? `@${profile.username}` : '';
        const initials = typeof AppUtils?.getInitials === 'function' ? AppUtils.getInitials(name) : (name[0] || '?').toUpperCase();
        const avatar = profile.avatar_url
            ? `<img src="${this.esc(profile.avatar_url)}" alt="" class="avatar-img">`
            : `<div class="avatar-initials">${this.esc(initials)}</div>`;

        const phone = (typeof WhatsAppPro !== 'undefined' && WhatsAppPro.myPhone && WhatsAppPro.myPhone.phone_e164) || '';

        body.innerHTML = `
            <div class="settings-profile">
                <div class="settings-avatar settings-avatar-lg">${avatar}</div>
                <div class="settings-profile-meta">
                    <strong>${this.esc(name)}</strong>
                    <span class="settings-sub">${this.esc(username)}</span>
                </div>
                <button type="button" class="btn-secondary-sm" data-act="edit-profile">Modifier</button>
            </div>
            <div class="settings-row">
                <div class="settings-row-text">
                    <strong>Mon numéro de téléphone</strong>
                    <span class="settings-sub">${phone ? this.esc(phone) : 'Non renseigné'}</span>
                </div>
                <button type="button" class="btn-secondary-sm" data-act="edit-phone">${phone ? 'Modifier' : 'Ajouter'}</button>
            </div>
        `;
    },

    // ------------------------------------------------------------------
    // SECTION : CONTACTS (détection automatique)
    // ------------------------------------------------------------------
    renderContactsSection(body) {
        const options = this.COUNTRIES
            .map(([value, label]) => `<option value="${this.esc(value)}">${this.esc(label)}</option>`)
            .join('');

        body.innerHTML = `
            <p class="settings-help">PulseChat détecte automatiquement lesquels de vos contacts utilisent déjà l’application. Vos numéros restent sur votre appareil.</p>

            <div class="settings-actions">
                <button type="button" class="btn-primary-sm" data-act="import-contacts">Importer mes contacts</button>
                <button type="button" class="btn-secondary-sm" data-act="toggle-add-number">Ajouter un numéro</button>
            </div>

            <form id="add-number-form" class="settings-add-form hidden" novalidate>
                <select id="add-number-country">${options}</select>
                <input type="tel" id="add-number-phone" placeholder="Numéro, ex : 812345678" autocomplete="off" inputmode="tel">
                <input type="text" id="add-number-name" placeholder="Nom (facultatif)" maxlength="40" autocomplete="off">
                <button type="submit" class="btn-primary-sm">Ajouter et détecter</button>
            </form>

            <p id="contacts-feedback" class="settings-feedback hidden"></p>
            <p id="contacts-status-line" class="settings-sub"></p>

            <h4 class="settings-subtitle">Sur PulseChat <span class="settings-count" id="count-on">0</span></h4>
            <ul id="contacts-on-list" class="settings-list"></ul>

            <h4 class="settings-subtitle">Pas encore sur PulseChat <span class="settings-count" id="count-off">0</span></h4>
            <ul id="contacts-off-list" class="settings-list"></ul>

            <button type="button" class="btn-secondary-sm settings-refresh" data-act="refresh-contacts">Actualiser la détection</button>
        `;

        // Pays par défaut = pays du numéro de l'utilisateur
        const myCountry = typeof WhatsAppPro !== 'undefined' ? WhatsAppPro.myPhone?.country_code : null;
        const select = body.querySelector('#add-number-country');
        if (select && myCountry) {
            for (const opt of select.options) {
                if (opt.value.endsWith(`|${myCountry}`)) {
                    select.value = opt.value;
                    break;
                }
            }
        }

        this.renderContacts();
    },

    normalizeDigits(raw) {
        // chiffres seulement, sans zéros initiaux (même règle que le serveur)
        return String(raw || '').replace(/\D/g, '').replace(/^0+/, '');
    },

    loadContacts() {
        let list = [];
        try {
            const parsed = JSON.parse(localStorage.getItem(this.CONTACTS_KEY) || '[]');
            if (Array.isArray(parsed)) {
                list = parsed.filter((c) => c && c.digits).map((c) => ({
                    digits: String(c.digits),
                    name: String(c.name || ''),
                    raw: String(c.raw || '')
                }));
            }
        } catch {
            list = [];
        }

        // Reprise des numéros enregistrés par l'ancienne version (page Statuts)
        try {
            const legacy = JSON.parse(localStorage.getItem(this.LEGACY_DIGITS_KEY) || '[]');
            if (Array.isArray(legacy)) {
                legacy.forEach((d) => {
                    const digits = this.normalizeDigits(d);
                    if (digits.length >= 8 && !list.some((c) => c.digits === digits)) {
                        list.push({ digits, name: '', raw: '' });
                    }
                });
            }
        } catch { /* ignoré */ }

        this.contacts = list.slice(0, this.MAX_CONTACTS);
        this.saveContacts();
    },

    saveContacts() {
        try {
            localStorage.setItem(this.CONTACTS_KEY, JSON.stringify(this.contacts));
            // Liste simple des numéros, relue par la page Statuts
            localStorage.setItem(this.LEGACY_DIGITS_KEY, JSON.stringify(this.contacts.map((c) => c.digits)));
            return true;
        } catch (error) {
            console.warn('Enregistrement des contacts impossible :', error);
            return false;
        }
    },

    showContactsFeedback(message, type = 'info') {
        const el = document.getElementById('contacts-feedback');
        if (!el) return;
        if (!message) {
            el.classList.add('hidden');
            return;
        }
        el.textContent = message;
        el.className = `settings-feedback ${type}`;
    },

    async importFromPhone() {
        if (this.contactsImporting) return;
        if (!(navigator.contacts && typeof navigator.contacts.select === 'function')) {
            this.showContactsFeedback(
                "L'import depuis votre répertoire n'est pas disponible sur cet appareil. Utilisez « Ajouter un numéro ».",
                'warn'
            );
            return;
        }

        const button = document.querySelector('#settings-body [data-act="import-contacts"]');
        const originalLabel = button?.textContent || 'Importer mes contacts';
        this.contactsImporting = true;
        if (button) {
            button.disabled = true;
            button.textContent = 'Importation…';
            button.setAttribute('aria-busy', 'true');
        }

        try {
            const picked = await navigator.contacts.select(['name', 'tel'], { multiple: true });
            if (!Array.isArray(picked) || picked.length === 0) return;

            let added = 0;
            let updatedNames = 0;
            picked.forEach((contact) => {
                const name = (contact.name && contact.name[0]) ? String(contact.name[0]).slice(0, 40) : '';
                (contact.tel || []).forEach((tel) => {
                    const digits = this.normalizeDigits(tel);
                    if (digits.length < 8) return;
                    const existing = this.contacts.find((c) => c.digits === digits);
                    if (existing) {
                        if (!existing.name && name) {
                            existing.name = name;
                            updatedNames += 1;
                        }
                        return;
                    }
                    if (this.contacts.length >= this.MAX_CONTACTS) return;
                    this.contacts.push({ digits, name, raw: String(tel) });
                    added += 1;
                });
            });

            if (!this.saveContacts()) {
                this.showContactsFeedback("L'importation n'a pas pu être enregistrée sur cet appareil.", 'warn');
                return;
            }
            const message = added > 0
                ? `${added} numéro(s) importé(s).${updatedNames ? ` ${updatedNames} contact(s) mis à jour.` : ''}`
                : updatedNames > 0
                    ? `${updatedNames} contact(s) mis à jour. Aucun nouveau numéro.`
                    : 'Aucun nouveau numéro à importer.';
            this.showContactsFeedback(message, added > 0 || updatedNames > 0 ? 'ok' : 'info');
            await this.detectContacts(true);
        } catch (err) {
            if (err && err.name !== 'AbortError') {
                console.error('Importation des contacts impossible :', err);
                this.showContactsFeedback("Impossible d'accéder à vos contacts. Vérifiez l'autorisation de l'application.", 'warn');
            }
        } finally {
            this.contactsImporting = false;
            if (button) {
                button.disabled = false;
                button.textContent = originalLabel;
                button.removeAttribute('aria-busy');
            }
        }
    },

    async addManualNumber() {
        const countryValue = document.getElementById('add-number-country')?.value || '+243|CD';
        const dialDigits = countryValue.split('|')[0].replace(/\D/g, '');
        const rawInput = (document.getElementById('add-number-phone')?.value || '').trim();
        const name = (document.getElementById('add-number-name')?.value || '').trim().slice(0, 40);

        let digits = this.normalizeDigits(rawInput);
        if (!digits) {
            this.showContactsFeedback('Saisissez un numéro de téléphone.', 'warn');
            return;
        }
        if (dialDigits && !digits.startsWith(dialDigits)) {
            digits = dialDigits + digits;
        }
        if (digits.length < 8 || digits.length > 15) {
            this.showContactsFeedback('Numéro invalide : il doit contenir entre 8 et 15 chiffres avec le code du pays.', 'warn');
            return;
        }

        const existing = this.contacts.find((c) => c.digits === digits);
        if (existing) {
            if (!existing.name && name) existing.name = name;
        } else {
            if (this.contacts.length >= this.MAX_CONTACTS) {
                this.showContactsFeedback(`Limite de ${this.MAX_CONTACTS} contacts atteinte.`, 'warn');
                return;
            }
            this.contacts.push({ digits, name, raw: `+${digits}` });
        }

        this.saveContacts();
        document.getElementById('add-number-phone').value = '';
        document.getElementById('add-number-name').value = '';
        this.showContactsFeedback(existing ? 'Ce numéro est déjà dans votre liste.' : 'Numéro ajouté.', existing ? 'info' : 'ok');
        await this.detectContacts(true);
    },

    async removeContact(digits) {
        this.contacts = this.contacts.filter((c) => c.digits !== digits);
        this.saveContacts();
        await this.detectContacts(true);
    },

    // Envoie les numéros au serveur pour retrouver ceux qui utilisent PulseChat
    async detectContacts(force = false) {
        if (this.detecting) return;

        // Rien à détecter : on met simplement l'affichage à jour (et on vide les contacts mutuels côté serveur)
        this.detecting = true;
        this.detectError = null;
        this.renderContacts();

        try {
            const digits = this.contacts.map((c) => c.digits).slice(0, this.MAX_CONTACTS);
            const { data, error } = await supabaseClient.rpc('find_contacts_on_pulsechat', { phone_digits: digits });
            if (error) throw error;

            this.matches = new Map();
            (data || []).forEach((row) => {
                if (!this.matches.has(row.matched_digits)) this.matches.set(row.matched_digits, row);
            });
            this.lastDetectAt = new Date();

            // La page Statuts relira ces numéros à sa prochaine ouverture
            if (typeof StatusesPageModule !== 'undefined') StatusesPageModule._contactsSyncKey = null;
        } catch (err) {
            console.error('Erreur détection des contacts :', err);
            this.detectError = "Détection impossible pour le moment. Vérifiez votre connexion et réessayez.";
        } finally {
            this.detecting = false;
            this.renderContacts();
        }
    },

    renderContacts() {
        const onList = document.getElementById('contacts-on-list');
        const offList = document.getElementById('contacts-off-list');
        const statusLine = document.getElementById('contacts-status-line');
        if (!onList || !offList) return;

        // Utilisateurs PulseChat trouvés (un seul par personne)
        const onUsers = new Map();
        const offContacts = [];
        this.contacts.forEach((c) => {
            const match = this.matches.get(c.digits);
            if (match) {
                const entry = onUsers.get(match.user_id) || { profile: match, names: [] };
                if (c.name && !entry.names.includes(c.name)) entry.names.push(c.name);
                onUsers.set(match.user_id, entry);
            } else {
                offContacts.push(c);
            }
        });

        document.getElementById('count-on').textContent = String(onUsers.size);
        document.getElementById('count-off').textContent = String(offContacts.length);

        if (statusLine) {
            if (this.detecting) {
                statusLine.textContent = 'Recherche de vos contacts sur PulseChat…';
            } else if (this.detectError) {
                statusLine.textContent = this.detectError;
            } else if (this.contacts.length === 0) {
                statusLine.textContent = 'Aucun contact pour le moment. Importez vos contacts ou ajoutez un numéro.';
            } else {
                statusLine.textContent = `${this.contacts.length} contact(s) analysé(s) · ${onUsers.size} utilise(nt) PulseChat`;
            }
        }

        // --- Sur PulseChat ---
        onList.innerHTML = '';
        if (onUsers.size === 0) {
            onList.innerHTML = `<li class="settings-empty">${this.contacts.length ? 'Aucun de vos contacts n’est encore sur PulseChat.' : 'Aucun contact détecté.'}</li>`;
        }
        onUsers.forEach((entry) => {
            const p = entry.profile;
            const initials = typeof AppUtils?.getInitials === 'function' ? AppUtils.getInitials(p.full_name || '?') : '?';
            const avatar = p.avatar_url
                ? `<img src="${this.esc(p.avatar_url)}" alt="" class="avatar-img">`
                : `<div class="avatar-initials">${this.esc(initials)}</div>`;
            const localName = entry.names[0] && entry.names[0] !== p.full_name
                ? `Dans vos contacts : ${entry.names[0]}`
                : (p.username ? `@${p.username}` : '');

            const li = document.createElement('li');
            li.className = 'settings-contact';
            li.innerHTML = `
                <div class="settings-avatar">${avatar}</div>
                <div class="settings-contact-meta">
                    <strong>${this.esc(p.full_name || 'Utilisateur')}</strong>
                    <span class="settings-sub">${this.esc(localName)}</span>
                </div>
                <button type="button" class="btn-primary-sm" data-act="write-to" data-user-id="${this.esc(p.user_id)}">Écrire</button>
            `;
            onList.appendChild(li);
        });

        // --- Pas encore sur PulseChat ---
        offList.innerHTML = '';
        if (offContacts.length === 0) {
            offList.innerHTML = '<li class="settings-empty">Tous vos contacts sont sur PulseChat, ou la liste est vide.</li>';
        }
        offContacts.forEach((c) => {
            const shownNumber = c.raw ? String(c.raw).trim() : `+${c.digits}`;
            const label = c.name || shownNumber;
            const initials = c.name && typeof AppUtils?.getInitials === 'function' ? AppUtils.getInitials(c.name) : '#';
            const li = document.createElement('li');
            li.className = 'settings-contact';
            li.innerHTML = `
                <div class="settings-avatar"><div class="avatar-initials">${this.esc(initials)}</div></div>
                <div class="settings-contact-meta">
                    <strong>${this.esc(label)}</strong>
                    <span class="settings-sub">${c.name ? this.esc(shownNumber) : 'Numéro enregistré'}</span>
                </div>
                <button type="button" class="btn-secondary-sm" data-act="invite" data-digits="${this.esc(c.digits)}">Inviter</button>
                <button type="button" class="settings-icon-btn" data-act="remove-contact" data-digits="${this.esc(c.digits)}" title="Retirer de la liste" aria-label="Retirer">&times;</button>
            `;
            offList.appendChild(li);
        });
    },

    async startChat(userId) {
        const entry = [...this.matches.values()].find((m) => m.user_id === userId);
        if (!entry) return;

        let peer = { id: entry.user_id, full_name: entry.full_name, username: entry.username, avatar_url: entry.avatar_url };
        try {
            const { data } = await supabaseClient
                .from('profiles')
                .select('id, full_name, username, avatar_url, bio, last_seen, created_at')
                .eq('id', userId)
                .maybeSingle();
            if (data) peer = data;
        } catch { /* on garde les informations de base */ }

        this.close();
        if (typeof AppController !== 'undefined' && AppController.startConversationWithUser) {
            await AppController.startConversationWithUser(peer);
        }
    },

    async invite(digits) {
        const contact = this.contacts.find((c) => c.digits === digits);
        const text = `Rejoins-moi sur PulseChat, la messagerie instantanée : ${window.location.origin}`;

        if (navigator.share) {
            try {
                await navigator.share({ title: 'PulseChat', text });
                return;
            } catch (err) {
                if (err && err.name === 'AbortError') return;
            }
        }
        const number = (contact && contact.raw ? contact.raw.replace(/[^\d+]/g, '') : `+${digits}`);
        window.location.href = `sms:${number}?body=${encodeURIComponent(text)}`;
    },

    // ------------------------------------------------------------------
    // PRÉFÉRENCES GÉNÉRALES (apparence et confort)
    // ------------------------------------------------------------------
    loadGeneralPrefs() {
        try {
            const saved = JSON.parse(localStorage.getItem(`${this.GENERAL_PREFS_KEY}_${this.currentUserId}`) || '{}');
            this.generalPrefs = {
                fontSize: ['90','100','110','120'].includes(String(saved.fontSize)) ? String(saved.fontSize) : '100',
                wallpaper: ['plain','sand','mint','night'].includes(saved.wallpaper) ? saved.wallpaper : 'plain',
                wallpaperStyle: /^wallpaper-\d{2}$/.test(saved.wallpaperStyle || '') ? saved.wallpaperStyle : 'wallpaper-01',
                conversationTheme: ['none','moonlight','digital-studio','rainy-night'].includes(saved.conversationTheme) ? saved.conversationTheme : 'none',
                bubbleStyle: /^bubble-\d{2}$/.test(saved.bubbleStyle || '') ? saved.bubbleStyle : 'bubble-01'
            };
        } catch (_) {
            this.generalPrefs = { fontSize: '100', wallpaper: 'plain', wallpaperStyle: 'wallpaper-01', conversationTheme: 'none', bubbleStyle: 'bubble-01' };
        }
        this.applyComfortPrefs();
    },

    saveGeneralPrefs() {
        try {
            localStorage.setItem(`${this.GENERAL_PREFS_KEY}_${this.currentUserId}`, JSON.stringify(this.generalPrefs));
            return true;
        } catch (error) {
            console.warn('Enregistrement des préférences générales impossible :', error);
            return false;
        }
    },

    applyComfortPrefs() {
        document.documentElement.style.setProperty('--pulsechat-message-scale', String(Number(this.generalPrefs.fontSize || '100') / 100));
        const root = document.documentElement;
        root.setAttribute('data-chat-wallpaper', this.generalPrefs.wallpaper || 'plain');
        root.setAttribute('data-chat-wallpaper-style', /^wallpaper-\d{2}$/.test(this.generalPrefs.wallpaperStyle || '') ? this.generalPrefs.wallpaperStyle : 'wallpaper-01');
        root.setAttribute('data-chat-image-theme', ['none','moonlight','digital-studio','rainy-night'].includes(this.generalPrefs.conversationTheme) ? this.generalPrefs.conversationTheme : 'none');
        root.setAttribute('data-chat-bubble-style', /^bubble-\d{2}$/.test(this.generalPrefs.bubbleStyle || '') ? this.generalPrefs.bubbleStyle : 'bubble-01');
    },

    // ------------------------------------------------------------------
    // SECTION : APPARENCE
    // ------------------------------------------------------------------
    loadNotificationPrefs() {
        try {
            const saved = JSON.parse(localStorage.getItem(`${this.NOTIFICATIONS_KEY}_${this.currentUserId}`) || '{}');
            this.notificationPrefs = {
                enabled: saved.enabled !== false,
                sound: saved.sound !== false,
                browser: saved.browser !== false,
                soundId: saved.soundId || 'classic'
            };
            this.pendingNotificationSound = this.notificationPrefs.soundId;
        } catch (_) {
            this.notificationPrefs = { enabled: true, sound: true, browser: true, soundId: 'classic' };
            this.pendingNotificationSound = 'classic';
        }
    },

    saveNotificationPrefs(showFeedback = false) {
        try {
            localStorage.setItem(`${this.NOTIFICATIONS_KEY}_${this.currentUserId}`, JSON.stringify(this.notificationPrefs));
            if (showFeedback) this.showNotificationSaveFeedback(true);
            return true;
        } catch (error) {
            console.error('Enregistrement des préférences impossible :', error);
            if (showFeedback) this.showNotificationSaveFeedback(false);
            return false;
        }
    },

    showNotificationSaveFeedback(success) {
        const feedback = document.getElementById('notification-save-feedback');
        if (!feedback) return;
        feedback.textContent = success
            ? 'Préférences enregistrées sur cet appareil.'
            : 'Impossible d’enregistrer les préférences sur cet appareil.';
        feedback.className = `settings-feedback ${success ? 'success' : 'error'}`;
        feedback.hidden = false;
    },

    async toggleNotificationPref(key) {
        if (!['enabled', 'sound', 'browser'].includes(key)) return;
        const previous = { ...this.notificationPrefs };

        if (key === 'browser' && !this.notificationPrefs.browser) {
            const granted = await this.requestNotificationPermission();
            if (!granted) {
                this.rerenderSection('notifications');
                return;
            }
        }

        this.notificationPrefs[key] = !this.notificationPrefs[key];
        if (!this.saveNotificationPrefs(true)) {
            this.notificationPrefs = previous;
            this.rerenderSection('notifications');
            return;
        }

        if (key === 'enabled' || key === 'browser') {
            await this.syncPushPreference();
        }
        this.rerenderSection('notifications');
    },

    async requestNotificationPermission() {
        if (!('Notification' in window)) {
            alert('Les notifications du navigateur ne sont pas prises en charge sur cet appareil.');
            return false;
        }
        if (Notification.permission === 'granted') return true;
        if (Notification.permission === 'denied') {
            alert('Les notifications sont bloquées dans les réglages du navigateur. Autorisez PulseChat depuis les paramètres du site.');
            return false;
        }
        const permission = await Notification.requestPermission();
        const granted = permission === 'granted';
        if (granted) {
            this.notificationPrefs.browser = true;
            this.saveNotificationPrefs();
        }
        this.rerenderSection('notifications');
        return granted;
    },

    async getPushRegistration() {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
        return await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.register('./sw.js');
    },

    async refreshPushStatus() {
        try {
            if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
                this.pushStatus = 'unsupported';
            } else if (Notification.permission === 'denied') {
                this.pushStatus = 'blocked';
            } else {
                const registration = await navigator.serviceWorker.getRegistration('./');
                const subscription = await registration?.pushManager.getSubscription();
                this.pushStatus = subscription ? 'active' : (Notification.permission === 'granted' ? 'permitted' : 'inactive');
            }
        } catch (error) {
            console.warn('Vérification du Push impossible :', error);
            this.pushStatus = 'unknown';
        }
        this.rerenderSection('notifications');
        return this.pushStatus;
    },

    urlBase64ToUint8Array(value) {
        const padding = '='.repeat((4 - value.length % 4) % 4);
        const raw = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
        return Uint8Array.from(raw, (char) => char.charCodeAt(0));
    },

    async enablePushNotifications() {
        try {
            if (!this.PUSH_VAPID_PUBLIC_KEY || this.PUSH_VAPID_PUBLIC_KEY.includes('VOTRE_CLE')) {
                alert('La clé publique VAPID doit être configurée dans js/settings.js après sa génération. La clé privée reste uniquement dans Supabase Secrets.');
                return;
            }
            if (!('Notification' in window) || await Notification.requestPermission() !== 'granted') {
                alert('Autorisez les notifications dans votre navigateur pour continuer.');
                return;
            }
            const registration = await this.getPushRegistration();
            if (!registration) throw new Error('Les notifications Push ne sont pas prises en charge par ce navigateur.');
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: this.urlBase64ToUint8Array(this.PUSH_VAPID_PUBLIC_KEY)
            });
            const { error } = await supabaseClient.from('push_subscriptions').upsert({
                user_id: this.currentUserId,
                endpoint: subscription.endpoint,
                subscription: subscription.toJSON(),
                enabled: this.notificationPrefs.enabled && this.notificationPrefs.browser,
                updated_at: new Date().toISOString()
            }, { onConflict: 'endpoint' });
            if (error) throw error;
            this.pushStatus = 'active';
            alert('Notifications en arrière-plan enregistrées pour cet appareil.');
        } catch (error) {
            console.error('Activation Web Push impossible :', error);
            alert('Activation impossible : ' + (error.message || 'erreur inconnue'));
        }
        this.rerenderSection('notifications');
    },

    async disablePushNotifications() {
        try {
            const registration = await this.getPushRegistration();
            const subscription = await registration?.pushManager.getSubscription();
            if (subscription) {
                const { error } = await supabaseClient.from('push_subscriptions')
                    .delete().eq('endpoint', subscription.endpoint).eq('user_id', this.currentUserId);
                if (error) throw error;
                await subscription.unsubscribe();
            }
            this.pushStatus = 'inactive';
        } catch (error) {
            console.error('Désactivation Web Push impossible :', error);
            alert('Impossible de désactiver le Push sur cet appareil.');
        }
        this.rerenderSection('notifications');
    },

    async syncPushPreference() {
        try {
            const enabled = this.notificationPrefs.enabled && this.notificationPrefs.browser;
            const { error } = await supabaseClient.from('push_subscriptions')
                .update({ enabled, updated_at: new Date().toISOString() })
                .eq('user_id', this.currentUserId);
            if (error) throw error;
            return true;
        } catch (error) {
            console.warn('Synchronisation des préférences Push impossible :', error);
            const feedback = document.getElementById('notification-save-feedback');
            if (feedback) {
                feedback.textContent = 'Préférence enregistrée sur cet appareil, mais la synchronisation Push a échoué.';
                feedback.className = 'settings-feedback error';
                feedback.hidden = false;
            }
            return false;
        }
    },

    renderNotifications(body) {
        const rows = [
            ['enabled', 'Notifications de messages', 'Recevoir les alertes lors des nouveaux messages.'],
            ['sound', 'Son des messages', 'Activer le son choisi lors de la réception.'],
            ['browser', 'Notifications du navigateur', 'Afficher une alerte même lorsque PulseChat est dans un autre onglet.']
        ];
        const presets = MessagesModule?.notificationSoundPresets || [{ id: 'classic', name: '1. Classique' }];
        const selectedSound = this.pendingNotificationSound || this.notificationPrefs.soundId || 'classic';
        body.innerHTML = rows.map(([key, title, description]) => {
            const checked = this.notificationPrefs[key] ? 'checked' : '';
            const disabled = key !== 'enabled' && !this.notificationPrefs.enabled ? 'disabled' : '';
            return `<div class="settings-row settings-notification-row">
                <div class="settings-row-text"><strong>${title}</strong><span class="settings-sub">${description}</span></div>
                <button type="button" class="settings-switch ${checked ? 'active' : ''}" role="switch" aria-checked="${!!this.notificationPrefs[key]}" aria-label="${title}" data-act="notification-toggle" data-key="${key}" ${disabled}><span></span></button>
            </div>`;
        }).join('') + `
            <div class="settings-sound-picker">
                <label for="pulsechat-notification-sound"><strong>Choisir une sonnerie</strong></label>
                <select id="pulsechat-notification-sound" data-sound-select>
                    ${presets.map((preset) => `<option value="${this.esc(preset.id)}" ${preset.id === selectedSound ? 'selected' : ''}>${this.esc(preset.name)}</option>`).join('')}
                </select>
                <p class="settings-sub">Écoutez la sonnerie avant de l'appliquer. La sonnerie appliquée sera utilisée pour les prochains messages.</p>
                <div class="settings-actions">
                    <button type="button" class="btn-secondary-sm" data-act="notification-test-sound">Écouter le son</button>
                    <button type="button" class="btn-primary-sm" data-act="notification-apply-sound">Appliquer</button>
                </div>
            </div>
            <p id="notification-save-feedback" class="settings-feedback hidden" role="status" aria-live="polite" hidden></p>
            <p class="settings-sub">${'Notification' in window ? (Notification.permission === 'granted' ? 'Autorisation du navigateur accordée.' : Notification.permission === 'denied' ? 'Notifications bloquées par le navigateur.' : 'Le navigateur demandera votre autorisation.') : 'Notifications du navigateur non prises en charge.'}</p>
            <p class="settings-help">Push en arrière-plan : recevez une alerte même lorsque PulseChat est fermé.</p>
            <p id="push-status-line" class="settings-feedback" role="status" aria-live="polite">
                ${this.pushStatus === 'active' ? 'Push actif sur cet appareil.' : this.pushStatus === 'permitted' ? 'Autorisation accordée : activez le Push pour terminer.' : this.pushStatus === 'blocked' ? 'Notifications bloquées dans les paramètres du navigateur.' : this.pushStatus === 'unsupported' ? 'Ce navigateur ne prend pas en charge les notifications Push.' : this.pushStatus === 'inactive' ? 'Push désactivé sur cet appareil.' : 'État du Push non vérifié.'}
            </p>
            <div class="settings-actions">
                <button type="button" class="btn-primary-sm" data-act="push-enable">Activer sur cet appareil</button>
                <button type="button" class="btn-secondary-sm" data-act="push-disable">Désactiver sur cet appareil</button>
            </div>
            <div class="settings-actions">
                <button type="button" class="btn-secondary-sm" data-act="notification-permission">Autoriser les notifications</button>
            </div>
        `;
    },

    renderAppearance(body) {
        const accent = localStorage.getItem('pulsechat_accent') || 'blue';
        const reducedMotion = localStorage.getItem('pulsechat_reduce_motion') === 'true';
        const accents = [['blue','Bleu'],['violet','Violet'],['green','Vert'],['rose','Rose']];
        const themes = window.PulseThemes?.themes || [];
        const savedTheme = (() => { try { return localStorage.getItem('pulsechat_theme'); } catch (_) { return null; } })();
        const activeTheme = themes.some(theme => theme.id === savedTheme) ? savedTheme : 'pulse-bleu';
        const wallpapers = [
            ['wallpaper-01','Pulse classique','#F8FAFC'],['wallpaper-02','Cyber nuit','#0B1220'],
            ['wallpaper-03','Noir Matrix','#000000'],['wallpaper-04','Brume géométrique','#F1F5F9'],
            ['wallpaper-05','Océan & bulles','#ECFEFF'],['wallpaper-06','Crépuscule gradient','#1E1B4B'],
            ['wallpaper-07','Forêt éco-tech','#064E3B'],['wallpaper-08','Sable chaud','#FAF7F2'],
            ['wallpaper-09','Bordeaux royal','#311010'],['wallpaper-10','Charbon minimal','#18181B'],
            ['wallpaper-11','Signature PulseChat','#081426'],['wallpaper-12','Studio bleu','#102B50'],
            ['wallpaper-13','Ciel au coucher','#293A5B'],['wallpaper-14','Éléments mystiques','#111426'],
            ['wallpaper-15','Aurore polaire','#102C3A'],['wallpaper-16','Graphite profond','#20242C'],
            ['wallpaper-17','Lavande douce','#F1EEFF'],['wallpaper-18','Grille numérique','#0D1B2A'],
            ['wallpaper-19','Rose poudré','#FFF1F4'],['wallpaper-20','Émeraude nocturne','#062B27']
        ];
        const bubbles = [
            ['bubble-01','Pulse arrondie'],['bubble-02','WhatsApp classique'],
            ['bubble-03','Carré moderne'],['bubble-04','Contour fin'],
            ['bubble-05','Verre dépoli'],['bubble-06','Relief doux'],
            ['bubble-07','Minimaliste'],['bubble-08','Capsule'],
            ['bubble-09','Dégradé dynamique'],['bubble-10','Double contour']
        ];
        const activeWallpaper = this.generalPrefs.wallpaperStyle || 'wallpaper-01';
        const activeBubble = this.generalPrefs.bubbleStyle || 'bubble-01';
        body.innerHTML = `
            <p class="settings-help">Personnalisez l’apparence de vos discussions. Les changements sont immédiats et enregistrés sur cet appareil.</p>
            <section class="chat-customization-section">
                <div class="chat-customization-heading"><strong>Thèmes généraux PulseChat</strong><span>Couleurs de l’application</span></div>
                <div class="settings-theme-grid" role="group" aria-label="Thèmes généraux PulseChat">
                    ${themes.map(theme => `<button type="button" class="settings-theme-option ${activeTheme===theme.id?'active':''}" data-act="pulse-theme" data-value="${theme.id}" data-pulse-theme="${theme.id}" aria-pressed="${activeTheme===theme.id}">
                        <span class="settings-theme-swatches" aria-hidden="true">${theme.colors.map(color=>`<i style="background:${color}"></i>`).join('')}</span>
                        <span><strong>${theme.name}</strong><small>${theme.tag}</small></span>
                        <span class="theme-check" aria-hidden="true">${activeTheme===theme.id?'✓':''}</span>
                    </button>`).join('')}
                </div>
            </section>
            <section class="chat-customization-section">
                <div class="chat-customization-heading"><strong>20 arrière-plans de discussion</strong><span>Choisissez le fond de vos conversations</span></div>
                <div class="chat-wallpaper-grid" role="group" aria-label="Vingt arrière-plans de discussion">
                    ${wallpapers.map(([id,name,color]) => `<button type="button" class="chat-wallpaper-option ${activeWallpaper===id?'active':''}" data-act="chat-wallpaper-style" data-value="${id}" aria-label="${name}" aria-pressed="${activeWallpaper===id}">
                        <span class="chat-wallpaper-preview ${id}" style="--preview-color:${color}" aria-hidden="true"><span class="preview-date"></span><span class="preview-chat-line incoming"></span><span class="preview-chat-line outgoing"></span><span class="preview-chat-line incoming short"></span></span>
                        <span class="chat-wallpaper-name">${name}</span><span class="chat-option-check">${activeWallpaper===id?'✓':''}</span>
                    </button>`).join('')}
                </div>
            </section>

            <div class="settings-row settings-appearance-row" style="margin-top:18px">
                <div class="settings-row-text"><strong>Couleur d’accent secondaire</strong><span class="settings-sub">Personnalisez certains boutons et accents.</span></div>
                <div class="settings-accent-options" role="group" aria-label="Couleur principale">
                    ${accents.map(([value,label]) => `<button type="button" class="settings-accent ${accent===value?'active':''}" data-act="accent" data-value="${value}" aria-label="${label}" title="${label}"><span class="accent-dot accent-${value}"></span></button>`).join('')}
                </div>
            </div>
            <div class="settings-row settings-appearance-row">
                <label class="settings-row-text" for="settings-font-size"><strong>Taille du texte des messages</strong><span class="settings-sub">Ajustez le confort de lecture dans les discussions.</span></label>
                <select id="settings-font-size" class="settings-select">
                    <option value="90" ${this.generalPrefs.fontSize==='90'?'selected':''}>Petite</option><option value="100" ${this.generalPrefs.fontSize==='100'?'selected':''}>Normale</option><option value="110" ${this.generalPrefs.fontSize==='110'?'selected':''}>Grande</option><option value="120" ${this.generalPrefs.fontSize==='120'?'selected':''}>Très grande</option>
                </select>
            </div>
            <label class="settings-row settings-comfort-row"><span class="settings-row-text"><strong>Réduire les animations</strong><span class="settings-sub">Limiter les mouvements dans l’interface.</span></span><input type="checkbox" id="settings-reduce-motion" ${reducedMotion?'checked':''}></label>
        `;
        body.querySelector('#settings-reduce-motion')?.addEventListener('change', (e) => {
            localStorage.setItem('pulsechat_reduce_motion', String(e.target.checked));
            document.documentElement.classList.toggle('reduce-motion', e.target.checked);
        });
    },

    setTheme(value) {
        const theme = ['light','dark','system'].includes(value) ? value : 'light';
        if (typeof AppController !== 'undefined' && typeof AppController.applyTheme === 'function') AppController.applyTheme(theme);
        this.rerenderSection('appearance');
    },

    setWallpaper(value) {
        this.generalPrefs.wallpaper = ['plain','sand','mint','night'].includes(value) ? value : 'plain';
        this.applyComfortPrefs();
        this.saveGeneralPrefs();
        this.rerenderSection('appearance');
    },

    setChatWallpaperStyle(value) {
        this.generalPrefs.wallpaperStyle = /^wallpaper-(0[1-9]|1[0-9]|20)$/.test(value) ? value : 'wallpaper-01';
        this.applyComfortPrefs();
        this.saveGeneralPrefs();
        this.rerenderSection('appearance');
    },

    renderConversationThemes(body) {
        const themes = [
            { id: 'none', name: 'Classique', detail: 'Fond actuel de PulseChat', preview: 'classic' },
            { id: 'moonlight', name: 'Clair de lune', detail: 'Ambiance nocturne et poétique', preview: 'moon' },
            { id: 'digital-studio', name: 'Studio numérique', detail: 'Technologie et lumière bleue', preview: 'studio' },
            { id: 'rainy-night', name: 'Pluie nocturne', detail: 'Ville sous la pluie, ambiance cinéma', preview: 'rain' }
        ];
        const active = this.generalPrefs.conversationTheme || 'none';
        body.innerHTML = `
            <p class="settings-help">Ces thèmes changent uniquement le fond derrière les messages. Ils ne modifient pas les menus, les profils ou les couleurs générales de PulseChat.</p>
            <div class="conversation-theme-grid" role="group" aria-label="Thèmes d’arrière-plan des conversations">
                ${themes.map(theme => `
                    <button type="button" class="conversation-theme-option ${active === theme.id ? 'active' : ''}" data-act="conversation-theme" data-value="${theme.id}" aria-pressed="${active === theme.id}">
                        <span class="conversation-theme-preview theme-preview-${theme.preview}" aria-hidden="true">
                            <i class="theme-bubble theme-bubble-in"></i><i class="theme-bubble theme-bubble-out"></i><i class="theme-bubble theme-bubble-in short"></i>
                        </span>
                        <span class="conversation-theme-copy"><strong>${theme.name}</strong><small>${theme.detail}</small></span>
                        <span class="chat-option-check">${active === theme.id ? '✓' : ''}</span>
                    </button>
                `).join('')}
            </div>
        `;
    },

    renderBubbleStyles(body) {
        const bubbles = [
            ['bubble-01','Pulse arrondie'],['bubble-02','WhatsApp classique'],
            ['bubble-03','Carré moderne'],['bubble-04','Contour fin'],
            ['bubble-05','Verre dépoli'],['bubble-06','Relief doux'],
            ['bubble-07','Minimaliste'],['bubble-08','Capsule'],
            ['bubble-09','Dégradé dynamique'],['bubble-10','Double contour']
        ];
        const activeBubble = this.generalPrefs.bubbleStyle || 'bubble-01';
        body.innerHTML = `
            <p class="settings-help">Choisissez le style des bulles de messages envoyés et reçus. Le changement est immédiat et enregistré sur cet appareil.</p>
            <section class="chat-customization-section">
                <div class="chat-customization-heading"><strong>10 modèles de bulles</strong><span>Inspirés de ta référence visuelle</span></div>
                <div class="chat-bubble-grid" role="group" aria-label="Dix modèles de bulles de discussion">
                    ${bubbles.map(([id,name]) => `<button type="button" class="chat-bubble-option ${activeBubble===id?'active':''}" data-act="chat-bubble-style" data-value="${id}" aria-pressed="${activeBubble===id}">
                        <span class="chat-bubble-preview ${id}" aria-hidden="true"><span class="preview-bubble incoming"></span><span class="preview-bubble outgoing"></span></span><span class="chat-bubble-name">${name}</span><span class="chat-option-check">${activeBubble===id?'✓':''}</span>
                    </button>`).join('')}
                </div>
            </section>
        `;
    },

    setConversationTheme(value) {
        const allowed = ['none', 'moonlight', 'digital-studio', 'rainy-night'];
        this.generalPrefs.conversationTheme = allowed.includes(value) ? value : 'none';
        this.applyComfortPrefs();
        this.saveGeneralPrefs();
        this.rerenderSection('themes');
    },

    setChatBubbleStyle(value) {
        this.generalPrefs.bubbleStyle = /^bubble-(0[1-9]|10)$/.test(value) ? value : 'bubble-01';
        this.applyComfortPrefs();
        this.saveGeneralPrefs();
        this.rerenderSection('bubbles');
    },

    setAccent(value) {
        const allowed = ['blue','violet','green','rose'];
        const accent = allowed.includes(value) ? value : 'blue';
        localStorage.setItem('pulsechat_accent', accent);
        document.documentElement.setAttribute('data-accent', accent);
        this.rerenderSection('appearance');
    },

    renderAppLock(body) {
        const configured = Boolean(localStorage.getItem('pulsechat_lock_hash'));
        const timeout = ['1','5','10','30'].includes(localStorage.getItem('pulsechat_lock_timeout_minutes')) ? localStorage.getItem('pulsechat_lock_timeout_minutes') : '5';
        const onBackground = localStorage.getItem('pulsechat_lock_on_background') !== 'false';
        body.innerHTML = `
            <p class="settings-help">Protégez l’accès à PulseChat avec un code PIN à 6 chiffres. Le code est vérifié sur cet appareil avant de réafficher vos discussions.</p>
            ${configured ? `
                <div class="settings-row"><div class="settings-row-text"><strong>Verrouillage activé</strong><span class="settings-sub">Code PIN enregistré sur cet appareil.</span></div><button type="button" class="btn-secondary-sm" data-act="lock-now">Verrouiller maintenant</button></div>
                <div class="settings-row"><label class="settings-row-text" for="app-lock-timeout"><strong>Verrouiller après inactivité</strong><span class="settings-sub">Délai sans interaction avant le verrouillage automatique.</span></label><select id="app-lock-timeout" class="settings-select"><option value="1" ${timeout==='1'?'selected':''}>1 minute</option><option value="5" ${timeout==='5'?'selected':''}>5 minutes</option><option value="10" ${timeout==='10'?'selected':''}>10 minutes</option><option value="30" ${timeout==='30'?'selected':''}>30 minutes</option></select></div>
                <label class="settings-row settings-comfort-row"><span class="settings-row-text"><strong>Verrouiller en arrière-plan</strong><span class="settings-sub">Demander le PIN lorsque vous quittez PulseChat ou changez d’application.</span></span><input type="checkbox" id="app-lock-background" ${onBackground?'checked':''}></label>
                <form id="app-unlock-disable-form" class="settings-lock-form"><label>Code PIN actuel<input type="password" id="app-lock-current" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="current-password" required></label><button type="submit" class="settings-danger-btn">Désactiver le verrouillage</button></form>
            ` : `
                <form id="app-lock-form" class="settings-lock-form"><label>Nouveau code PIN<input type="password" id="app-lock-pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" placeholder="6 chiffres" required></label><label>Confirmer le code PIN<input type="password" id="app-lock-confirm" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" placeholder="Répétez le code" required></label><button type="submit" class="btn-primary-sm">Activer le verrouillage</button></form>
            `}
            <p id="app-lock-feedback" class="settings-feedback hidden" role="status"></p>
        `;
    },

    async saveAppLock() {
        const pin = document.getElementById('app-lock-pin')?.value || '';
        const confirm = document.getElementById('app-lock-confirm')?.value || '';
        const feedback = document.getElementById('app-lock-feedback');
        const show = (message, error=false) => { if(feedback){feedback.textContent=message;feedback.className='settings-feedback '+(error?'error':'success');} };
        if (!/^\\d{6}$/.test(pin)) return show('Le code doit contenir exactement 6 chiffres.', true);
        if (pin !== confirm) return show('Les deux codes ne correspondent pas.', true);
        if (!crypto?.subtle) return show('Ce navigateur ne prend pas en charge le chiffrement requis.', true);
        try {
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
            const bits = await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},key,256);
            const toHex = (bytes) => Array.from(bytes).map(b=>b.toString(16).padStart(2,'0')).join('');
            localStorage.setItem('pulsechat_lock_salt',toHex(salt));
            localStorage.setItem('pulsechat_lock_hash',toHex(new Uint8Array(bits)));
            this.appLockConfigured = true;
            AppController?.configureAppLock?.();
            this.rerenderSection('privacy');
        } catch (error) { console.error(error); show('Impossible d’activer le verrouillage sur cet appareil.', true); }
    },

    async disableAppLock() {
        const pin = document.getElementById('app-lock-current')?.value || '';
        const ok = await AppController?.verifyAppLockPin?.(pin);
        const feedback = document.getElementById('app-lock-feedback');
        if (!ok) { if(feedback){feedback.textContent='Code PIN incorrect.';feedback.className='settings-feedback error';} return; }
        localStorage.removeItem('pulsechat_lock_hash');
        localStorage.removeItem('pulsechat_lock_salt');
        this.appLockConfigured = false;
        AppController?.configureAppLock?.();
        this.rerenderSection('privacy');
    },

    // ------------------------------------------------------------------
    // SECTION : CONFIDENTIALITÉ ET SÉCURITÉ
    // ------------------------------------------------------------------
    async loadBlocked() {
        try {
            const { data, error } = await supabaseClient
                .from('blocked_users')
                .select('blocked_id')
                .eq('blocker_id', this.currentUserId);
            if (error) throw error;

            const ids = (data || []).map((r) => r.blocked_id);
            this.blockedProfiles = [];
            if (ids.length > 0) {
                const res = await supabaseClient
                    .from('profiles')
                    .select('id, full_name, username, avatar_url')
                    .in('id', ids);
                this.blockedProfiles = res.data || [];
            }
        } catch (err) {
            console.error('Erreur chargement des contacts bloqués :', err);
            this.blockedProfiles = [];
        }
        this.rerenderSection('privacy');
    },

    async loadPrivacyPrefs() {
        const defaults = {
            online_visibility: true,
            last_seen_visibility: true,
            read_receipts_enabled: true,
            profile_visibility: 'everyone'
        };
        try {
            const { data, error } = await supabaseClient
                .from('user_privacy_settings')
                .select('online_visibility,last_seen_visibility,read_receipts_enabled,profile_visibility')
                .eq('user_id', this.currentUserId)
                .maybeSingle();
            if (error) throw error;
            this.privacyPrefs = { ...defaults, ...(data || {}) };
            if (!data) {
                const { error: insertError } = await supabaseClient
                    .from('user_privacy_settings')
                    .upsert({ user_id: this.currentUserId, ...defaults }, { onConflict: 'user_id' });
                if (insertError) throw insertError;
            }
        } catch (error) {
            console.error('Chargement des préférences de confidentialité impossible :', error);
            this.privacyPrefs = defaults;
        }
    },

    async savePrivacyPref(key, control) {
        const allowed = ['online_visibility', 'last_seen_visibility', 'read_receipts_enabled'];
        if (!allowed.includes(key) || !this.currentUserId) return;
        const value = Boolean(control.checked);
        const previous = Boolean(this.privacyPrefs?.[key]);
        this.privacyPrefs = { ...(this.privacyPrefs || {}), [key]: value };
        control.disabled = true;
        try {
            const { error } = await supabaseClient
                .from('user_privacy_settings')
                .upsert({ user_id: this.currentUserId, ...this.privacyPrefs, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
            if (error) throw error;
            if (typeof PresenceModule !== 'undefined') {
                await PresenceModule.applyPrivacySettings?.(this.privacyPrefs);
            }
            if (typeof MessagesModule !== 'undefined') {
                MessagesModule.applyPrivacySettings?.(this.privacyPrefs);
            }
            control.closest('.settings-row')?.classList.remove('settings-save-error');
        } catch (error) {
            this.privacyPrefs[key] = previous;
            control.checked = previous;
            control.closest('.settings-row')?.classList.add('settings-save-error');
            console.error('Enregistrement des préférences de confidentialité impossible :', error);
            alert('Impossible d’enregistrer ce réglage. Vérifie ta connexion puis réessaie.');
        } finally {
            control.disabled = false;
        }
    },

    renderPrivacy(body) {
        const blockedHtml = this.blockedProfiles.length === 0
            ? '<li class="settings-empty">Aucun contact bloqué.</li>'
            : this.blockedProfiles.map((p) => `
                <li class="settings-contact">
                    <div class="settings-avatar">${p.avatar_url
                        ? `<img src="${this.esc(p.avatar_url)}" alt="" class="avatar-img">`
                        : `<div class="avatar-initials">${this.esc(typeof AppUtils?.getInitials === 'function' ? AppUtils.getInitials(p.full_name || '?') : '?')}</div>`}</div>
                    <div class="settings-contact-meta">
                        <strong>${this.esc(p.full_name || 'Utilisateur')}</strong>
                        <span class="settings-sub">${p.username ? `@${this.esc(p.username)}` : ''}</span>
                    </div>
                    <button type="button" class="btn-secondary-sm" data-act="unblock" data-user-id="${this.esc(p.id)}">Débloquer</button>
                </li>`).join('');

        body.innerHTML = `
            <h4 class="settings-subtitle">Contacts bloqués <span class="settings-count">${this.blockedProfiles.length}</span></h4>
            <ul class="settings-list">${blockedHtml}</ul>
            <h4 class="settings-subtitle">Visibilité et confidentialité</h4>
            <p class="settings-help">Choisis les informations que les autres utilisateurs peuvent voir. Tes préférences sont synchronisées avec ton compte PulseChat.</p>
            <div class="settings-row">
                <div class="settings-row-text"><strong>Statut en ligne</strong><span class="settings-sub">Masquer ma présence en ligne aux autres utilisateurs.</span></div>
                <input type="checkbox" data-privacy-key="online_visibility" aria-label="Afficher mon statut en ligne" ${this.privacyPrefs?.online_visibility !== false ? 'checked' : ''}>
            </div>
            <div class="settings-row">
                <div class="settings-row-text"><strong>Dernière connexion</strong><span class="settings-sub">Afficher ou masquer l’heure de ma dernière connexion.</span></div>
                <input type="checkbox" data-privacy-key="last_seen_visibility" aria-label="Afficher ma dernière connexion" ${this.privacyPrefs?.last_seen_visibility !== false ? 'checked' : ''}>
            </div>
            <div class="settings-row">
                <div class="settings-row-text"><strong>Confirmations de lecture</strong><span class="settings-sub">Autoriser l’envoi des coches bleues lorsque tu lis un message.</span></div>
                <input type="checkbox" data-privacy-key="read_receipts_enabled" aria-label="Envoyer les confirmations de lecture" ${this.privacyPrefs?.read_receipts_enabled !== false ? 'checked' : ''}>
            </div>
            <h4 class="settings-subtitle">Verrouillage de l’application</h4>
            <div id="settings-app-lock"></div>
            <div class="settings-links">
                <a href="confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a>
                <a href="suppression-compte.html" target="_blank" rel="noopener">Suppression de compte</a>
            </div>
        `;
        this.renderAppLock(body.querySelector('#settings-app-lock'));
    },

    async unblock(userId) {
        const profile = this.blockedProfiles.find((p) => p.id === userId);
        if (!profile) return;

        if (typeof SafetyModule !== 'undefined' && SafetyModule.setBlocked) {
            await SafetyModule.setBlocked(profile, false);
        } else {
            await supabaseClient.from('blocked_users').delete().eq('blocker_id', this.currentUserId).eq('blocked_id', userId);
        }
        await this.loadBlocked();
    },

    // ------------------------------------------------------------------
    // SECTION : SESSION
    // ------------------------------------------------------------------
    renderSession(body) {
        const canDelete = Boolean(document.getElementById('btn-open-delete-account'));
        body.innerHTML = `
            <div class="settings-row">
                <div class="settings-row-text"><strong>Se déconnecter</strong><span class="settings-sub">Fermer votre session sur cet appareil</span></div>
                <button type="button" class="btn-secondary-sm" data-act="logout">Déconnexion</button>
            </div>
            ${canDelete ? `
            <div class="settings-row">
                <div class="settings-row-text"><strong>Supprimer mon compte</strong><span class="settings-sub">Action définitive : profil, messages et fichiers effacés</span></div>
                <button type="button" class="settings-danger-btn" data-act="delete-account">Supprimer</button>
            </div>` : ''}
        `;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    SettingsModule.init().catch((err) => console.error('Erreur module paramètres :', err));
});
