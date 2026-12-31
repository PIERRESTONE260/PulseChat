/**
 * ORCHESTRATEUR PRINCIPAL DE L'APPLICATION V2.3 (index.html)
 * (Disposition fixe type WhatsApp via visualViewport, navigation mobile + bouton Retour,
 *  page dédiée Statuts filtrée sur les correspondants, gestion du thème sombre/clair,
 *  déconnexion propre, mise à jour SW v2.3 & temps réel)
 */

const AppController = {
    currentUser: null,
    activePeer: null,

    async init() {
        try {
            // Appliquer le thème sauvegardé dès le démarrage
            this.initTheme();

            // 1. Vérifier la session active
            const { data: { session }, error } = await supabaseClient.auth.getSession();
            if (error || !session) {
                window.location.replace('login.html');
                return;
            }

            this.currentUser = session.user;
            if (window.PulseOffline) await PulseOffline.init(session.user.id);
            this.configureAppLock();

            // 2. Écouter les expirations de session ou déconnexions
            supabaseClient.auth.onAuthStateChange((event) => {
                if (event === 'SIGNED_OUT') {
                    window.location.replace('login.html');
                }
            });

            // Afficher l'interface dès que la session locale est validée.
            document.getElementById('global-loader')?.classList.add('hidden');
            document.getElementById('app-shell')?.classList.remove('hidden');

            // Brancher immédiatement les interactions, sans attendre les données réseau.
            this.bindViewportKeyboard();
            this.bindUIEvents();

            // Mise à jour PWA non bloquante.
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.register('./sw.js').then((reg) => reg.update())
                    .catch((err) => console.warn('Service Worker non enregistré :', err));
            }

            const safeRun = async (label, fn) => {
                try { return await fn(); }
                catch (moduleErr) {
                    console.warn(`[${label}] ignoré pour ne pas bloquer l'app :`, moduleErr);
                    return null;
                }
            };

            // Les modules indépendants démarrent en parallèle.
            const profilePromise = safeRun('ProfileModule', async () => {
                if (typeof ProfileModule !== 'undefined' && typeof ProfileModule.loadCurrentProfile === 'function') {
                    return await ProfileModule.loadCurrentProfile(this.currentUser);
                }
                return null;
            });

            const tasks = [
                safeRun('PresenceModule', () => PresenceModule?.init?.(this.currentUser.id)),
                safeRun('UsersModule', () => UsersModule?.init?.(this.currentUser.id)),
                safeRun('ConversationsModule', () => ConversationsModule?.init?.(this.currentUser.id)),
                safeRun('MessagesModule', () => MessagesModule?.init?.(this.currentUser.id)),
                safeRun('MediaModule', () => MediaModule?.init?.(this.currentUser.id)),
                safeRun('CallsModule', () => CallsModule?.init?.(this.currentUser.id))
            ];

            const activeProfile = await profilePromise || ProfileModule?.currentProfile || this.currentUser;
            tasks.push(
                safeRun('StatusesPageModule', () => StatusesPageModule?.init?.(this.currentUser.id, activeProfile)),
                safeRun('WhatsAppPro', () => WhatsAppPro?.init?.(activeProfile))
            );
            await Promise.allSettled(tasks);
        } catch (err) {
            console.error('Erreur initialisation :', err);
            document.getElementById('global-loader')?.classList.add('hidden');
            document.getElementById('app-shell')?.classList.remove('hidden');
        }
    },

    initTheme() {
        const savedTheme = localStorage.getItem('pulsechat_color_mode') || 'light';
        this.applyTheme(savedTheme);
        if (!this._systemThemeListenerBound && window.matchMedia) {
            this._systemThemeListenerBound = true;
            this._systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
            this._systemThemeQuery.addEventListener?.('change', () => {
                if (localStorage.getItem('pulsechat_theme') === 'system') this.applyTheme('system');
            });
        }
        const accent = localStorage.getItem('pulsechat_accent') || 'blue';
        document.documentElement.setAttribute('data-accent', ['blue','violet','green','rose'].includes(accent) ? accent : 'blue');
        document.documentElement.classList.toggle('reduce-motion', localStorage.getItem('pulsechat_reduce_motion') === 'true');
    },

    applyTheme(theme) {
        const preference = ['light','dark','system'].includes(theme) ? theme : 'light';
        const isDark = preference === 'system'
            ? Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
            : preference === 'dark';
        document.documentElement.setAttribute('data-color-mode', isDark ? 'dark' : 'light');
        localStorage.setItem('pulsechat_color_mode', preference);
        document.getElementById('icon-theme-moon')?.classList.toggle('hidden', isDark);
        document.getElementById('icon-theme-sun')?.classList.toggle('hidden', !isDark);
    },

    toggleTheme() {
        const current = document.documentElement.getAttribute('data-color-mode') === 'dark' ? 'dark' : 'light';
        this.applyTheme(current === 'dark' ? 'light' : 'dark');
    },

    lockTimer: null,
    lockOverlay: null,

    async verifyAppLockPin(pin) {
        if (!/^\\d{6}$/.test(pin || '') || !crypto?.subtle) return false;
        const hexToBytes = (hex) => new Uint8Array((hex.match(/.{2}/g) || []).map(x => parseInt(x,16)));
        try {
            const salt = hexToBytes(localStorage.getItem('pulsechat_lock_salt') || '');
            const expected = localStorage.getItem('pulsechat_lock_hash') || '';
            if (!salt.length || !expected) return false;
            const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
            const bits = await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},key,256);
            const actual = Array.from(new Uint8Array(bits)).map(b=>b.toString(16).padStart(2,'0')).join('');
            return actual === expected;
        } catch (error) { console.warn('Vérification du code PIN impossible :',error); return false; }
    },

    configureAppLock() {
        const enabled = Boolean(localStorage.getItem('pulsechat_lock_hash'));
        if (!enabled) {
            clearTimeout(this.lockTimer);
            this.lockOverlay?.remove();
            this.lockOverlay = null;
            document.getElementById('app-shell')?.classList.remove('app-is-locked');
            return;
        }
        if (!this.lockOverlay) {
            const overlay = document.createElement('section');
            overlay.id = 'pulsechat-lock-screen';
            overlay.className = 'pulsechat-lock-screen hidden';
            overlay.innerHTML = `<form id="pulsechat-unlock-form" class="pulsechat-lock-card"><div class="lock-mark">P</div><h2>PulseChat verrouillé</h2><p>Entrez votre code PIN pour continuer.</p><input id="pulsechat-unlock-pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="current-password" placeholder="••••••" aria-label="Code PIN à 6 chiffres" required><p id="pulsechat-unlock-error" class="lock-error" role="alert"></p><button type="submit" class="btn-primary">Déverrouiller</button></form>`;
            document.body.appendChild(overlay);
            this.lockOverlay = overlay;
            overlay.querySelector('form').addEventListener('submit', async (event) => {
                event.preventDefault();
                const input = overlay.querySelector('#pulsechat-unlock-pin');
                const error = overlay.querySelector('#pulsechat-unlock-error');
                const valid = await this.verifyAppLockPin(input.value);
                if (valid) {
                    overlay.classList.add('hidden');
                    document.getElementById('app-shell')?.classList.remove('app-is-locked');
                    input.value = '';
                    error.textContent = '';
                    this.resetLockTimer();
                } else {
                    error.textContent = 'Code incorrect. Réessayez.';
                    input.value = '';
                    input.focus();
                }
            });
        }
        if (!this._lockListenersBound) {
            this._lockListenersBound = true;
            ['pointerdown','keydown','touchstart'].forEach(type => document.addEventListener(type, () => this.resetLockTimer(), {passive:true}));
            document.addEventListener('visibilitychange', () => {
                if (document.hidden && localStorage.getItem('pulsechat_lock_hash') && localStorage.getItem('pulsechat_lock_on_background') !== 'false') this.lockApp();
            });
        }
        this.lockApp();
    },

    resetLockTimer() {
        if (!localStorage.getItem('pulsechat_lock_hash') || this.lockOverlay?.classList.contains('hidden') === false) return;
        clearTimeout(this.lockTimer);
        const savedMinutes = Number(localStorage.getItem('pulsechat_lock_timeout_minutes') || 5);
        const minutes = [1,5,10,30].includes(savedMinutes) ? savedMinutes : 5;
        this.lockTimer = setTimeout(() => this.lockApp(), minutes * 60 * 1000);
    },

    lockApp() {
        if (!localStorage.getItem('pulsechat_lock_hash')) return;
        clearTimeout(this.lockTimer);
        this.lockOverlay?.classList.remove('hidden');
        document.getElementById('app-shell')?.classList.add('app-is-locked');
        const input = this.lockOverlay?.querySelector('#pulsechat-unlock-pin');
        if (input) { input.value=''; setTimeout(()=>input.focus(),80); }
    },

    // =========================================================================
    // VERROUILLAGE VIEWPORT TYPE WHATSAPP (HEADER FIXE + BARRE SAISIE AU-DESSUS DU CLAVIER)
    // =========================================================================
    bindViewportKeyboard() {
        const updateViewportHeight = () => {
            const vv = window.visualViewport;
            const height = vv ? Math.round(vv.height) : window.innerHeight;
            const offsetTop = vv ? Math.round(vv.offsetTop) : 0;

            document.documentElement.style.setProperty('--app-height', `${height}px`);
            document.documentElement.style.setProperty('--app-offset-top', `${offsetTop}px`);

            const activeInput = document.activeElement;
            if (
                activeInput &&
                (activeInput.id === 'message-input' || activeInput.id === 'media-caption-input') &&
                typeof MessagesModule !== 'undefined' &&
                typeof MessagesModule.scrollToBottom === 'function'
            ) {
                setTimeout(() => {
                    MessagesModule.scrollToBottom(false);
                }, 60);
            }
        };

        updateViewportHeight();

        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', updateViewportHeight);
            window.visualViewport.addEventListener('scroll', updateViewportHeight);
        }
        window.addEventListener('resize', updateViewportHeight);
    },

    closeMobileChat() {
        if (typeof StatusesPageModule !== 'undefined' && typeof StatusesPageModule.closePage === 'function') {
            StatusesPageModule.closePage();
        }

        const shell = document.getElementById('app-shell');
        if (!shell || !shell.classList.contains('mobile-chat-open')) return;

        document.activeElement?.blur();
        document.getElementById('attachment-drawer')?.classList.add('hidden');
        document.getElementById('expression-picker')?.classList.add('hidden');

        if (typeof MessagesModule !== 'undefined') {
            if (typeof MessagesModule.cleanup === 'function') {
                MessagesModule.cleanup();
            }
            MessagesModule.activeConversationId = null;
        }

        shell.classList.remove('mobile-chat-open');
        if (typeof ConversationsModule !== 'undefined' && typeof ConversationsModule.setActiveConversation === 'function') {
            ConversationsModule.setActiveConversation(null);
        }
        this.activePeer = null;
        CallsModule?.setActiveConversation?.(null, null);
    },

    bindUIEvents() {
        // Bascule Mode Sombre / Clair
        document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
            this.toggleTheme();
        });

        // Liaison directe du clic sur un contact dans l'onglet Contacts
        const usersListEl = document.getElementById('users-list');
        if (usersListEl && !usersListEl.dataset.chatBound) {
            usersListEl.dataset.chatBound = '1';
            usersListEl.addEventListener('click', async (e) => {
                const item = e.target.closest('li, .user-item, .contact-item, .list-item');
                if (!item) return;

                let peerId = item.dataset.userId || item.dataset.id || item.getAttribute('data-user-id');

                // Secours si l'élément <li> n'a pas d'attribut data-user-id
                if (!peerId && typeof UsersModule !== 'undefined' && Array.isArray(UsersModule.cachedUsers)) {
                    const items = Array.from(usersListEl.children);
                    const idx = items.indexOf(item);
                    if (idx >= 0 && UsersModule.cachedUsers[idx]) {
                        peerId = UsersModule.cachedUsers[idx].id;
                    }
                }

                if (!peerId) {
                    console.warn('Impossible de récupérer l’ID du contact cliqué.');
                    return;
                }

                try {
                    // 1. Utilise la méthode existante d'AppController si disponible
                    if (typeof AppController !== 'undefined' && typeof AppController.startConversationWithUser === 'function') {
                        await AppController.startConversationWithUser(peerId);
                        return;
                    }

                    // 2. Sinon, création / récupération directe via ConversationsModule
                    if (typeof ConversationsModule !== 'undefined' && typeof ConversationsModule.getOrCreateConversation === 'function') {
                        const conv = await ConversationsModule.getOrCreateConversation(peerId);
                        if (conv && typeof ConversationsModule.openConversation === 'function') {
                            await ConversationsModule.openConversation(conv.id);
                        }
                    }

                    // 3. Basculer l'interface vers la vue Discussions + ouvrir le panneau mobile
                    document.querySelectorAll('.tab-btn').forEach((btn) => {
                        btn.classList.toggle('active', btn.dataset.tab === 'conversations');
                    });
                    document.getElementById('users-view')?.classList.add('hidden');
                    document.getElementById('conversations-view')?.classList.remove('hidden');
                    document.getElementById('app-shell')?.classList.add('mobile-chat-open');
                } catch (err) {
                    console.error('Erreur ouverture discussion depuis Contacts :', err);
                    alert("Impossible d'ouvrir la discussion : " + (err?.message || 'vérifiez la console'));
                }
            });
        }

        // Ouvrir la bonne discussion depuis une notification navigateur ou Push.
        const openConversationFromNotification = async (conversationId) => {
            if (!conversationId) return;
            try {
                if (typeof ConversationsModule?.loadConversations === 'function') {
                    await ConversationsModule.loadConversations();
                }
                const conversation = ConversationsModule?.conversations?.find((item) => item.id === conversationId);
                if (!conversation) {
                    console.warn('Discussion de la notification introuvable ou inaccessible.');
                    return;
                }
                await this.openConversation(
                    conversationId,
                    conversation.is_group
                        ? { ...conversation, full_name: conversation.title || 'Groupe' }
                        : conversation.peer
                );
            } catch (err) {
                console.error('Ouverture depuis notification impossible :', err);
            }
        };

        document.addEventListener('pulsechat:open-conversation', (event) => {
            openConversationFromNotification(event.detail?.conversationId);
        });

        if ('serviceWorker' in navigator && !navigator.serviceWorker.__pulsechatMessageBound) {
            navigator.serviceWorker.__pulsechatMessageBound = true;
            navigator.serviceWorker.addEventListener('message', (event) => {
                if (event.data?.type === 'PULSECHAT_OPEN_CONVERSATION') {
                    openConversationFromNotification(event.data.conversationId);
                }
            });
        }

        // Déconnexion propre (la redirection est gérée par onAuthStateChange)
        document.getElementById('btn-logout')?.addEventListener('click', async () => {
            if (typeof PresenceModule !== 'undefined' && typeof PresenceModule.cleanup === 'function') {
                await PresenceModule.cleanup();
            }
            if (typeof ConversationsModule !== 'undefined' && typeof ConversationsModule.cleanup === 'function') {
                ConversationsModule.cleanup();
            }
            if (typeof MessagesModule !== 'undefined' && typeof MessagesModule.cleanup === 'function') {
                MessagesModule.cleanup();
            }
            await supabaseClient.auth.signOut();
        });

        // Ouverture modale profil personnel
        document.getElementById('btn-open-profile')?.addEventListener('click', () => {
            ProfileModule?.openEditModal?.();
        });
        document.getElementById('current-user-card')?.addEventListener('click', () => {
            ProfileModule?.openEditModal?.();
        });

        // Sauvegarde profil & upload avatar
        document.getElementById('profile-form')?.addEventListener('submit', (e) => {
            ProfileModule?.saveProfileChanges?.(e);
        });
        document.getElementById('avatar-file-input')?.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                ProfileModule?.handleAvatarUpload?.(e.target.files[0]);
            }
        });

        // Fermeture des modales
        document.querySelectorAll('.modal-close').forEach((btn) => {
            btn.addEventListener('click', () => {
                const modalId = btn.getAttribute('data-close');
                if (modalId) {
                    document.getElementById(modalId)?.classList.add('hidden');
                }
            });
        });
        document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) {
                    backdrop.classList.add('hidden');
                }
            });
        });

        // Onglets Barre Latérale
        document.querySelectorAll('.tab-btn').forEach((tab) => {
            tab.addEventListener('click', () => {
                const targetTab = tab.getAttribute('data-tab');
                if (targetTab === 'statuses') {
                    document.querySelectorAll('.tab-btn').forEach((button) => {
                        button.classList.toggle('active', button === tab);
                    });
                    StatusesPageModule?.openPage?.();
                    return;
                }
                StatusesPageModule?.closePage?.();
                this.switchSidebarTab(targetTab);
            });
        });

        // Bouton accueil "Rechercher une personne"
        document.getElementById('btn-welcome-search')?.addEventListener('click', () => {
            StatusesPageModule?.closePage?.();
            this.switchSidebarTab('directory');
            document.getElementById('user-search-input')?.focus();
        });

        // Bouton retour mobile (en-tête) + bouton retour matériel du téléphone
        document.getElementById('btn-back-mobile')?.addEventListener('click', () => {
            if (window.history.state && window.history.state.chatOpen) {
                window.history.back();
            } else {
                this.closeMobileChat();
            }
        });

        window.addEventListener('popstate', () => {
            this.closeMobileChat();
        });

        // Ouverture profil du correspondant actif
        document.getElementById('btn-view-peer-profile')?.addEventListener('click', () => {
            if (this.activePeer) ProfileModule?.openPeerProfileModal?.(this.activePeer);
        });
        document.getElementById('btn-peer-info')?.addEventListener('click', () => {
            if (this.activePeer) ProfileModule?.openPeerProfileModal?.(this.activePeer);
        });

        // Panneau unifié Émojis / GIF / Stickers
        window.PulseEmoji?.init();
        document.getElementById('btn-toggle-expressions')?.addEventListener('click', () => {
            document.getElementById('attachment-drawer')?.classList.add('hidden');
            document.getElementById('expression-picker')?.classList.toggle('hidden');
        });

        document.querySelectorAll('.expr-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                const target = tab.getAttribute('data-expr');
                document.querySelectorAll('.expr-tab').forEach((t) => t.classList.toggle('active', t === tab));
                document.querySelectorAll('.expr-panel').forEach((panel) => {
                    panel.classList.toggle('hidden', panel.id !== `expr-panel-${target}`);
                });
            });
        });

        // Tiroir pièces jointes (Galerie, Caméra, Document)
        document.getElementById('btn-toggle-attachments')?.addEventListener('click', () => {
            document.getElementById('expression-picker')?.classList.add('hidden');
            document.getElementById('attachment-drawer')?.classList.toggle('hidden');
        });

        // Fermer les tiroirs / panneaux lorsqu'on tape ou clique dans les messages
        document.getElementById('message-input')?.addEventListener('focus', () => {
            document.getElementById('attachment-drawer')?.classList.add('hidden');
            document.getElementById('expression-picker')?.classList.add('hidden');
        });
        document.getElementById('messages-container')?.addEventListener('click', () => {
            document.getElementById('attachment-drawer')?.classList.add('hidden');
            document.getElementById('expression-picker')?.classList.add('hidden');
        });

        // Amélioration : touche Échap pour fermer modales ou tiroirs ouverts
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const visibleModal = Array.from(document.querySelectorAll('.modal-backdrop')).find(
                (m) => !m.classList.contains('hidden')
            );
            if (visibleModal) {
                visibleModal.classList.add('hidden');
                return;
            }
            document.getElementById('attachment-drawer')?.classList.add('hidden');
            document.getElementById('expression-picker')?.classList.add('hidden');
        });

        // Mise à jour dynamique des statuts en ligne
        document.addEventListener('presence:updated', () => {
            UsersModule?.refreshPresenceIndicators?.();
            ConversationsModule?.renderConversationsList?.();
            this.updateActivePeerHeaderStatus();
        });

        // Détection perte / retour de connexion navigateur + resynchronisation au retour en ligne
        const connBanner = document.getElementById('connection-banner');
        if (connBanner) {
            window.addEventListener('offline', () => connBanner.classList.remove('hidden'));
            window.addEventListener('online', async () => {
                connBanner.textContent = 'Connexion rétablie. Synchronisation de vos messages…';
                connBanner.classList.remove('hidden');
                let synced = 0;
                if (window.PulseOffline) synced = await PulseOffline.flushOutbox();
                if (synced > 0 && MessagesModule?.activeConversationId) {
                    await MessagesModule.openConversationMessages(MessagesModule.activeConversationId);
                }
                if (typeof ConversationsModule !== 'undefined' && typeof ConversationsModule.loadConversations === 'function') {
                    await ConversationsModule.loadConversations();
                }
                UsersModule?.refreshPresenceIndicators?.();
                connBanner.classList.add('hidden');
            });
        }

        // Compteur visible qui défile pendant la lecture de tout élément <audio>
        const formatSec = (sec) => {
            if (!Number.isFinite(sec) || sec < 0) return '0:00';
            const total = Math.floor(sec);
            const m = Math.floor(total / 60);
            const s = total % 60;
            return `${m}:${String(s).padStart(2, '0')}`;
        };

        const attachAudioLiveCounter = (audioEl) => {
            if (!audioEl || audioEl.dataset.counterBound) return;
            audioEl.dataset.counterBound = '1';

            const counter = document.createElement('span');
            counter.className = 'audio-live-counter';
            counter.textContent = '0:00';
            audioEl.insertAdjacentElement('afterend', counter);

            const syncTime = () => {
                const durText = Number.isFinite(audioEl.duration) && audioEl.duration > 0
                    ? ` / ${formatSec(audioEl.duration)}`
                    : '';
                counter.textContent = `${formatSec(audioEl.currentTime)}${durText}`;
            };

            audioEl.addEventListener('loadedmetadata', syncTime);
            audioEl.addEventListener('timeupdate', syncTime);
            audioEl.addEventListener('ended', () => {
                counter.textContent = `0:00${Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? ` / ${formatSec(audioEl.duration)}` : ''}`;
            });
        };

        document.querySelectorAll('audio').forEach(attachAudioLiveCounter);
        const msgList = document.getElementById('messages-list');
        if (msgList) {
            new MutationObserver(() => {
                msgList.querySelectorAll('audio').forEach(attachAudioLiveCounter);
            }).observe(msgList, { childList: true, subtree: true });
        }
    },

    switchSidebarTab(tabName) {
        document.querySelectorAll('.tab-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
        });

        const panels = {
            conversations: document.getElementById('conversations-view'),
            groups: document.getElementById('groups-view'),
            directory: document.getElementById('users-view'),
            calls: document.getElementById('call-history-view')
        };
        if (!panels.conversations || !panels.groups || !panels.directory || !panels.calls) return;
        Object.entries(panels).forEach(([name, panel]) => panel.classList.toggle('hidden', name !== tabName));
        if (tabName === 'directory' && typeof UsersModule !== 'undefined' &&
            Array.isArray(UsersModule.cachedUsers) && UsersModule.cachedUsers.length === 0) {
            const q = document.getElementById('user-search-input')?.value.trim() || '';
            UsersModule.searchUsers(q);
        }
        if (tabName === 'calls') CallsModule?.loadHistory?.();
    },

    async startConversationWithUser(peerProfileOrId) {
        try {
            let peerProfile = peerProfileOrId;
            if (typeof peerProfileOrId === 'string') {
                peerProfile =
                    (typeof UsersModule !== 'undefined' && Array.isArray(UsersModule.cachedUsers)
                        ? UsersModule.cachedUsers.find((u) => u.id === peerProfileOrId)
                        : null) || {
                        id: peerProfileOrId,
                        full_name: 'Contact',
                        username: '',
                        avatar_url: null,
                        last_seen: null
                    };
            }

            if (!peerProfile || !peerProfile.id) return;

            let conversationId = null;

            const { data: rpcId, error: rpcError } = await supabaseClient.rpc(
                'get_or_create_direct_conversation',
                { target_user_id: peerProfile.id }
            );

            if (!rpcError && rpcId) {
                conversationId = rpcId;
            } else {
                // Amélioration : secours direct si la fonction RPC n'est pas encore créée côté Supabase
                const myId = this.currentUser?.id;
                if (!myId) throw rpcError || new Error('Session introuvable');

                const { data: myRows, error: myErr } = await supabaseClient
                    .from('conversation_members')
                    .select('conversation_id')
                    .eq('user_id', myId);
                if (myErr) throw myErr;

                const myConvIds = (myRows || []).map((r) => r.conversation_id);
                if (myConvIds.length > 0) {
                    const { data: shared } = await supabaseClient
                        .from('conversation_members')
                        .select('conversation_id')
                        .eq('user_id', peerProfile.id)
                        .in('conversation_id', myConvIds)
                        .limit(1);
                    if (shared && shared[0]) {
                        conversationId = shared[0].conversation_id;
                    }
                }

                if (!conversationId) {
                    const { data: createdConv, error: convErr } = await supabaseClient
                        .from('conversations')
                        .insert({ last_message_preview: 'Nouvelle conversation' })
                        .select('id')
                        .single();
                    if (convErr) throw convErr;

                    conversationId = createdConv.id;

                    const { error: partErr } = await supabaseClient
                        .from('conversation_members')
                        .insert([
                            { conversation_id: conversationId, user_id: myId },
                            { conversation_id: conversationId, user_id: peerProfile.id }
                        ]);
                    if (partErr) throw partErr;
                }
            }

            StatusesPageModule?.closePage?.();
            const searchInput = document.getElementById('user-search-input');
            if (searchInput) searchInput.value = '';
            document.getElementById('btn-clear-search')?.classList.add('hidden');
            this.switchSidebarTab('conversations');

            if (typeof ConversationsModule !== 'undefined' && typeof ConversationsModule.loadConversations === 'function') {
                await ConversationsModule.loadConversations();
            }
            await this.openConversation(conversationId, peerProfile);
        } catch (err) {
            console.error('Impossible de démarrer la conversation :', err);
            alert(`Impossible d'ouvrir la discussion : ${err?.message || 'erreur inconnue'}`);
        }
    },

    async openConversation(conversationId, peerProfile) {
        StatusesPageModule?.closePage?.();
        this.activePeer = peerProfile;
        const shell = document.getElementById('app-shell');
        const wasAlreadyOpen = shell ? shell.classList.contains('mobile-chat-open') : false;

        document.getElementById('chat-welcome')?.classList.add('hidden');
        document.getElementById('chat-active')?.classList.remove('hidden');
        shell?.classList.add('mobile-chat-open');

        if (!wasAlreadyOpen && window.innerWidth <= 768) {
            window.history.pushState({ chatOpen: true, conversationId }, '');
        }

        const isGroup = !!peerProfile?.is_group;
        const peerNameEl = document.getElementById('peer-fullname');
        if (peerNameEl) peerNameEl.textContent = peerProfile?.full_name || peerProfile?.username || (isGroup ? 'Groupe' : 'Contact');
        const statusDot = document.getElementById('peer-status-dot');
        const infoButton = document.getElementById('btn-peer-info');
        const groupSettingsButton = document.getElementById('btn-group-settings');
        const groupToolboxButton = document.getElementById('btn-group-toolbox');
        if (statusDot) statusDot.classList.toggle('hidden', isGroup);
        if (infoButton) infoButton.classList.toggle('hidden', isGroup);
        if (groupSettingsButton) groupSettingsButton.classList.toggle('hidden', !isGroup);
        if (groupToolboxButton) groupToolboxButton.classList.toggle('hidden', !isGroup);
        const statusText = document.getElementById('peer-status-text');
        if (isGroup) {
            AppUtils.renderAvatar(document.getElementById('peer-avatar'), document.getElementById('peer-initials'), peerProfile.group_avatar_url, peerProfile.full_name || 'Groupe');
            const initials = document.getElementById('peer-initials');
            if (!peerProfile.group_avatar_url && initials) { initials.textContent = '👥'; initials.classList.remove('hidden'); }
            if (statusText) statusText.textContent = peerProfile.group_deleted_at
                ? 'Groupe supprimé par son créateur'
                : ((peerProfile.members || []).length + 1) + ' membres';
        } else {
            if (typeof AppUtils !== 'undefined' && typeof AppUtils.renderAvatar === 'function') {
                AppUtils.renderAvatar(document.getElementById('peer-avatar'), document.getElementById('peer-initials'), peerProfile.avatar_url, peerProfile.full_name || 'Contact');
            }
            this.updateActivePeerHeaderStatus();
        }

        if (typeof ConversationsModule !== 'undefined' && typeof ConversationsModule.setActiveConversation === 'function') {
            ConversationsModule.setActiveConversation(conversationId);
        }
        CallsModule?.setActiveConversation?.(conversationId, peerProfile);
        window.ConversationPreferences?.applyForConversation?.(conversationId);
        window.PulseSpace?.setConversation?.(conversationId);

        if (typeof MessagesModule !== 'undefined' && typeof MessagesModule.openConversationMessages === 'function') {
            await MessagesModule.openConversationMessages(conversationId);
        }

        const composerInput = document.getElementById('message-input');
        const composerSend = document.getElementById('btn-send-message');
        const composerMic = document.getElementById('btn-record-audio');
        const groupUnavailable = isGroup && !!peerProfile.group_deleted_at;
        if (composerInput) { composerInput.disabled = groupUnavailable; composerInput.placeholder = groupUnavailable ? 'Ce groupe a été supprimé.' : 'Écrire un message…'; }
        if (composerSend) composerSend.disabled = groupUnavailable;
        if (composerMic) composerMic.disabled = groupUnavailable;
        document.getElementById('message-form')?.classList.toggle('group-deleted-form', groupUnavailable);

        if (window.innerWidth > 768) {
            document.getElementById('message-input')?.focus();
        }
    },

    updateActivePeerHeaderStatus() {
        if (!this.activePeer || this.activePeer.is_group) return;
        const isOnline = typeof PresenceModule !== 'undefined' && typeof PresenceModule.isOnline === 'function'
            ? PresenceModule.isOnline(this.activePeer.id)
            : false;
        const dotEl = document.getElementById('peer-status-dot');
        const textEl = document.getElementById('peer-status-text');

        if (dotEl) {
            dotEl.className = `status-dot ${isOnline ? 'status-online' : 'status-offline'}`;
            dotEl.classList.remove('hidden');
        }

        if (!textEl) return;

        if (typeof MessagesModule !== 'undefined' && MessagesModule.isPeerTyping) {
            textEl.textContent = 'En train d’écrire…';
            textEl.className = 'peer-status typing';
            return;
        }

        if (isOnline) {
            textEl.textContent = 'En ligne';
            textEl.className = 'peer-status online';
        } else if (typeof AppUtils !== 'undefined' && typeof AppUtils.formatLastSeen === 'function') {
            textEl.textContent = AppUtils.formatLastSeen(this.activePeer.last_seen);
            textEl.className = 'peer-status';
        } else {
            textEl.textContent = 'Hors ligne';
            textEl.className = 'peer-status';
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    AppController.init();
});