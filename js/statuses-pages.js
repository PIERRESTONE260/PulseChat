/**
 * PAGE DÉDIÉE STATUTS (TYPE WHATSAPP) :
 * - Page plein écran dédiée (#statuses-page)
 * - Visibilité réservée aux correspondants, appliquée par le serveur (règle RLS + migration_statuts_v6.sql)
 * - Section « Mes statuts » : l'auteur voit, ouvre et supprime ses propres publications
 * - Publication texte / photo / vidéo (24h) & lecteur plein écran
 */

const StatusesPageModule = {
    currentUserId: null,
    currentProfile: null,
    phoneContactDigits: new Set(),
    myStatuses: [],
    viewerGroups: [],
    profileCache: new Map(),
    _contactsSyncKey: null,
    groupedStatuses: [],
    activeGroupIndex: 0,
    activeStatusIndex: 0,
    statusChannel: null,

    async init(userId, profile = null) {
        this.currentUserId = userId;
        this.currentProfile = profile;
        this.loadSavedPhoneContacts();
        this.bindEvents();
        this.renderMyStatusHeader();
        await this.loadStatuses();
        this.subscribeRealtime();
    },

    loadSavedPhoneContacts() {
        try {
            const raw = JSON.parse(localStorage.getItem('pulsechat_phone_contacts_v23') || '[]');
            if (Array.isArray(raw)) {
                raw.forEach((d) => {
                    if (d) this.phoneContactDigits.add(String(d));
                });
            }
        } catch {
            // Ignorer les erreurs de stockage local
        }
    },

    normalizeDigits(val) {
        return String(val || '').replace(/\D/g, '');
    },

    async importPhoneContacts() {
        const hintEl = document.getElementById('statuses-contacts-hint');

        if (navigator.contacts && typeof navigator.contacts.select === 'function') {
            try {
                const picked = await navigator.contacts.select(['name', 'tel'], { multiple: true });
                if (Array.isArray(picked)) {
                    picked.forEach((contact) => {
                        (contact.tel || []).forEach((num) => {
                            const digits = this.normalizeDigits(num);
                            if (digits.length >= 6) {
                                this.phoneContactDigits.add(digits);
                            }
                        });
                    });
                    localStorage.setItem(
                        'pulsechat_phone_contacts_v23',
                        JSON.stringify([...this.phoneContactDigits])
                    );
                }
                if (hintEl) {
                    hintEl.textContent = `${this.phoneContactDigits.size} numéro(s) téléphone synchronisé(s)`;
                }
                await this.loadStatuses();
                return;
            } catch {
                // Annulation ou API indisponible : conserver les correspondants de discussion
            }
        }

        if (hintEl) {
            hintEl.textContent = 'Vos correspondants : personnes avec qui vous échangez des messages';
        }
        await this.loadStatuses();
    },

    openPage() {
        const page = document.getElementById('statuses-page');
        if (!page) return;
        page.classList.remove('hidden');
        if (window.innerWidth <= 768) {
            window.history.pushState({ statusesPageOpen: true }, '');
        }
        this.renderMyStatusHeader();
        this.loadStatuses();
    },

    closePage() {
        const page = document.getElementById('statuses-page');
        if (!page || page.classList.contains('hidden')) return;
        page.classList.add('hidden');
    },

    renderMyStatusHeader() {
        const name = this.currentProfile?.full_name || 'Mon statut';
        const avatarUrl = this.currentProfile?.avatar_url || null;
        const imgEl = document.getElementById('my-status-avatar');
        const initEl = document.getElementById('my-status-initials');
        const titleEl = document.getElementById('my-status-title');

        if (titleEl) titleEl.textContent = name;

        if (typeof AppUtils !== 'undefined' && typeof AppUtils.renderAvatar === 'function') {
            AppUtils.renderAvatar(imgEl, initEl, avatarUrl, name);
        } else if (initEl) {
            initEl.textContent = (name[0] || 'M').toUpperCase();
        }
    },

    bindEvents() {
        document.getElementById('tab-btn-statuses')?.addEventListener('click', () => {
            this.openPage();
        });

        document.getElementById('btn-back-from-statuses')?.addEventListener('click', () => {
            if (window.history.state && window.history.state.statusesPageOpen) {
                window.history.back();
            } else {
                this.closePage();
            }
        });

        window.addEventListener('popstate', () => {
            this.closePage();
        });

        document.getElementById('btn-sync-phone-contacts')?.addEventListener('click', () => {
            this.importPhoneContacts();
        });

        document.getElementById('btn-quick-add-status')?.addEventListener('click', () => {
            document.getElementById('status-text-input')?.focus();
        });

        document.getElementById('status-composer-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            await this.publishStatus();
        });

        document.getElementById('btn-close-status-viewer')?.addEventListener('click', () => {
            document.getElementById('status-viewer-modal')?.classList.add('hidden');
        });

        document.getElementById('btn-prev-status')?.addEventListener('click', () => {
            this.stepViewer(-1);
        });

        document.getElementById('btn-next-status')?.addEventListener('click', () => {
            this.stepViewer(1);
        });
    },

    async publishStatus() {
        const textInput = document.getElementById('status-text-input');
        const bgInput = document.getElementById('status-bg-color');
        const fileInput = document.getElementById('status-media-input');
        const submitBtn = document.getElementById('btn-publish-status');

        const textContent = (textInput?.value || '').trim();
        const bgColor = bgInput?.value || '#1d4ed8';
        const file = fileInput?.files?.[0] || null;

        if (!textContent && !file) {
            alert('Écrivez un texte ou choisissez une photo / vidéo pour publier un statut.');
            return;
        }

        if (file && file.size > 52428800) {
            alert('Le fichier dépasse la limite de 50 Mo.');
            return;
        }

        if (submitBtn) submitBtn.disabled = true;

        try {
            let mediaType = 'text';
            let mediaUrl = null;

            if (file) {
                const isVideo = file.type.startsWith('video/');
                mediaType = isVideo ? 'video' : 'image';
                const ext = (file.name.split('.').pop() || (isVideo ? 'mp4' : 'jpg')).toLowerCase();
                const filePath = `${this.currentUserId}/statuses/${Date.now()}.${ext}`;

                const { error: uploadError } = await supabaseClient.storage
                    .from('chat-media')
                    .upload(filePath, file, { upsert: false });

                if (uploadError) throw uploadError;

                const { data: pubData } = supabaseClient.storage
                    .from('chat-media')
                    .getPublicUrl(filePath);

                mediaUrl = pubData?.publicUrl || null;
            }

            const nowIso = new Date().toISOString();
            const expiresIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

            const { error: insertError } = await supabaseClient
                .from('user_statuses')
                .insert({
                    user_id: this.currentUserId,
                    media_type: mediaType,
                    content: textContent,
                    media_url: mediaUrl,
                    bg_color: bgColor,
                    created_at: nowIso,
                    expires_at: expiresIso
                });

            if (insertError) throw insertError;

            if (textInput) textInput.value = '';
            if (fileInput) fileInput.value = '';
            await this.loadStatuses();
        } catch (err) {
            console.error('Erreur publication statut :', err);
            alert(`Impossible de publier le statut : ${err?.message || 'erreur inconnue'}`);
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    },

    // Envoie les numéros de contacts au serveur UNIQUEMENT pour retrouver les utilisateurs
    // PulseChat correspondants : aucun numéro n'est conservé, seuls les identifiants trouvés le sont.
    async syncStatusContacts() {
        const digits = [...this.phoneContactDigits].slice(0, 500);
        const key = digits.join(',');
        if (key === this._contactsSyncKey) return;

        try {
            const { error } = await supabaseClient.rpc('sync_status_contacts', { phone_digits: digits });
            if (error) throw error;
            this._contactsSyncKey = key;
        } catch (err) {
            console.error('Erreur synchronisation des contacts :', err);
        }
    },

    // Retrouve nom et photo des auteurs de statuts qu'on ne connaît pas encore
    async ensureProfiles(userIds) {
        (UsersModule?.cachedUsers || []).forEach((u) => this.profileCache.set(u.id, u));
        (ConversationsModule?.conversations || []).forEach((c) => {
            const peer = c.peer;
            const peerId = peer?.id || c.peer_id;
            if (peerId && !this.profileCache.has(peerId)) {
                this.profileCache.set(peerId, {
                    id: peerId,
                    full_name: peer?.full_name || c.peer_full_name || 'Correspondant',
                    avatar_url: peer?.avatar_url || c.peer_avatar_url || null
                });
            }
        });

        const missing = userIds.filter((id) => !this.profileCache.has(id));
        if (missing.length === 0) return;

        const { data } = await supabaseClient
            .from('profiles')
            .select('id, full_name, avatar_url')
            .in('id', missing);
        (data || []).forEach((p) => this.profileCache.set(p.id, p));
    },

    async loadStatuses() {
        const listEl = document.getElementById('contacts-statuses-list');
        const emptyEl = document.getElementById('statuses-empty-state');
        if (!listEl) return;

        try {
            await this.syncStatusContacts();

            // Le serveur ne renvoie que : mes statuts + ceux de mes correspondants (non expirés)
            const nowIso = new Date().toISOString();
            const { data, error } = await supabaseClient
                .from('user_statuses')
                .select('*')
                .gt('expires_at', nowIso)
                .order('created_at', { ascending: true });

            if (error) throw error;

            const all = data || [];
            this.myStatuses = all.filter((st) => st.user_id === this.currentUserId);
            const others = all.filter((st) => st.user_id !== this.currentUserId);

            await this.ensureProfiles([...new Set(others.map((st) => st.user_id))]);

            const groupsByUser = new Map();
            others.forEach((st) => {
                if (!groupsByUser.has(st.user_id)) {
                    groupsByUser.set(st.user_id, {
                        profile: this.profileCache.get(st.user_id) || {
                            id: st.user_id,
                            full_name: 'Correspondant',
                            avatar_url: null
                        },
                        items: []
                    });
                }
                groupsByUser.get(st.user_id).items.push(st);
            });

            // Statuts les plus récents en premier
            this.groupedStatuses = [...groupsByUser.values()].sort((a, b) => {
                const ta = new Date(a.items[a.items.length - 1].created_at).getTime();
                const tb = new Date(b.items[b.items.length - 1].created_at).getTime();
                return tb - ta;
            });

            this.renderMyStatuses();
            listEl.innerHTML = '';

            if (this.groupedStatuses.length === 0) {
                emptyEl?.classList.remove('hidden');
                return;
            }

            emptyEl?.classList.add('hidden');

            this.groupedStatuses.forEach((group, gIdx) => {
                const li = document.createElement('li');
                li.className = 'status-contact-item';
                const latest = group.items[group.items.length - 1];
                const initials = typeof AppUtils?.getInitials === 'function'
                    ? AppUtils.getInitials(group.profile.full_name)
                    : (group.profile.full_name[0] || '?').toUpperCase();

                const avatarHtml = group.profile.avatar_url
                    ? `<img src="${UsersModule.escapeHtml(group.profile.avatar_url)}" alt="" class="avatar-img">`
                    : `<div class="avatar-initials">${UsersModule.escapeHtml(initials)}</div>`;

                const previewLabel = latest.media_type === 'video'
                    ? (latest.content || 'Vidéo')
                    : latest.media_type === 'image'
                        ? (latest.content || 'Photo')
                        : (latest.content || 'Statut texte');

                const timeLabel = typeof AppUtils?.formatMessageTime === 'function'
                    ? AppUtils.formatMessageTime(latest.created_at)
                    : '';

                li.innerHTML = `
                    <div class="status-ring-wrap has-status">${avatarHtml}</div>
                    <div class="list-item-body">
                        <div class="list-item-top">
                            <span class="list-item-title">${UsersModule.escapeHtml(group.profile.full_name)}</span>
                            <span class="list-item-time">${UsersModule.escapeHtml(timeLabel)}</span>
                        </div>
                        <span class="list-item-sub">${UsersModule.escapeHtml(previewLabel)}</span>
                    </div>
                `;

                li.addEventListener('click', () => {
                    this.viewerGroups = this.groupedStatuses;
                    this.openViewer(gIdx, 0);
                });

                listEl.appendChild(li);
            });
        } catch (err) {
            console.error('Erreur chargement statuts :', err);
        }
    },

    // ------------------------------------------------------------------
    // MES STATUTS : l'auteur voit, ouvre et supprime ses propres publications
    // ------------------------------------------------------------------
    formatExpiry(expiresAt) {
        const ms = new Date(expiresAt).getTime() - Date.now();
        if (ms <= 0) return 'Expiré';
        const hours = Math.ceil(ms / 3600000);
        return hours <= 1 ? "Expire dans moins d'1 h" : `Expire dans ${hours} h`;
    },

    ensureMyStatusesList() {
        let listEl = document.getElementById('my-statuses-list');
        if (listEl) return listEl;

        const card = document.querySelector('.my-status-card');
        if (!card || !card.parentNode) return null;

        const section = document.createElement('div');
        section.className = 'statuses-section';
        section.id = 'my-statuses-section';
        section.innerHTML = `
            <h3 class="statuses-section-title">Mes statuts</h3>
            <ul id="my-statuses-list" class="statuses-list"></ul>
        `;
        card.parentNode.insertBefore(section, card.nextSibling);
        return section.querySelector('#my-statuses-list');
    },

    renderMyStatuses() {
        const subtitleEl = document.getElementById('my-status-subtitle');
        const listEl = this.ensureMyStatusesList();
        const section = document.getElementById('my-statuses-section');
        const count = this.myStatuses.length;

        if (subtitleEl) {
            subtitleEl.textContent = count === 0
                ? 'Appuyez sur + pour publier une mise à jour (24 h)'
                : `${count} statut${count > 1 ? 's' : ''} actif${count > 1 ? 's' : ''} · visible${count > 1 ? 's' : ''} par vos correspondants`;
        }

        if (!listEl || !section) return;
        listEl.innerHTML = '';
        section.classList.toggle('hidden', count === 0);

        // Du plus récent au plus ancien
        [...this.myStatuses].reverse().forEach((st) => {
            const idx = this.myStatuses.indexOf(st);
            const li = document.createElement('li');
            li.className = 'status-contact-item my-status-item';

            const label = st.media_type === 'video'
                ? (st.content || 'Vidéo')
                : st.media_type === 'image'
                    ? (st.content || 'Photo')
                    : (st.content || 'Statut texte');

            let thumb;
            if (st.media_type === 'image' && st.media_url) {
                thumb = `<img src="${UsersModule.escapeHtml(st.media_url)}" alt="" class="avatar-img">`;
            } else {
                const bg = /^#[0-9a-fA-F]{3,8}$/.test(st.bg_color || '') ? st.bg_color : '#1d4ed8';
                const mark = st.media_type === 'video' ? '▶' : 'Aa';
                thumb = `<div class="avatar-initials" style="background:${bg};color:#fff">${mark}</div>`;
            }

            const timeLabel = typeof AppUtils?.formatMessageTime === 'function'
                ? AppUtils.formatMessageTime(st.created_at)
                : '';

            li.innerHTML = `
                <div class="status-ring-wrap has-status">${thumb}</div>
                <div class="list-item-body">
                    <div class="list-item-top">
                        <span class="list-item-title">${UsersModule.escapeHtml(label)}</span>
                        <span class="list-item-time">${UsersModule.escapeHtml(timeLabel)}</span>
                    </div>
                    <span class="list-item-sub">${UsersModule.escapeHtml(this.formatExpiry(st.expires_at))}</span>
                </div>
                <button type="button" class="btn-secondary-sm" data-delete-status="${UsersModule.escapeHtml(st.id)}" style="margin-left:8px">Supprimer</button>
            `;

            li.addEventListener('click', (e) => {
                if (e.target.closest('[data-delete-status]')) return;
                this.openMyStatuses(idx);
            });

            li.querySelector('[data-delete-status]').addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteMyStatus(st);
            });

            listEl.appendChild(li);
        });
    },

    openMyStatuses(statusIdx = 0) {
        if (this.myStatuses.length === 0) return;
        this.viewerGroups = [{
            profile: {
                id: this.currentUserId,
                full_name: 'Mon statut',
                avatar_url: this.currentProfile?.avatar_url || null
            },
            items: this.myStatuses
        }];
        this.openViewer(0, statusIdx);
    },

    async deleteMyStatus(st) {
        if (!window.confirm('Supprimer ce statut ? Vos correspondants ne pourront plus le voir.')) return;

        try {
            let deleteQuery = supabaseClient
                .from('user_statuses')
                .delete()
                .eq('user_id', this.currentUserId);
            deleteQuery = st.id ? deleteQuery.eq('id', st.id) : deleteQuery.eq('created_at', st.created_at);

            const { error } = await deleteQuery;
            if (error) throw error;

            // Supprime aussi le fichier (photo / vidéo) du stockage, si possible
            if (st.media_url) {
                try {
                    const marker = '/chat-media/';
                    const pos = st.media_url.indexOf(marker);
                    if (pos !== -1) {
                        const path = decodeURIComponent(st.media_url.substring(pos + marker.length).split('?')[0]);
                        if (path.startsWith(`${this.currentUserId}/`)) {
                            await supabaseClient.storage.from('chat-media').remove([path]);
                        }
                    }
                } catch (e) {
                    console.warn('Fichier du statut non supprimé :', e);
                }
            }

            await this.loadStatuses();
        } catch (err) {
            console.error('Erreur suppression statut :', err);
            alert(`Impossible de supprimer le statut : ${err?.message || 'erreur inconnue'}`);
        }
    },

    openViewer(groupIdx, statusIdx = 0) {
        const group = this.viewerGroups[groupIdx];
        if (!group || !group.items[statusIdx]) return;

        this.activeGroupIndex = groupIdx;
        this.activeStatusIndex = statusIdx;

        const st = group.items[statusIdx];
        const modal = document.getElementById('status-viewer-modal');
        const authorEl = document.getElementById('status-viewer-author');
        const timeEl = document.getElementById('status-viewer-time');
        const bodyEl = document.getElementById('status-viewer-body');

        if (!modal || !bodyEl) return;

        if (authorEl) authorEl.textContent = group.profile.full_name || 'Correspondant';
        if (timeEl) {
            timeEl.textContent = typeof AppUtils?.formatMessageTime === 'function'
                ? AppUtils.formatMessageTime(st.created_at)
                : '';
        }

        if (st.media_type === 'video' && st.media_url) {
            bodyEl.innerHTML = `<video src="${UsersModule.escapeHtml(st.media_url)}" controls autoplay playsinline class="status-viewer-media"></video>`;
        } else if (st.media_type === 'image' && st.media_url) {
            bodyEl.innerHTML = `<img src="${UsersModule.escapeHtml(st.media_url)}" alt="Statut" class="status-viewer-media">`;
        } else {
            const bg = /^#[0-9a-fA-F]{3,8}$/.test(st.bg_color || '') ? st.bg_color : '#1d4ed8';
            bodyEl.innerHTML = `<div class="status-viewer-text-card" style="background:${bg}">${UsersModule.escapeHtml(st.content || '')}</div>`;
        }

        modal.classList.remove('hidden');
    },

    stepViewer(delta) {
        const group = this.viewerGroups[this.activeGroupIndex];
        if (!group) return;

        const nextIdx = this.activeStatusIndex + delta;
        if (nextIdx >= 0 && nextIdx < group.items.length) {
            this.openViewer(this.activeGroupIndex, nextIdx);
            return;
        }

        const nextGroupIdx = this.activeGroupIndex + delta;
        if (nextGroupIdx >= 0 && nextGroupIdx < this.viewerGroups.length) {
            const targetItems = this.viewerGroups[nextGroupIdx].items;
            const startIdx = delta > 0 ? 0 : Math.max(0, targetItems.length - 1);
            this.openViewer(nextGroupIdx, startIdx);
        } else {
            document.getElementById('status-viewer-modal')?.classList.add('hidden');
        }
    },

    subscribeRealtime() {
        if (this.statusChannel) {
            supabaseClient.removeChannel(this.statusChannel);
        }

        this.statusChannel = supabaseClient
            .channel('statuses-page-realtime')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'user_statuses' },
                () => {
                    this.loadStatuses();
                }
            )
            .subscribe();
    }
};
