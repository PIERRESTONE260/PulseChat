/**
 * GESTION DE LA LISTE DES CONVERSATIONS PRIVÉES
 */

const ConversationsModule = {
    currentUserId: null,
    conversations: [], // Liste enrichie avec peerProfile et unreadCount
    activeConversationId: null,
    realtimeChannel: null,
    typingByConversation: new Map(),
    typingTimers: new Map(),
    searchQuery: '',
    _searchBound: false,
    showArchived: false,

    async init(userId) {
        this.currentUserId = userId;
        this.bindConversationSearch();
        await this.loadConversations();
        this.subscribeToConversationUpdates();
    },

    bindConversationSearch() {
        if (this._searchBound) return;
        const input = document.getElementById('conversation-search-input');
        if (!input) return;
        this._searchBound = true;
        document.getElementById('btn-toggle-archived')?.addEventListener('click', (event) => {
            this.showArchived = !this.showArchived;
            event.currentTarget.classList.toggle('active', this.showArchived);
            event.currentTarget.setAttribute('aria-pressed', String(this.showArchived));
            this.renderConversationsList();
            this.renderGroupList();
        });
        input.addEventListener('input', () => {
            this.searchQuery = input.value.trim().toLocaleLowerCase('fr');
            this.renderConversationsList();
        });
    },

    async loadConversations() {
        const loadingEl = document.getElementById('conversations-loading');
        const emptyEl = document.getElementById('conversations-empty');
        const listEl = document.getElementById('conversations-list');

        if (this.conversations.length === 0) {
            loadingEl.classList.remove('hidden');
        }

        if (!navigator.onLine && window.PulseOffline) {
            this.conversations = await PulseOffline.getConversations(this.currentUserId);
            loadingEl.classList.add('hidden');
            emptyEl.classList.toggle('hidden', this.conversations.length > 0);
            this.renderConversationsList();
            this.renderGroupList();
            return;
        }

        try {
            // 1. Récupérer les participations de l'utilisateur courant
            const { data: myMemberships, error: memError } = await supabaseClient
                .from('conversation_members')
                .select('conversation_id, last_read_at, role, is_pinned, is_archived')
                .eq('user_id', this.currentUserId);

            if (memError) throw memError;

            if (!myMemberships || myMemberships.length === 0) {
                this.conversations = [];
                loadingEl.classList.add('hidden');
                emptyEl.classList.remove('hidden');
                listEl.innerHTML = '';
                return;
            }

            const convIds = myMemberships.map((m) => m.conversation_id);

            // 2. Récupérer les conversations triées par dernière activité
            const { data: convData, error: convError } = await supabaseClient
                .from('conversations')
                .select('*')
                .in('id', convIds)
                .order('last_message_at', { ascending: false });

            if (convError) throw convError;

            // 3. Récupérer les interlocuteurs de ces conversations
            const { data: allMembers, error: peersError } = await supabaseClient
                .from('conversation_members')
                .select(`
                    conversation_id,
                    user_id,
                    role,
                    profiles:user_id (id, username, full_name, avatar_url, bio, last_seen, created_at)
                `)
                .in('conversation_id', convIds)
                .neq('user_id', this.currentUserId);

            if (peersError) throw peersError;

            // 4. Compter les messages non lus selon le dernier passage de CHAQUE membre.
            // Ne pas se fier uniquement à messages.is_read : ce champ historique est partagé
            // entre tous les participants et peut donc effacer le badge d'un autre appareil.
            const membershipByConversation = new Map(
                (myMemberships || []).map((membership) => [
                    membership.conversation_id,
                    membership.last_read_at ? new Date(membership.last_read_at).getTime() : 0
                ])
            );

            const { data: unreadMessages, error: unreadError } = await supabaseClient
                .from('messages')
                .select('conversation_id, sender_id, created_at')
                .in('conversation_id', convIds)
                .neq('sender_id', this.currentUserId);

            if (unreadError) throw unreadError;

            const unreadMap = {};
            (unreadMessages || []).forEach((msg) => {
                const lastReadAt = membershipByConversation.get(msg.conversation_id) || 0;
                const createdAt = new Date(msg.created_at).getTime();
                if (Number.isFinite(createdAt) && createdAt > lastReadAt) {
                    unreadMap[msg.conversation_id] = (unreadMap[msg.conversation_id] || 0) + 1;
                }
            });

            const membersByConvId = {};
            (allMembers || []).forEach((row) => {
                if (!membersByConvId[row.conversation_id]) membersByConvId[row.conversation_id] = [];
                if (row.profiles) membersByConvId[row.conversation_id].push({ ...row.profiles, role: row.role });
            });

            this.conversations = (convData || []).map((conv) => {
                const members = membersByConvId[conv.id] || [];
                return {
                    ...conv,
                    myRole: myMemberships.find((m) => m.conversation_id === conv.id)?.role || 'member',
                    is_pinned: !!myMemberships.find((m) => m.conversation_id === conv.id)?.is_pinned,
                    is_archived: !!myMemberships.find((m) => m.conversation_id === conv.id)?.is_archived,
                    members,
                    peer: conv.is_group ? null : (members[0] || null),
                    unreadCount: unreadMap[conv.id] || 0
                };
            }).filter((c) => c.is_group || c.peer !== null);

            if (window.PulseOffline) await PulseOffline.cacheConversations(this.currentUserId, this.conversations);
            loadingEl.classList.add('hidden');
            emptyEl.classList.toggle('hidden', this.conversations.length > 0);
            this.renderConversationsList();
            this.renderGroupList();
        } catch (err) {
            console.warn('Chargement des conversations indisponible, utilisation du cache local :', err);
            if (window.PulseOffline) {
                this.conversations = await PulseOffline.getConversations(this.currentUserId);
                emptyEl.classList.toggle('hidden', this.conversations.length > 0);
                this.renderConversationsList();
                this.renderGroupList();
            }
            loadingEl.classList.add('hidden');
        }
    },

    renderConversationsList() {
        const listEl = document.getElementById('conversations-list');
        const emptyEl = document.getElementById('conversations-empty');
        listEl.innerHTML = '';

        if (this.conversations.length === 0) {
            emptyEl.classList.remove('hidden');
            return;
        }
        emptyEl.classList.add('hidden');

        const archivedCount = this.conversations.filter((conv) => conv.is_archived).length;
        const archivedCountEl = document.getElementById('archived-conversation-count');
        if (archivedCountEl) archivedCountEl.textContent = String(archivedCount);
        const query = this.searchQuery;
        const visibleConversations = this.conversations.filter((conv) => this.showArchived ? conv.is_archived : !conv.is_archived);
        const filteredConversations = (query
            ? visibleConversations.filter((conv) => {
                const name = conv.is_group ? (conv.title || 'Groupe') : (conv.peer?.full_name || 'Contact');
                const username = conv.peer?.username || '';
                const preview = conv.last_message_preview || '';
                return `${name} ${username} ${preview}`.toLocaleLowerCase('fr').includes(query);
            })
            : visibleConversations).sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));

        if (filteredConversations.length === 0) {
            const emptyItem = document.createElement('li');
            emptyItem.className = 'panel-state conversations-no-results';
            emptyItem.textContent = this.showArchived ? 'Aucune discussion archivée.' : (query ? 'Aucune discussion ne correspond à votre recherche.' : 'Aucune discussion.');
            listEl.appendChild(emptyItem);
            return;
        }

        filteredConversations.forEach((conv) => {
            const peer = conv.peer;
            const isGroup = !!conv.is_group;
            const isOnline = !isGroup && peer ? PresenceModule.isOnline(peer.id) : false;
            const isActive = conv.id === this.activeConversationId;
            const isPeerTyping = !isGroup && this.typingByConversation.has(conv.id);
            const preview = isPeerTyping ? 'En train d’écrire…' : (conv.group_deleted_at ? 'Groupe supprimé par son créateur' : (conv.last_message_preview || (isGroup ? 'Groupe créé' : 'Nouvelle conversation')));
            const timeLabel = AppUtils.formatConversationTime(conv.last_message_at);
            const displayName = isGroup ? (conv.title || 'Groupe') : (peer?.full_name || 'Contact');
            const li = document.createElement('li');
            li.className = `list-item ${isActive ? 'active' : ''}`;
            li.dataset.conversationId = conv.id;
            li.innerHTML = `
                <div class="avatar-wrapper">
                    <div class="avatar-initials avatar-md">${isGroup ? '👥' : AppUtils.getInitials(displayName)}</div>
                    ${isGroup && conv.group_avatar_url ? `<img src="${UsersModule.escapeHtml(conv.group_avatar_url)}" alt="" class="avatar-img avatar-md" onerror="this.remove()">` : ''}
                    ${!isGroup && peer?.avatar_url ? `<img src="${UsersModule.escapeHtml(peer.avatar_url)}" alt="" class="avatar-img avatar-md" onerror="this.remove()">` : ''}
                    ${!isGroup && peer ? `<span class="status-dot ${isOnline ? 'status-online' : 'status-offline'}" data-presence-dot="${peer.id}"></span>` : ''}
                </div>
                <div class="item-content">
                    <div class="item-top-row">
                        <span class="item-title">${UsersModule.escapeHtml(displayName)}</span>
                        <time class="item-time" datetime="${UsersModule.escapeHtml(conv.last_message_at || '')}">${timeLabel}</time>
                    </div>
                    <div class="item-bottom-row"><span class="item-subtitle">${UsersModule.escapeHtml(isGroup ? (conv.members.length + 1) + ' membres · ' + preview : preview)}</span>${conv.unreadCount > 0 ? `<span class="unread-badge">${conv.unreadCount > 99 ? "99+" : conv.unreadCount}</span>` : ''}</div>
                    <div class="conversation-row-actions">
                        <button type="button" class="conversation-mini-action" data-conversation-action="pin" aria-label="${conv.is_pinned ? 'Désépingler' : 'Épingler'}" title="${conv.is_pinned ? 'Désépingler' : 'Épingler'}"><svg class="conversation-pin-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5-4 1-4 4-1 5-2-2-4 4"/><path d="m8 8 8 8"/></svg></button>
                        <button type="button" class="conversation-mini-action" data-conversation-action="archive" aria-label="${conv.is_archived ? 'Désarchiver' : 'Archiver'}" title="${conv.is_archived ? 'Désarchiver' : 'Archiver'}">${conv.is_archived ? '↩' : '▣'}</button>
                    </div>
                </div>
            `;
            if (isGroup && conv.group_deleted_at) {
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'btn-secondary-sm group-remove-deleted';
                removeBtn.textContent = 'Supprimer de mes discussions';
                removeBtn.addEventListener('click', (event) => {
                    event.stopPropagation();
                    this.removeDeletedGroupForMe(conv);
                });
                li.appendChild(removeBtn);
            }
            li.querySelectorAll('[data-conversation-action]').forEach((button) => {
                button.addEventListener('click', (event) => {
                    event.stopPropagation();
                    const action = button.dataset.conversationAction;
                    this.updateConversationPreference(conv.id, action === 'pin' ? { is_pinned: !conv.is_pinned } : { is_archived: !conv.is_archived });
                });
            });
            li.addEventListener('click', () => AppController.openConversation(conv.id, isGroup ? { ...conv, id: conv.id, is_group: true, full_name: displayName, members: conv.members } : peer));
            listEl.appendChild(li);
        });
    },

    renderGroupList() {
        const listEl = document.getElementById('groups-list');
        const emptyEl = document.getElementById('groups-empty');
        if (!listEl || !emptyEl) return;
        const groups = this.conversations.filter((conv) => !!conv.is_group);
        listEl.innerHTML = '';
        emptyEl.classList.toggle('hidden', groups.length > 0);
        groups.forEach((conv) => {
            const displayName = conv.title || 'Groupe';
            const li = document.createElement('li');
            li.className = 'list-item' + (conv.id === this.activeConversationId ? ' active' : '');
            li.dataset.conversationId = conv.id;
            const preview = conv.group_deleted_at ? 'Groupe supprimé par son créateur' : (conv.last_message_preview || 'Groupe créé');
            const timeLabel = AppUtils.formatConversationTime(conv.last_message_at);
            li.innerHTML = '<div class="avatar-wrapper"><div class="avatar-initials avatar-md">👥</div>' + (conv.group_avatar_url ? '<img src="' + UsersModule.escapeHtml(conv.group_avatar_url) + '" alt="" class="avatar-img avatar-md" onerror="this.remove()">' : '') + '</div>' +
                '<div class="item-content"><div class="item-top-row"><span class="item-title">' + UsersModule.escapeHtml(displayName) + '</span><span class="item-time">' + timeLabel + '</span></div>' +
                '<div class="item-bottom-row"><span class="item-subtitle">' + (conv.members.length + 1) + ' membres · ' + UsersModule.escapeHtml(preview) + '</span>' +
                (conv.unreadCount > 0 ? '<span class="unread-badge">' + (conv.unreadCount > 99 ? '99+' : conv.unreadCount) + '</span>' : '') + '</div></div>';
            if (conv.group_deleted_at) {
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'btn-secondary-sm group-remove-deleted';
                removeBtn.textContent = 'Supprimer de mes discussions';
                removeBtn.addEventListener('click', (event) => {
                    event.stopPropagation();
                    this.removeDeletedGroupForMe(conv);
                });
                li.appendChild(removeBtn);
            }
            li.addEventListener('click', () => AppController.openConversation(conv.id, { ...conv, id: conv.id, is_group: true, full_name: displayName, members: conv.members }));
            listEl.appendChild(li);
        });
    },
    async updateConversationPreference(conversationId, changes) {
        try {
            const { error } = await supabaseClient
                .from('conversation_members')
                .update(changes)
                .eq('conversation_id', conversationId)
                .eq('user_id', this.currentUserId);
            if (error) throw error;
            const conversation = this.conversations.find((item) => item.id === conversationId);
            if (conversation) Object.assign(conversation, changes);
            this.renderConversationsList();
            this.renderGroupList();
        } catch (error) {
            console.error('Erreur de mise à jour de la discussion :', error);
            alert('Impossible de modifier cette discussion. Réessayez.');
        }
    },

    async removeDeletedGroupForMe(conv) {
        if (!conv?.is_group || !conv.group_deleted_at) return;
        const name = conv.title || 'ce groupe';
        if (!confirm('Retirer définitivement « ' + name + ' » de votre liste de discussions ? Cette action ne supprimera le groupe que pour vous.')) return;
        try {
            const { error } = await supabaseClient
                .from('conversation_members')
                .delete()
                .eq('conversation_id', conv.id)
                .eq('user_id', this.currentUserId);
            if (error) throw error;
            if (this.activeConversationId === conv.id) AppController.closeMobileChat();
            await this.loadConversations();
        } catch (err) {
            console.error('Erreur suppression locale du groupe :', err);
            alert('Impossible de retirer ce groupe : ' + (err.message || 'erreur Supabase'));
        }
    },

    setTypingState(conversationId, senderId, isTyping) {
        if (!conversationId || !senderId) return;
        clearTimeout(this.typingTimers.get(conversationId));
        if (isTyping) {
            this.typingByConversation.set(conversationId, senderId);
            const timer = setTimeout(() => {
                if (this.typingByConversation.get(conversationId) === senderId) {
                    this.typingByConversation.delete(conversationId);
                    this.renderConversationsList();
                }
                this.typingTimers.delete(conversationId);
            }, 2800);
            this.typingTimers.set(conversationId, timer);
        } else if (this.typingByConversation.get(conversationId) === senderId) {
            this.typingByConversation.delete(conversationId);
            this.typingTimers.delete(conversationId);
        }
        this.renderConversationsList();
    },

    setActiveConversation(conversationId) {
        this.activeConversationId = conversationId;
        const target = this.conversations.find((c) => c.id === conversationId);
        if (target) {
            target.unreadCount = 0;
        }
        this.renderConversationsList();
        this.renderGroupList();
    },

    subscribeToConversationUpdates() {
        // Écoute les mises à jour de la table conversations et les nouveaux messages entrants
        this.realtimeChannel = supabaseClient
            .channel('sidebar-conversations-sync', { config: { private: true } })
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'conversations' },
                () => {
                    this.loadConversations();
                }
            )
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'messages' },
                () => {
                    this.loadConversations();
                }
            )
            .subscribe();
    },

    cleanup() {
        if (this.realtimeChannel) {
            supabaseClient.removeChannel(this.realtimeChannel);
            this.realtimeChannel = null;
        }
    }
};