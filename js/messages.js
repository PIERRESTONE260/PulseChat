/**
 * Scrubbing tactile/pointeur d'une waveform audio.
 * Le geste est capturé uniquement sur la piste, sans désactiver le scroll du chat ailleurs.
 */
function attachWaveformScrubbing(audioEl, trackEl, options = {}) {
    if (!audioEl || !trackEl || trackEl.dataset.scrubBound === 'true') return () => {};
    trackEl.dataset.scrubBound = 'true';

    const getDuration = () => Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 0;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const throttleMs = Math.max(60, Number(options.throttleMs) || 100);
    let pointerId = null;
    let isScrubbing = false;
    let wasPlaying = false;
    let previewTime = 0;
    let lastSeekAt = 0;
    let seekTimer = 0;

    const timeFromEvent = (event) => {
        const duration = getDuration();
        const rect = trackEl.getBoundingClientRect();
        if (!duration || !rect.width) return null;
        const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
        return ratio * duration;
    };

    const seekAudio = (time, exact = false) => {
        const duration = getDuration();
        if (!duration) return;
        const target = clamp(time, 0, duration);
        try {
            if (!exact && typeof audioEl.fastSeek === 'function') audioEl.fastSeek(target);
            else audioEl.currentTime = target;
        } catch (error) {
            // Certains flux refusent fastSeek : currentTime reste le fallback.
            try { audioEl.currentTime = target; } catch (_) {}
        }
    };

    const renderPreview = (time) => {
        previewTime = time;
        options.onPreview?.(time, getDuration());
    };

    const scheduleSeek = (time) => {
        const now = performance.now();
        const elapsed = now - lastSeekAt;
        if (elapsed >= throttleMs) {
            lastSeekAt = now;
            seekAudio(time, false);
        } else {
            clearTimeout(seekTimer);
            seekTimer = window.setTimeout(() => {
                if (!isScrubbing) return;
                lastSeekAt = performance.now();
                seekAudio(previewTime, false);
            }, throttleMs - elapsed);
        }
    };

    const begin = (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (pointerId !== null || !getDuration()) return;
        const target = timeFromEvent(event);
        if (target === null) return;
        pointerId = event.pointerId;
        isScrubbing = true;
        wasPlaying = !audioEl.paused && !audioEl.ended;
        lastSeekAt = 0;
        clearTimeout(seekTimer);
        try { trackEl.setPointerCapture(event.pointerId); } catch (_) {}
        event.preventDefault();
        options.onScrubStart?.();
        if (wasPlaying) audioEl.pause();
        renderPreview(target);
        scheduleSeek(target);
    };

    const move = (event) => {
        if (!isScrubbing || event.pointerId !== pointerId) return;
        const target = timeFromEvent(event);
        if (target === null) return;
        event.preventDefault();
        renderPreview(target);
        scheduleSeek(target);
    };

    const finish = async (event, cancelled = false) => {
        if (!isScrubbing || event.pointerId !== pointerId) return;
        const target = timeFromEvent(event);
        if (target !== null) renderPreview(target);
        const finalTime = previewTime;
        clearTimeout(seekTimer);
        isScrubbing = false;
        const capturedId = pointerId;
        pointerId = null;
        seekAudio(finalTime, true);
        options.onCommit?.(finalTime, getDuration(), { cancelled });
        options.onScrubEnd?.();
        try {
            if (trackEl.hasPointerCapture?.(capturedId)) trackEl.releasePointerCapture(capturedId);
        } catch (_) {}
        if (wasPlaying) {
            try {
                await audioEl.play();
                options.onResume?.();
            } catch (error) {
                options.onPlayError?.(error);
            }
        }
        wasPlaying = false;
    };

    const onDown = (event) => begin(event);
    const onMove = (event) => move(event);
    const onUp = (event) => { void finish(event, false); };
    const onCancel = (event) => { void finish(event, true); };
    const supportsPointer = typeof window !== 'undefined' && 'PointerEvent' in window;

    // Modern browsers (Android Chrome, Samsung Internet, iOS/iPadOS Safari, Edge, Firefox).
    if (supportsPointer) {
        trackEl.addEventListener('pointerdown', onDown);
        trackEl.addEventListener('pointermove', onMove);
        trackEl.addEventListener('pointerup', onUp);
        trackEl.addEventListener('pointercancel', onCancel);
        trackEl.addEventListener('lostpointercapture', onCancel);
    } else {
        // Fallback for older mobile browsers: keep tracking on document when the finger leaves the bar.
        let activeTouchId = null;
        const touchPoint = (touch) => touch ? ({ clientX: touch.clientX, clientY: touch.clientY, pointerId: 'touch-fallback', pointerType: 'touch', button: 0, preventDefault: () => {} }) : null;
        const findTouch = (list, id) => Array.from(list || []).find((touch) => touch.identifier === id);
        const onTouchStart = (event) => {
            if (activeTouchId !== null || !event.changedTouches.length) return;
            const touch = event.changedTouches[0];
            activeTouchId = touch.identifier;
            begin(touchPoint(touch));
            if (isScrubbing) event.preventDefault();
        };
        const onTouchMove = (event) => {
            if (activeTouchId === null) return;
            const touch = findTouch(event.touches, activeTouchId);
            if (touch && isScrubbing) {
                move(touchPoint(touch));
                event.preventDefault();
            }
        };
        const onTouchEnd = (event) => {
            if (activeTouchId === null) return;
            const touch = findTouch(event.changedTouches, activeTouchId);
            if (!touch) return;
            const point = touchPoint(touch);
            activeTouchId = null;
            void finish(point, false);
        };
        const onTouchCancel = (event) => {
            if (activeTouchId === null) return;
            const touch = findTouch(event.changedTouches, activeTouchId);
            if (!touch) return;
            activeTouchId = null;
            void finish(touchPoint(touch), true);
        };
        const mousePoint = (event) => ({ clientX: event.clientX, clientY: event.clientY, pointerId: 'mouse-fallback', pointerType: 'mouse', button: event.button, preventDefault: () => event.preventDefault() });
        const onMouseDown = (event) => begin(mousePoint(event));
        const onMouseMove = (event) => move(mousePoint(event));
        const onMouseUp = (event) => { void finish(mousePoint(event), false); };

        trackEl.addEventListener('touchstart', onTouchStart, { passive: false });
        document.addEventListener('touchmove', onTouchMove, { passive: false });
        document.addEventListener('touchend', onTouchEnd, { passive: false });
        document.addEventListener('touchcancel', onTouchCancel, { passive: false });
        trackEl.addEventListener('mousedown', onMouseDown);
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        var removeLegacyListeners = () => {
            trackEl.removeEventListener('touchstart', onTouchStart);
            document.removeEventListener('touchmove', onTouchMove);
            document.removeEventListener('touchend', onTouchEnd);
            document.removeEventListener('touchcancel', onTouchCancel);
            trackEl.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }

    return () => {
        clearTimeout(seekTimer);
        if (supportsPointer) {
            trackEl.removeEventListener('pointerdown', onDown);
            trackEl.removeEventListener('pointermove', onMove);
            trackEl.removeEventListener('pointerup', onUp);
            trackEl.removeEventListener('pointercancel', onCancel);
            trackEl.removeEventListener('lostpointercapture', onCancel);
        } else if (typeof removeLegacyListeners === 'function') {
            removeLegacyListeners();
        }
        delete trackEl.dataset.scrubBound;
    };
}

/**
 * GESTION DES MESSAGES EN TEMPS RÉEL V2.2
 * (Texte, Audio, Photo, Vidéo, Document, Sticker, GIF, Citation, Édition, Suppression,
 *  Favoris, Brouillons par conversation, Bouton Descendre en bas, Copie rapide,
 *  Réactions rapides par émojis, Recherche dans la conversation, Transfert de message,
 *  Lecteur audio amélioré & "En train d'écrire...")
 */

const MessagesModule = {
    currentUserId: null,
    incomingNotificationsChannel: null,
    notificationAudioContext: null,
    notificationAudioUnlocked: false,

    unlockNotificationAudio() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        try {
            if (!this.notificationAudioContext) this.notificationAudioContext = new AudioContextClass();
            if (this.notificationAudioContext.state === 'suspended') this.notificationAudioContext.resume();
            this.notificationAudioUnlocked = true;
        } catch (err) {
            console.warn('Audio notifications indisponible :', err);
        }
    },

    notificationSoundPresets: [
        { id: 'classic', name: '1. Classique', notes: [880, 660], wave: 'sine', gap: 0.17 },
        { id: 'soft', name: '2. Doux', notes: [523, 659], wave: 'sine', gap: 0.22 },
        { id: 'digital', name: '3. Digital', notes: [1047, 784, 1047], wave: 'square', gap: 0.09 },
        { id: 'bell', name: '4. Clochette', notes: [784, 988, 1175], wave: 'sine', gap: 0.13 },
        { id: 'drop', name: '5. Goutte', notes: [988, 740, 587], wave: 'triangle', gap: 0.12 },
        { id: 'bright', name: '6. Lumineux', notes: [659, 831, 988], wave: 'triangle', gap: 0.15 },
        { id: 'double', name: '7. Double appel', notes: [740, 740, 587, 587], wave: 'sine', gap: 0.11 },
        { id: 'marimba', name: '8. Marimba', notes: [587, 784, 880], wave: 'triangle', gap: 0.18 },
        { id: 'pulse', name: '9. Pulse', notes: [440, 660, 880], wave: 'sawtooth', gap: 0.12 },
        { id: 'calm', name: '10. Élégant', notes: [698, 880, 698], wave: 'sine', gap: 0.2 }
    ],

    playNotificationSound(soundId) {
        const preset = this.notificationSoundPresets.find((item) => item.id === soundId) || this.notificationSoundPresets[0];
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return false;
        try {
            if (!this.notificationAudioContext) this.notificationAudioContext = new AudioContextClass();
            const ctx = this.notificationAudioContext;
            const play = () => {
                const startAt = ctx.currentTime + 0.025;
                preset.notes.forEach((frequency, index) => {
                    const start = startAt + index * preset.gap;
                    const oscillator = ctx.createOscillator();
                    const gain = ctx.createGain();
                    oscillator.type = preset.wave;
                    oscillator.frequency.setValueAtTime(frequency, start);
                    gain.gain.setValueAtTime(0.0001, start);
                    gain.gain.exponentialRampToValueAtTime(0.10, start + 0.018);
                    gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(preset.gap * 0.82, 0.22));
                    oscillator.connect(gain);
                    gain.connect(ctx.destination);
                    oscillator.start(start);
                    oscillator.stop(start + Math.min(preset.gap * 0.85, 0.24));
                });
            };
            if (ctx.state === 'suspended') {
                ctx.resume().then(play).catch((err) => console.warn('Audio notification bloqué :', err));
            } else {
                play();
            }
            return true;
        } catch (err) {
            console.warn('Lecture du son de notification impossible :', err);
            return false;
        }
    },

    playIncomingMessageSound() {
        const prefs = typeof SettingsModule !== 'undefined' ? SettingsModule.notificationPrefs : null;
        if (prefs && (!prefs.enabled || !prefs.sound)) return;
        const soundId = prefs?.soundId || 'classic';
        this.playNotificationSound(soundId);
    },

    showIncomingBrowserNotification(message, conversation) {
        const prefs = typeof SettingsModule !== 'undefined' ? SettingsModule.notificationPrefs : null;
        if (prefs && (!prefs.enabled || !prefs.browser)) return;
        if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
        const sender = conversation?.peer?.full_name || 'Nouveau message';
        const body = message.type === 'text'
            ? (message.content || 'Vous avez reçu un message.')
            : message.type === 'audio' ? 'Message vocal'
                : message.type === 'image' ? 'Photo reçue'
                    : message.type === 'video' ? 'Vidéo reçue'
                        : message.type === 'file' ? 'Document reçu'
                            : 'Vous avez reçu un média.';
        try {
            const notification = new Notification(sender, { body, icon: './assets/icons/icon-192.png', tag: `pulsechat-${message.conversation_id}` });
            notification.onclick = () => {
                window.focus();
                notification.close();
                document.dispatchEvent(new CustomEvent('pulsechat:open-conversation', { detail: { conversationId: message.conversation_id } }));
            };
        } catch (err) {
            console.warn('Notification navigateur impossible :', err);
        }
    },

    handleTaskNotification(notification) {
        if (!notification || !['group_task','group_task_due'].includes(notification.category)) return;
        const prefs = typeof SettingsModule !== 'undefined' ? SettingsModule.notificationPrefs : null;
        if (prefs && !prefs.enabled) return;
        const title = String(notification.title || 'Notification PulseChat');
        const body = String(notification.body || '').slice(0, 220);
        let toast = document.getElementById('pulsechat-task-notification');
        if (!toast) {
            toast = document.createElement('button');
            toast.type = 'button';
            toast.id = 'pulsechat-task-notification';
            toast.className = 'pulsechat-task-notification hidden';
            toast.setAttribute('aria-live', 'polite');
            document.body.append(toast);
        }
        toast.innerHTML = '';
        const heading = document.createElement('strong');
        heading.textContent = title;
        const detail = document.createElement('span');
        detail.textContent = body;
        toast.append(heading, detail);
        toast.classList.remove('hidden');
        clearTimeout(this.taskNotificationTimer);
        this.taskNotificationTimer = setTimeout(() => toast.classList.add('hidden'), 6500);
        toast.onclick = () => {
            toast.classList.add('hidden');
            const conversationId = notification.data?.conversation_id;
            if (conversationId) document.dispatchEvent(new CustomEvent('pulsechat:open-conversation', { detail: { conversationId } }));
        };
        if (!document.hidden && (!prefs || prefs.sound)) this.playNotificationSound(prefs?.soundId || 'classic');
        if (document.hidden && (!prefs || prefs.browser) && 'Notification' in window && Notification.permission === 'granted') {
            try {
                const browserNotification = new Notification(title, {
                    body, icon: './assets/icons/icon-192.png',
                    tag: 'pulsechat-task-' + (notification.data?.task_id || notification.id)
                });
                browserNotification.onclick = () => {
                    window.focus();
                    browserNotification.close();
                    const conversationId = notification.data?.conversation_id;
                    if (conversationId) document.dispatchEvent(new CustomEvent('pulsechat:open-conversation', { detail: { conversationId } }));
                };
            } catch (error) { console.warn('Notification de tâche impossible :', error); }
        }
    },

    subscribeToTypingInbox() {
        if (this.typingInboxChannel) supabaseClient.removeChannel(this.typingInboxChannel);
        this.typingInboxChannel = supabaseClient
            .channel(`typing-inbox-${this.currentUserId}`, { config: { private: true } })
            .on('broadcast', { event: 'typing' }, ({ payload }) => this.handleTypingInboxEvent(payload))
            .subscribe((status, err) => {
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    console.warn('Boîte de réception de saisie indisponible :', status, err);
                }
            });
    },

    async ensureTypingPeerChannel(peerId) {
        if (!peerId) {
            if (this.typingPeerChannel) await supabaseClient.removeChannel(this.typingPeerChannel);
            this.typingPeerChannel = null;
            this.typingPeerId = null;
            return;
        }
        if (this.typingPeerId === peerId && this.typingPeerChannel) return;
        if (this.typingPeerChannel) await supabaseClient.removeChannel(this.typingPeerChannel);
        this.typingPeerChannel = null;
        this.typingPeerId = peerId;
        const channel = supabaseClient.channel(`typing-inbox-${peerId}`, { config: { private: true } });
        this.typingPeerChannel = channel;
        await new Promise((resolve) => channel.subscribe((status, err) => {
            if (status === 'SUBSCRIBED') resolve();
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                console.warn('Canal de saisie du destinataire indisponible :', status, err);
                resolve();
            }
        }));
    },

    handleTypingInboxEvent(payload) {
        if (!payload || payload.user_id === this.currentUserId || !payload.conversation_id) return;
        ConversationsModule?.setTypingState?.(payload.conversation_id, payload.user_id, Boolean(payload.is_typing));
        if (this.activeConversationId === payload.conversation_id && AppController.activePeer?.id === payload.user_id) {
            this.isPeerTyping = Boolean(payload.is_typing);
            clearTimeout(this.peerTypingTimeout);
            if (this.isPeerTyping) {
                this.peerTypingTimeout = setTimeout(() => {
                    this.isPeerTyping = false;
                    AppController.updateActivePeerHeaderStatus();
                }, 2600);
            }
            AppController.updateActivePeerHeaderStatus();
        }
    },

    subscribeToIncomingNotifications() {
        if (this.incomingNotificationsChannel) {
            supabaseClient.removeChannel(this.incomingNotificationsChannel);
        }
        this.incomingNotificationsChannel = supabaseClient
            .channel(`incoming-notifications-${this.currentUserId}`, { config: { private: true } })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
                const message = payload.new;
                if (!message || message.sender_id === this.currentUserId) return;
                // Refresh the sidebar immediately so unread badges and previews update
                // even when the recipient is no longer inside the conversation.
                ConversationsModule?.loadConversations?.().catch((error) => {
                    console.warn('Actualisation de la liste des discussions impossible :', error);
                });
                const conversation = ConversationsModule.conversations.find((item) => item.id === message.conversation_id);
                if (!conversation) return;
                const isViewingConversation = this.activeConversationId === message.conversation_id && !document.hidden;
                if (!isViewingConversation) {
                    this.playIncomingMessageSound();
                    this.showIncomingBrowserNotification(message, conversation);
                }
            })
            .on('postgres_changes', {
                event: 'INSERT', schema: 'public', table: 'notifications',
                filter: `user_id=eq.${this.currentUserId}`
            }, (payload) => {
                NotificationsModule?.onIncoming?.(payload.new);
                this.handleTaskNotification(payload.new);
            })
            .subscribe();
    },

    activeConversationId: null,
    messagesChannel: null,
    typingInboxChannel: null,
    typingPeerChannel: null,
    typingPeerId: null,
    messages: [],
    readReceipts: {},
    privacyPrefs: { read_receipts_enabled: true },
    privacyPrefsReady: Promise.resolve(),
    pageSize: 40,
    hasMoreOlder: false,
    isSending: false,
    lastRenderedDate: null,
    replyTargetMessage: null,
    forwardTargetMessage: null,
    typingTimeout: null,
    peerTypingTimeout: null,
    isPeerTyping: false,
    unreadWhileScrolled: 0,
    drafts: JSON.parse(localStorage.getItem('pulsechat_drafts_v22') || '{}'),
    quickReactions: ['👍', '❤️', '😂', '😮', '😢', '🙏'],
    searchMatches: [],
    searchMatchIndex: -1,

    async loadPrivacySettings() {
        try {
            const { data, error } = await supabaseClient
                .from('user_privacy_settings')
                .select('read_receipts_enabled')
                .eq('user_id', this.currentUserId)
                .maybeSingle();
            if (error) throw error;
            if (data) this.privacyPrefs = { ...this.privacyPrefs, ...data };
        } catch (error) {
            console.warn('Préférence de confirmation de lecture indisponible, valeur par défaut utilisée :', error.message);
        }
    },

    applyPrivacySettings(settings = {}) {
        this.privacyPrefs = { ...this.privacyPrefs, ...settings };
    },

    init(userId) {
        this.currentUserId = userId;
        NotificationsModule?.init?.(userId);
        this.privacyPrefsReady = this.loadPrivacySettings();
        document.addEventListener('pointerdown', () => this.unlockNotificationAudio(), { once: true, passive: true });
        document.addEventListener('keydown', () => this.unlockNotificationAudio(), { once: true });
        this.subscribeToIncomingNotifications();
        this.subscribeToTypingInbox();
        const form = document.getElementById('message-form');
        const input = document.getElementById('message-input');
        const sendBtn = document.getElementById('btn-send-message');
        const micBtn = document.getElementById('btn-record-audio');
        const loadOlderBtn = document.getElementById('btn-load-older');
        const dismissErrBtn = document.getElementById('btn-dismiss-send-error');
        const cancelReplyBtn = document.getElementById('btn-cancel-reply');

        input.addEventListener('input', () => {
            const hasText = input.value.trim().length > 0;

            sendBtn.disabled = !hasText || this.isSending;
            sendBtn.classList.toggle('hidden', !hasText);
            micBtn?.classList.toggle('hidden', hasText);

            input.style.height = 'auto';
            input.style.height = `${Math.min(input.scrollHeight, 120)}px`;

            if (this.activeConversationId) {
                this.saveDraft(this.activeConversationId, input.value);
            }

            this.broadcastTyping(hasText);
        });

        input.addEventListener('blur', () => {
            this.broadcastTyping(false);
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!sendBtn.disabled) {
                    form.dispatchEvent(new Event('submit'));
                }
            }
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            this.broadcastTyping(false);
            await this.sendTextMessage();
        });

        loadOlderBtn.addEventListener('click', async () => {
            await this.loadOlderMessages();
        });

        dismissErrBtn.addEventListener('click', () => {
            document.getElementById('send-error-banner').classList.add('hidden');
        });

        if (cancelReplyBtn) {
            cancelReplyBtn.addEventListener('click', () => this.clearReplyTarget());
        }

        this.initScrollToBottomButton();
        this.initConversationSearch();
        this.initForwardModal();
    },

    // =========================================================================
    // TRANSFERT DE MESSAGE VERS UNE AUTRE CONVERSATION (v2.2)
    // =========================================================================
    initForwardModal() {
        const searchInput = document.getElementById('forward-search-input');
        if (!searchInput) return;

        searchInput.addEventListener('input', () => {
            this.renderForwardTargets(searchInput.value.trim().toLowerCase());
        });
    },

    openForwardModal(msg) {
        this.forwardTargetMessage = msg;
        const modal = document.getElementById('modal-forward-message');
        const previewEl = document.getElementById('forward-message-preview');
        const searchInput = document.getElementById('forward-search-input');

        if (!modal || !previewEl) return;

        const label = msg.type === 'text'
            ? (msg.content || '')
            : msg.type === 'audio'
                ? 'Message vocal'
                : msg.type === 'sticker'
                    ? 'Sticker'
                    : msg.type === 'gif'
                        ? 'GIF'
                        : msg.type === 'video'
                            ? 'Vidéo'
                            : msg.type === 'file'
                                ? (msg.media_meta?.name || 'Document')
                                : 'Photo';

        previewEl.textContent = label;
        if (searchInput) searchInput.value = '';
        this.renderForwardTargets('');
        modal.classList.remove('hidden');
    },

    renderForwardTargets(query = '') {
        const listEl = document.getElementById('forward-conversations-list');
        if (!listEl) return;

        listEl.innerHTML = '';
        const convs = Array.isArray(ConversationsModule?.conversations)
            ? ConversationsModule.conversations
            : [];

        const filtered = convs.filter((c) => {
            if (c.conversation_id === this.activeConversationId) return false;
            const name = (c.peer_full_name || '').toLowerCase();
            const handle = (c.peer_username || '').toLowerCase();
            return !query || name.includes(query) || handle.includes(query);
        });

        if (filtered.length === 0) {
            listEl.innerHTML = '<li class="panel-state"><small>Aucune autre conversation disponible.</small></li>';
            return;
        }

        filtered.forEach((conv) => {
            const li = document.createElement('li');
            li.className = 'forward-target-item';
            li.innerHTML = `
                <div class="forward-target-meta">
                    <strong>${UsersModule.escapeHtml(conv.peer_full_name || 'Contact')}</strong>
                    <span>@${UsersModule.escapeHtml(conv.peer_username || '')}</span>
                </div>
                <button type="button" class="btn-secondary-sm btn-forward-send">Transférer</button>
            `;
            li.querySelector('.btn-forward-send')?.addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                btn.disabled = true;
                btn.textContent = 'Envoi…';
                await this.forwardMessageToConversation(this.forwardTargetMessage, conv.conversation_id);
                document.getElementById('modal-forward-message')?.classList.add('hidden');
                this.forwardTargetMessage = null;
            });
            listEl.appendChild(li);
        });
    },

    async forwardMessageToConversation(msg, targetConversationId) {
        if (!msg || !targetConversationId || !this.currentUserId) return;

        const baseMeta = (msg.media_meta && typeof msg.media_meta === 'object')
            ? { ...msg.media_meta }
            : {};
        delete baseMeta.reactions;
        baseMeta.forwarded = true;

        const { error } = await supabaseClient
            .from('messages')
            .insert({
                conversation_id: targetConversationId,
                sender_id: this.currentUserId,
                content: msg.content || '',
                type: msg.type || 'text',
                media_url: msg.media_url || null,
                media_meta: baseMeta,
                reply_to_id: null
            });

        if (error) {
            console.error('Erreur transfert message :', error);
            alert(`Impossible de transférer ce message (${error.message || 'erreur base de données'}).`);
            return;
        }

        await ConversationsModule.loadConversations();
    },

    // =========================================================================
    // LECTEUR AUDIO AMÉLIORÉ DANS LES BULLES (v2.2)
    // =========================================================================
    _formatAudioTime(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
        const total = Math.floor(seconds);
        const hours = Math.floor(total / 3600);
        const mins = Math.floor((total % 3600) / 60);
        const secs = String(total % 60).padStart(2, '0');
        return hours > 0
            ? `${hours}:${String(mins).padStart(2, '0')}:${secs}`
            : `${mins}:${secs}`;
    },

    _safeMediaUrl(value) {
        if (!value || typeof value !== 'string') return '';
        try {
            const parsed = new URL(value, window.location.origin);
            if (parsed.protocol !== 'https:' && parsed.origin !== window.location.origin) return '';
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
            return parsed.href;
        } catch { return ''; }
    },
    _buildAudioPlayerHtml(msg) {
        const safeAudioUrl = UsersModule.escapeHtml(this._safeMediaUrl(msg.media_url));
        const knownDuration = Number(msg.media_meta?.duration) || 0;
        const durationLabel = knownDuration > 0 ? this._formatAudioTime(knownDuration) : '0:00';
        const fallbackPeaks = [24, 42, 31, 58, 76, 45, 66, 35, 52, 83, 61, 39, 72, 48, 28, 57, 78, 43, 64, 34, 55, 88, 47, 69, 37, 59, 76, 44, 63, 30, 51, 81, 42, 67, 35, 56, 73, 46, 62, 28, 53, 79, 40, 65, 34, 57, 75, 45];
        return `
            <div class="custom-audio-player" data-audio-url="${safeAudioUrl}">
                <audio preload="metadata" crossorigin="anonymous" src="${safeAudioUrl}" class="hidden"></audio>
                <button type="button" class="audio-play-toggle" title="Lire le message vocal" aria-label="Lire le message vocal">
                    <svg class="icon-play" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <polygon points="5 3 19 12 5 21 5 3"></polygon>
                    </svg>
                    <svg class="icon-pause hidden" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <rect x="6" y="4" width="4" height="16"></rect>
                        <rect x="14" y="4" width="4" height="16"></rect>
                    </svg>
                </button>
                <div class="audio-waveform-wrap">
                    <div class="audio-waveform" role="presentation">
                        ${fallbackPeaks.map((height) => `<span data-peak="${height}" style="--bar-height:${height}%"></span>`).join('')}
                    </div>
                    <input type="range" class="audio-seek-slider" min="0" max="100" value="0" step="0.1"
                        aria-label="Déplacer la lecture du message vocal" aria-valuemin="0" aria-valuemax="100">
                </div>
                <span class="audio-time-display" aria-live="off" aria-label="Temps de lecture">0:00 / ${durationLabel}</span>
                <button type="button" class="audio-speed-toggle" aria-label="Vitesse de lecture : vitesse normale" title="Changer la vitesse">1×</button>
            </div>
        `;
    },

    _loadAudioWaveform(player, audio) {
        if (player.dataset.waveformLoading === 'true' || player.dataset.waveformReady === 'true') return;
        const url = player.dataset.audioUrl;
        const waveform = player.querySelector('.audio-waveform');
        if (!url || !waveform) return;
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;

        player.dataset.waveformLoading = 'true';
        fetch(url).then((response) => {
            if (!response.ok) throw new Error('Téléchargement audio impossible');
            return response.arrayBuffer();
        }).then((buffer) => {
            const context = new AudioContextClass();
            return context.decodeAudioData(buffer).then((decoded) => {
                const channel = decoded.getChannelData(0);
                const bars = 56;
                const samplesPerBar = Math.max(1, Math.floor(channel.length / bars));
                const peaks = [];
                for (let bar = 0; bar < bars; bar += 1) {
                    const from = bar * samplesPerBar;
                    const to = Math.min(channel.length, from + samplesPerBar);
                    let peak = 0;
                    for (let i = from; i < to; i += 1) peak = Math.max(peak, Math.abs(channel[i]));
                    peaks.push(peak);
                }
                const maxPeak = Math.max(...peaks, 0.001);
                waveform.innerHTML = peaks.map((peak) => {
                    const height = Math.max(9, Math.round((peak / maxPeak) * 100));
                    return `<span data-peak="${height}" style="--bar-height:${height}%"></span>`;
                }).join('');
                player.dataset.waveformReady = 'true';
            }).finally(() => context.close());
        }).catch((error) => {
            // Keep the visible fallback waveform if storage blocks waveform analysis.
            console.info('Forme d’onde de secours utilisée :', error.message);
        }).finally(() => {
            player.dataset.waveformLoading = 'false';
        });
    },

    _bindAudioPlayers(row) {
        const player = row.querySelector('.custom-audio-player');
        if (!player || player.dataset.audioBound === 'true') return;

        const audio = player.querySelector('audio');
        const toggleBtn = player.querySelector('.audio-play-toggle');
        const playIcon = player.querySelector('.icon-play');
        const pauseIcon = player.querySelector('.icon-pause');
        const slider = player.querySelector('.audio-seek-slider');
        const timeDisplay = player.querySelector('.audio-time-display');
        const speedBtn = player.querySelector('.audio-speed-toggle');
        const waveform = player.querySelector('.audio-waveform');
        const waveformWrap = player.querySelector('.audio-waveform-wrap');
        const playbackRates = [1, 1.5, 2];
        let playbackRateIndex = 0;
        let audioContext = null;
        let analyser = null;
        let frequencyData = null;
        let animationFrame = 0;
        let sourceConnected = false;

        if (!audio || !toggleBtn || !slider || !timeDisplay || !waveform) return;
        player.dataset.audioBound = 'true';
        slider.disabled = true;
        this._loadAudioWaveform(player, audio);

        const getDuration = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        const getBars = () => Array.from(waveform.querySelectorAll('span'));
        const restoreWaveform = () => {
            getBars().forEach((bar) => {
                const peak = Number(bar.dataset.peak || 30);
                bar.style.height = `${peak}%`;
                bar.classList.remove('is-live');
            });
        };
        const stopVisualizer = () => {
            if (animationFrame) {
                cancelAnimationFrame(animationFrame);
                animationFrame = 0;
            }
            player.classList.remove('is-visualizing');
            restoreWaveform();
        };
        const updateProgress = (time = audio.currentTime) => {
            const duration = getDuration();
            if (!duration) return;
            const safeTime = Math.min(duration, Math.max(0, Number(time) || 0));
            const pct = Math.min(100, Math.max(0, (safeTime / duration) * 100));
            slider.value = String(pct);
            slider.setAttribute('aria-valuenow', String(Math.round(pct)));
            slider.setAttribute('aria-valuetext', `${this._formatAudioTime(safeTime)} sur ${this._formatAudioTime(duration)}`);
            player.style.setProperty('--audio-progress', `${pct}%`);
            const bars = getBars();
            bars.forEach((bar, index) => bar.classList.toggle('played', index < (pct / 100) * bars.length));
            timeDisplay.textContent = `${this._formatAudioTime(safeTime)} / ${this._formatAudioTime(duration)}`;
        };
        const syncDuration = () => {
            if (!getDuration()) return;
            slider.disabled = false;
            updateProgress();
        };
        const syncPlayState = (playing) => {
            playIcon?.classList.toggle('hidden', playing);
            pauseIcon?.classList.toggle('hidden', !playing);
            toggleBtn.setAttribute('aria-label', playing ? 'Mettre en pause' : 'Lire le message vocal');
            player.classList.toggle('is-playing', playing);
        };

        // The analyser is created only after a user gesture, then follows the real audio signal.
        const startVisualizer = async (prepareOnly = false) => {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return false;
            try {
                if (!audioContext) {
                    audioContext = new AudioContextClass();
                    analyser = audioContext.createAnalyser();
                    analyser.fftSize = 256;
                    analyser.smoothingTimeConstant = 0.78;
                    frequencyData = new Uint8Array(analyser.frequencyBinCount);
                    const source = audioContext.createMediaElementSource(audio);
                    source.connect(analyser);
                    analyser.connect(audioContext.destination);
                    sourceConnected = true;
                }
                if (audioContext.state === 'suspended') await audioContext.resume();
                if (!sourceConnected || !analyser) return false;
                if (prepareOnly) return true;
                if (audio.paused) return false;

                const bars = getBars();
                if (!bars.length) return false;
                const binCount = frequencyData.length;
                const draw = () => {
                    if (audio.paused || audio.ended || !analyser) {
                        stopVisualizer();
                        return;
                    }
                    analyser.getByteFrequencyData(frequencyData);
                    const count = bars.length;
                    bars.forEach((bar, index) => {
                        const from = Math.floor((index / count) * binCount);
                        const to = Math.max(from + 1, Math.floor(((index + 1) / count) * binCount));
                        let total = 0;
                        for (let bin = from; bin < to && bin < binCount; bin += 1) total += frequencyData[bin];
                        const level = total / Math.max(1, to - from) / 255;
                        const peak = Number(bar.dataset.peak || 30);
                        const liveHeight = Math.max(8, Math.min(100, peak * 0.3 + level * 72));
                        bar.style.height = `${liveHeight}%`;
                        bar.classList.add('is-live');
                    });
                    animationFrame = requestAnimationFrame(draw);
                };
                if (!animationFrame) {
                    player.classList.add('is-visualizing');
                    animationFrame = requestAnimationFrame(draw);
                }
                return true;
            } catch (error) {
                // Playback remains available even if the browser blocks Web Audio analysis.
                player.classList.add('visualizer-unavailable');
                console.info('Visualiseur audio indisponible dans ce navigateur :', error.message);
                return false;
            }
        };

        audio.addEventListener('loadedmetadata', syncDuration);
        audio.addEventListener('durationchange', syncDuration);
        audio.addEventListener('timeupdate', () => { if (!isScrubbing) updateProgress(); });
        audio.addEventListener('seeking', () => player.classList.add('is-seeking'));
        audio.addEventListener('seeked', () => {
            if (isScrubbing) return;
            player.classList.remove('is-seeking');
            updateProgress();
        });
        audio.addEventListener('play', () => {
            document.querySelectorAll('.custom-audio-player audio').forEach((other) => {
                if (other !== audio && !other.paused) other.pause();
            });
            syncPlayState(true);
            startVisualizer();
        });
        audio.addEventListener('pause', () => {
            syncPlayState(false);
            stopVisualizer();
        });
        audio.addEventListener('ended', () => {
            syncPlayState(false);
            stopVisualizer();
            updateProgress(0);
        });
        audio.addEventListener('error', () => {
            syncPlayState(false);
            stopVisualizer();
            slider.disabled = true;
            timeDisplay.textContent = 'Indisponible';
            player.classList.add('has-audio-error');
        });

        speedBtn?.addEventListener('click', () => {
            playbackRateIndex = (playbackRateIndex + 1) % playbackRates.length;
            const rate = playbackRates[playbackRateIndex];
            audio.playbackRate = rate;
            speedBtn.textContent = rate === 1 ? '1×' : `${rate}×`;
            speedBtn.setAttribute('aria-label', `Vitesse de lecture : ${rate} fois`);
            speedBtn.title = `Vitesse de lecture : ${rate}×`;
        });

        toggleBtn.addEventListener('click', async () => {
            if (!audio.paused) {
                audio.pause();
                return;
            }
            try {
                // Prepare Web Audio inside the direct user gesture so mobile browsers
                // allow the analyser to start without delaying or replacing playback.
                await startVisualizer(true);
                await audio.play();
                player.classList.remove('has-audio-error');
            } catch (err) {
                console.warn('Lecture du message vocal impossible :', err);
                timeDisplay.textContent = 'Échec';
            }
        });

        let isScrubbing = false;
        attachWaveformScrubbing(audio, waveform, {
            throttleMs: 100,
            onScrubStart: () => {
                isScrubbing = true;
                player.classList.add('is-seeking');
            },
            onPreview: (time, duration) => {
                if (!duration) return;
                updateProgress(time);
            },
            onCommit: (time) => {
                updateProgress(time);
            },
            onScrubEnd: () => {
                isScrubbing = false;
                player.classList.remove('is-seeking');
            },
            onPlayError: (error) => {
                console.warn('Reprise du vocal impossible après déplacement :', error);
                timeDisplay.textContent = 'Lecture indisponible';
                player.classList.add('has-audio-error');
            }
        });

        slider.addEventListener('input', () => {
            const duration = getDuration();
            if (!duration) return;
            const targetTime = (Number(slider.value) / 100) * duration;
            timeDisplay.textContent = `${this._formatAudioTime(targetTime)} / ${this._formatAudioTime(duration)}`;
            player.style.setProperty('--audio-progress', `${Number(slider.value)}%`);
        });
        slider.addEventListener('change', () => {
            const duration = getDuration();
            if (!duration) return;
            audio.currentTime = (Number(slider.value) / 100) * duration;
            updateProgress(audio.currentTime);
        });
        if (audio.readyState >= 1) syncDuration();
    },

    // =========================================================================
    // RECHERCHE DANS LA CONVERSATION ACTIVE (v2.2)
    // =========================================================================
    initConversationSearch() {
        const toggleBtn = document.getElementById('btn-toggle-chat-search');
        const searchBar = document.getElementById('chat-search-bar');
        const searchInput = document.getElementById('chat-search-input');
        const prevBtn = document.getElementById('btn-chat-search-prev');
        const nextBtn = document.getElementById('btn-chat-search-next');
        const closeBtn = document.getElementById('btn-close-chat-search');

        if (!toggleBtn || !searchBar || !searchInput) return;

        toggleBtn.addEventListener('click', () => {
            searchBar.classList.toggle('hidden');
            if (!searchBar.classList.contains('hidden')) {
                searchInput.focus();
                this.searchInConversation(searchInput.value);
            } else {
                this.clearConversationSearch();
            }
        });

        searchInput.addEventListener('input', () => {
            this.searchInConversation(searchInput.value);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.focusSearchMatch(e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
                this.clearConversationSearch();
                searchBar.classList.add('hidden');
            }
        });

        prevBtn?.addEventListener('click', () => this.focusSearchMatch(-1));
        nextBtn?.addEventListener('click', () => this.focusSearchMatch(1));

        closeBtn?.addEventListener('click', () => {
            this.clearConversationSearch();
            searchBar.classList.add('hidden');
        });
    },

    clearConversationSearch() {
        const searchInput = document.getElementById('chat-search-input');
        const counterEl = document.getElementById('chat-search-count');
        if (searchInput) searchInput.value = '';
        if (counterEl) counterEl.textContent = '0 / 0';
        this.searchMatches = [];
        this.searchMatchIndex = -1;
        document.querySelectorAll('#messages-list .message-row').forEach((el) => {
            el.classList.remove('search-highlight', 'search-current');
        });
    },

    searchInConversation(query) {
        const clean = (query || '').trim().toLowerCase();
        const counterEl = document.getElementById('chat-search-count');

        document.querySelectorAll('#messages-list .message-row').forEach((el) => {
            el.classList.remove('search-highlight', 'search-current');
        });

        if (!clean) {
            this.searchMatches = [];
            this.searchMatchIndex = -1;
            if (counterEl) counterEl.textContent = '0 / 0';
            return;
        }

        const matchedIds = this.messages
            .filter((m) => (m.content || '').toLowerCase().includes(clean))
            .map((m) => m.id);

        this.searchMatches = matchedIds
            .map((id) => document.querySelector(`#messages-list [data-message-id="${id}"]`))
            .filter(Boolean);

        if (this.searchMatches.length === 0) {
            this.searchMatchIndex = -1;
            if (counterEl) counterEl.textContent = '0 / 0';
            return;
        }

        this.searchMatches.forEach((el) => el.classList.add('search-highlight'));
        this.searchMatchIndex = this.searchMatches.length - 1;
        this.focusSearchMatch(0);
    },

    focusSearchMatch(step = 1) {
        if (this.searchMatches.length === 0) return;

        this.searchMatches.forEach((el) => el.classList.remove('search-current'));
        this.searchMatchIndex = (this.searchMatchIndex + step + this.searchMatches.length) % this.searchMatches.length;

        const targetEl = this.searchMatches[this.searchMatchIndex];
        targetEl.classList.add('search-current');
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

        const counterEl = document.getElementById('chat-search-count');
        if (counterEl) {
            counterEl.textContent = `${this.searchMatchIndex + 1} / ${this.searchMatches.length}`;
        }
    },

    // =========================================================================
    // RÉACTIONS RAPIDES PAR ÉMOJIS (v2.2)
    // =========================================================================
    async toggleReaction(messageId, emoji) {
        const msg = this.messages.find((m) => m.id === messageId);
        if (!msg || !this.currentUserId || !this.quickReactions.includes(emoji)) return;

        try {
            const { data: reactions, error } = await supabaseClient.rpc('toggle_message_reaction', {
                p_message_id: messageId,
                p_emoji: emoji
            });
            if (error) throw error;

            msg.reactions = reactions || {};
            this.renderMessageReactions(messageId, msg.reactions);

            this.messagesChannel?.send({
                type: 'broadcast',
                event: 'reaction',
                payload: { message_id: messageId, reactions: msg.reactions }
            });
        } catch (error) {
            console.warn('Impossible d’enregistrer la réaction :', error);
        }
    },

    renderMessageReactions(messageId, reactions = {}) {
        const row = document.querySelector(`[data-message-id="${messageId}"]`);
        if (!row) return;

        let bar = row.querySelector('.message-reactions-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'message-reactions-bar';
            const metaDiv = row.querySelector('.message-meta');
            row.insertBefore(bar, metaDiv || null);
        }

        const entries = Object.entries(reactions).filter(([, users]) => Array.isArray(users) && users.length > 0);
        if (entries.length === 0) {
            bar.innerHTML = '';
            bar.classList.add('hidden');
            return;
        }

        bar.classList.remove('hidden');
        bar.innerHTML = '';

        entries.forEach(([emoji, users]) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            const isMine = users.includes(this.currentUserId);
            chip.className = `reaction-chip ${isMine ? 'active' : ''}`;
            const emojiLabel = document.createElement('span');
            emojiLabel.textContent = String(emoji).slice(0, 12);
            const countLabel = document.createElement('span');
            countLabel.className = 'reaction-count';
            countLabel.textContent = String(users.length);
            chip.append(emojiLabel, countLabel);
            chip.addEventListener('click', () => this.toggleReaction(messageId, emoji));
            bar.appendChild(chip);
        });
    },

    // =========================================================================
    // BROUILLONS PAR CONVERSATION (v2.2)
    // =========================================================================
    saveDraft(conversationId, text) {
        if (!conversationId) return;
        const clean = (text || '').trim();
        if (clean) {
            this.drafts[conversationId] = text;
        } else {
            delete this.drafts[conversationId];
        }
        localStorage.setItem('pulsechat_drafts_v22', JSON.stringify(this.drafts));
    },

    restoreDraft(conversationId) {
        const input = document.getElementById('message-input');
        const sendBtn = document.getElementById('btn-send-message');
        const micBtn = document.getElementById('btn-record-audio');
        if (!input) return;

        const saved = this.drafts[conversationId] || '';
        input.value = saved;
        input.style.height = 'auto';
        if (saved) {
            input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
        }

        const hasText = saved.trim().length > 0;
        if (sendBtn) {
            sendBtn.disabled = !hasText || this.isSending;
            sendBtn.classList.toggle('hidden', !hasText);
        }
        micBtn?.classList.toggle('hidden', hasText);
    },

    // =========================================================================
    // BOUTON FLOTTANT DESCENDRE EN BAS + BADGE (v2.2)
    // =========================================================================
    initScrollToBottomButton() {
        const container = document.getElementById('messages-container');
        const btn = document.getElementById('btn-scroll-bottom');
        if (!container || !btn) return;

        container.addEventListener('scroll', () => {
            const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
            const showBtn = distanceFromBottom > 160;
            btn.classList.toggle('hidden', !showBtn);

            if (!showBtn) {
                this.unreadWhileScrolled = 0;
                this.updateScrollBottomBadge();
            }
        });

        btn.addEventListener('click', () => {
            this.unreadWhileScrolled = 0;
            this.updateScrollBottomBadge();
            this.scrollToBottom(false);
        });
    },

    updateScrollBottomBadge() {
        const badge = document.getElementById('scroll-bottom-badge');
        if (!badge) return;
        if (this.unreadWhileScrolled > 0) {
            badge.textContent = this.unreadWhileScrolled;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    },

    // =========================================================================
    // INDICATEUR "EN TRAIN D'ÉCRIRE..."
    // =========================================================================
    broadcastTyping(isTyping) {
        if (!this.messagesChannel || !this.activeConversationId || !this.currentUserId) return;

        clearTimeout(this.typingTimeout);

        const typingPayload = {
            user_id: this.currentUserId,
            conversation_id: this.activeConversationId,
            is_typing: isTyping
        };
        // Le canal personnel du destinataire reste actif même lorsqu'il quitte cette discussion.
        if (this.typingPeerChannel && !AppController.activePeer?.is_group && this.typingPeerId === AppController.activePeer?.id) {
            this.typingPeerChannel.send({ type: 'broadcast', event: 'typing', payload: typingPayload })
                .then((status) => { if (status !== 'ok') console.warn('Statut de saisie non transmis :', status); })
                .catch((error) => console.warn('Envoi du statut de saisie impossible :', error));
        }
        this.messagesChannel.send({ type: 'broadcast', event: 'typing', payload: typingPayload });

        if (isTyping) {
            this.typingTimeout = setTimeout(() => {
                this.broadcastTyping(false);
            }, 1800);
        }
    },

    handlePeerTypingEvent(payload) {
        if (!payload || payload.user_id === this.currentUserId) return;

        clearTimeout(this.peerTypingTimeout);
        this.isPeerTyping = Boolean(payload.is_typing);
        AppController.updateActivePeerHeaderStatus();

        if (this.isPeerTyping) {
            this.peerTypingTimeout = setTimeout(() => {
                this.isPeerTyping = false;
                AppController.updateActivePeerHeaderStatus();
            }, 2400);
        }
    },

    // =========================================================================
    // CITATION / RÉPONSE À UN MESSAGE
    // =========================================================================
    setReplyTarget(msg) {
        this.replyTargetMessage = msg;
        const bar = document.getElementById('reply-preview-bar');
        const textEl = document.getElementById('reply-preview-text');
        if (!bar || !textEl) return;

        const summary = msg.type === 'text'
            ? msg.content
            : msg.type === 'audio'
                ? 'Message vocal'
                : msg.type === 'sticker'
                    ? 'Sticker'
                    : msg.type === 'gif'
                        ? 'GIF'
                        : msg.type === 'video'
                            ? 'Vidéo'
                            : msg.type === 'file'
                                ? 'Document'
                                : 'Photo';

        textEl.textContent = summary;
        bar.classList.remove('hidden');
        document.getElementById('message-input').focus();
    },

    clearReplyTarget() {
        this.replyTargetMessage = null;
        document.getElementById('reply-preview-bar')?.classList.add('hidden');
    },

    // =========================================================================
    // CHARGEMENT ET RENDU DES MESSAGES
    // =========================================================================
    async openConversationMessages(conversationId) {
        this.activeConversationId = conversationId;
        this.messages = [];
        this.readReceipts = {};
        this.hasMoreOlder = false;
        this.lastRenderedDate = null;
        this.isPeerTyping = false;
        this.unreadWhileScrolled = 0;
        this.updateScrollBottomBadge();
        document.getElementById('btn-scroll-bottom')?.classList.add('hidden');
        document.getElementById('chat-search-bar')?.classList.add('hidden');
        document.getElementById('send-error-banner')?.classList.add('hidden');
        this.clearConversationSearch();

        clearTimeout(this.peerTypingTimeout);
        this.clearReplyTarget();
        this.restoreDraft(conversationId);

        const listEl = document.getElementById('messages-list');
        const loadingEl = document.getElementById('messages-loading');
        const emptyEl = document.getElementById('messages-empty');
        const olderWrapper = document.getElementById('load-older-wrapper');

        listEl.innerHTML = '';
        emptyEl.classList.add('hidden');
        olderWrapper.classList.add('hidden');
        loadingEl.classList.remove('hidden');

        if (this.messagesChannel) {
            await supabaseClient.removeChannel(this.messagesChannel);
            this.messagesChannel = null;
        }
        if (navigator.onLine) {
            await this.ensureTypingPeerChannel(AppController.activePeer?.is_group ? null : AppController.activePeer?.id);
        }

        // En mode hors ligne, afficher le dernier historique local et les messages en attente.
        if (!navigator.onLine && window.PulseOffline) {
            const cached = await PulseOffline.getMessages(conversationId);
            const pending = await PulseOffline.getPendingMessages(conversationId);
            this.messages = [
                ...cached,
                ...pending.map((item) => ({ ...item, id: item.local_id, pending: true }))
            ];
            loadingEl.classList.add('hidden');
            olderWrapper.classList.add('hidden');
            if (this.messages.length === 0) emptyEl.classList.remove('hidden');
            else { this.renderAllMessages(); this.scrollToBottom(true); }
            return;
        }

        try {
            const { data, error } = await supabaseClient
                .from('messages')
                .select('*')
                .eq('conversation_id', conversationId)
                .order('created_at', { ascending: false })
                .limit(this.pageSize);

            if (error) throw error;

            const fetched = (data || []).reverse();
            if (window.PulseOffline) await PulseOffline.cacheMessages(conversationId, fetched);
            const pending = window.PulseOffline ? await PulseOffline.getPendingMessages(conversationId) : [];
            this.messages = [
                ...fetched,
                ...pending.map((item) => ({ ...item, id: item.local_id, pending: true }))
            ];
            await this.loadReadReceipts(fetched);
            this.hasMoreOlder = fetched.length === this.pageSize;

            loadingEl.classList.add('hidden');
            olderWrapper.classList.toggle('hidden', !this.hasMoreOlder);

            if (this.messages.length === 0) {
                emptyEl.classList.remove('hidden');
            } else {
                this.renderAllMessages();
                this.scrollToBottom(true);
            }

            await this.markMessagesAsRead(conversationId);
            this.subscribeToActiveConversation(conversationId);
        } catch (err) {
            console.warn('Chargement réseau indisponible, utilisation du cache local :', err);
            const cached = window.PulseOffline ? await PulseOffline.getMessages(conversationId) : [];
            const pending = window.PulseOffline ? await PulseOffline.getPendingMessages(conversationId) : [];
            this.messages = [
                ...cached,
                ...pending.map((item) => ({ ...item, id: item.local_id, pending: true }))
            ];
            loadingEl.classList.add('hidden');
            olderWrapper.classList.add('hidden');
            if (this.messages.length === 0) emptyEl.classList.remove('hidden');
            else { this.renderAllMessages(); this.scrollToBottom(true); }
        }
    },

    async loadOlderMessages() {
        if (!this.activeConversationId || this.messages.length === 0) return;

        const oldestTimestamp = this.messages[0].created_at;
        const container = document.getElementById('messages-container');
        const previousScrollHeight = container.scrollHeight;

        const { data, error } = await supabaseClient
            .from('messages')
            .select('*')
            .eq('conversation_id', this.activeConversationId)
            .lt('created_at', oldestTimestamp)
            .order('created_at', { ascending: false })
            .limit(this.pageSize);

        if (error || !data) return;

        const older = data.reverse();
        this.hasMoreOlder = older.length === this.pageSize;
        document.getElementById('load-older-wrapper').classList.toggle('hidden', !this.hasMoreOlder);

        this.messages = [...older, ...this.messages];
        await this.loadReadReceipts(older);
        this.renderAllMessages();
        await this.markMessagesAsRead(this.activeConversationId, older);
        container.scrollTop = container.scrollHeight - previousScrollHeight;
    },

    async loadReadReceipts(messages = this.messages) {
        const ids = (messages || []).map((m) => m.id).filter(Boolean);
        if (!ids.length || !this.currentUserId) return;
        const { data, error } = await supabaseClient.from('message_reads').select('message_id,user_id,read_at').in('message_id', ids);
        if (error) { console.warn('Lecture des confirmations indisponible :', error.message); return; }
        ids.forEach((id) => { this.readReceipts[id] = []; });
        (data || []).forEach((receipt) => {
            if (!this.readReceipts[receipt.message_id]) this.readReceipts[receipt.message_id] = [];
            if (!this.readReceipts[receipt.message_id].some((r) => r.user_id === receipt.user_id)) this.readReceipts[receipt.message_id].push(receipt);
        });
    },

    updateReadIndicator(messageId) {
        const msg = this.messages.find((item) => item.id === messageId);
        if (!msg || msg.sender_id !== this.currentUserId) return;
        const receipts = (this.readReceipts[messageId] || []).filter((r) => r.user_id !== this.currentUserId);
        const indicator = document.querySelector(`[data-read-id="${messageId}"]`);
        if (!indicator) return;
        const isRead = receipts.length > 0;
        indicator.textContent = isRead ? '✓✓' : '✓';
        indicator.classList.toggle('is-read', isRead);
        indicator.title = isRead ? `Lu par ${receipts.length} membre(s)` : 'Envoyé';
        indicator.setAttribute('aria-label', indicator.title);
    },

    renderAllMessages() {
        const listEl = document.getElementById('messages-list');
        listEl.innerHTML = '';
        this.lastRenderedDate = null;

        this.messages.forEach((msg) => {
            this.appendMessageElement(msg, false);
        });
    },

    _buildBubbleContent(msg) {
        let replyHtml = '';
        if (msg.reply_to_id) {
            const parent = this.messages.find((m) => m.id === msg.reply_to_id);
            const parentText = parent
                ? (parent.type === 'text' ? parent.content : `[${parent.type.toUpperCase()}]`)
                : 'Message précédent';
            replyHtml = `<div class="reply-quote">${UsersModule.escapeHtml(parentText)}</div>`;
        }

        const forwardedHtml = msg.media_meta?.forwarded
            ? `<div class="forwarded-tag">Transféré</div>`
            : '';

        const captionHtml = msg.content
            ? `<div class="media-caption-text">${UsersModule.escapeHtml(msg.content)}</div>`
            : '';

        const safeMediaUrl = UsersModule.escapeHtml(this._safeMediaUrl(msg.media_url));

        if (msg.type === 'sticker') {
            return safeMediaUrl ? `${replyHtml}${forwardedHtml}<img src="${safeMediaUrl}" alt="Sticker" class="sticker-bubble-img">` : `${replyHtml}${forwardedHtml}<span class="media-unavailable">Média indisponible</span>`;
        }

        if (msg.type === 'gif') {
            return safeMediaUrl ? `${replyHtml}${forwardedHtml}<img src="${safeMediaUrl}" alt="GIF" class="gif-bubble-img">${captionHtml}` : `${replyHtml}${forwardedHtml}${captionHtml}`;
        }

        if (msg.type === 'image') {
            return safeMediaUrl ? `${replyHtml}${forwardedHtml}<img src="${safeMediaUrl}" alt="Photo" class="chat-bubble-img">${captionHtml}` : `${replyHtml}${forwardedHtml}${captionHtml}`;
        }

        if (msg.type === 'video') {
            return safeMediaUrl ? `${replyHtml}${forwardedHtml}<video controls playsinline preload="metadata" src="${safeMediaUrl}" class="chat-bubble-video"></video>${captionHtml}` : `${replyHtml}${forwardedHtml}${captionHtml}`;
        }

        if (msg.type === 'file') {
            const fileName = msg.media_meta?.name || 'Document';
            return safeMediaUrl ? `${replyHtml}${forwardedHtml}<a href="${safeMediaUrl}" target="_blank" rel="noopener noreferrer" class="chat-file-link">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                </svg>
                <span>${UsersModule.escapeHtml(fileName)}</span>
            </a>${captionHtml}` : `${replyHtml}${forwardedHtml}${captionHtml}`;
        }

        if (msg.type === 'audio') {
            return `${replyHtml}${forwardedHtml}${this._buildAudioPlayerHtml(msg)}`;
        }

        const safeText = window.PulseEmoji ? window.PulseEmoji.renderText(msg.content || '') : UsersModule.escapeHtml(msg.content || '');
        return `${replyHtml}${forwardedHtml}<span class="msg-text-body">${safeText}</span>`;
    },

    appendMessageElement(msg, checkAutoScroll = true) {
        const listEl = document.getElementById('messages-list');
        const emptyEl = document.getElementById('messages-empty');
        const container = document.getElementById('messages-container');

        emptyEl.classList.add('hidden');
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 120;

        const dateLabel = AppUtils.formatDateDivider(msg.created_at);
        if (dateLabel !== this.lastRenderedDate) {
            const divider = document.createElement('div');
            divider.className = 'date-divider';
            divider.textContent = dateLabel;
            listEl.appendChild(divider);
            this.lastRenderedDate = dateLabel;
        }

        const isMine = msg.sender_id === this.currentUserId;
        const row = document.createElement('div');
        const isMediaOnly = msg.type === 'sticker' || (msg.type === 'gif' && !msg.content);
        row.className = `message-row ${isMine ? 'sent' : 'received'} ${isMediaOnly ? 'media-only' : ''} ${msg.type === 'audio' ? 'audio-only' : ''}`;
        row.dataset.messageId = msg.id;

        const readHtml = isMine
            ? `<span class="read-indicator ${(this.readReceipts[msg.id] || []).some((r) => r.user_id !== this.currentUserId) ? 'is-read' : ''}" data-read-id="${msg.id}" title="Envoyé" aria-label="Envoyé">${(this.readReceipts[msg.id] || []).some((r) => r.user_id !== this.currentUserId) ? '✓✓' : '✓'}</span>`
            : '';

        const editedLabel = msg.edited_at ? `<span class="edited-tag">modifié</span>` : '';
        const canFav = (msg.type === 'sticker' || msg.type === 'gif') && msg.media_url;
        const canCopy = Boolean(msg.content && msg.content.trim().length > 0);

        const actionsHtml = `
            <div class="msg-actions">
                <button type="button" class="msg-action-btn react-btn" title="Réagir">👍</button>
                ${canFav ? `<button type="button" class="msg-action-btn fav-btn" title="Ajouter aux favoris">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                    </svg>
                </button>` : ''}
                <button type="button" class="msg-action-btn reply-btn" title="Répondre">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <polyline points="9 14 4 9 9 4"></polyline>
                        <path d="M20 20v-7a4 4 0 0 0-4-4H4"></path>
                    </svg>
                </button>
                <button type="button" class="msg-action-btn forward-btn" title="Transférer">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <polyline points="15 14 20 9 15 4"></polyline>
                        <path d="M4 20v-7a4 4 0 0 1 4-4h12"></path>
                    </svg>
                </button>
                ${canCopy ? `<button type="button" class="msg-action-btn copy-btn" title="Copier le texte">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                </button>` : ''}
                ${isMine && msg.type === 'text' ? `<button type="button" class="msg-action-btn edit-btn" title="Modifier">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                    </svg>
                </button>` : ''}
                ${isMine ? `<button type="button" class="msg-action-btn delete-btn" title="Supprimer">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path>
                    </svg>
                </button>` : ''}
            </div>
        `;

        row.innerHTML = `
            <div class="message-bubble-wrap">
                <div class="message-bubble">${this._buildBubbleContent(msg)}</div>
                ${actionsHtml}
            </div>
            <div class="message-meta">
                ${editedLabel}
                <span>${AppUtils.formatMessageTime(msg.created_at)}</span>
                ${readHtml}
            </div>
        `;

        this._bindAudioPlayers(row);

        row.querySelector('.react-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            const wrap = row.querySelector('.message-bubble-wrap');
            let picker = wrap.querySelector('.inline-reaction-picker');
            if (picker) {
                picker.remove();
                return;
            }
            document.querySelectorAll('.inline-reaction-picker').forEach((p) => p.remove());

            picker = document.createElement('div');
            picker.className = 'inline-reaction-picker';
            this.quickReactions.forEach((emoji) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.textContent = emoji;
                b.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    this.toggleReaction(msg.id, emoji);
                    picker.remove();
                });
                picker.appendChild(b);
            });
            wrap.appendChild(picker);
        });

        row.querySelector('.fav-btn')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            const ok = await MediaModule.addToFavorites(msg.type, msg.media_url, msg.media_meta?.label || '');
            if (ok) {
                btn.classList.add('favorited');
                btn.title = 'Ajouté aux favoris';
            }
        });
        row.querySelector('.reply-btn')?.addEventListener('click', () => this.setReplyTarget(msg));
        row.querySelector('.forward-btn')?.addEventListener('click', () => this.openForwardModal(msg));
        row.querySelector('.copy-btn')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            await this.copyMessage(msg);
            btn.classList.add('copied');
            btn.title = 'Copié !';
            setTimeout(() => {
                btn.classList.remove('copied');
                btn.title = 'Copier le texte';
            }, 1500);
        });
        row.querySelector('.edit-btn')?.addEventListener('click', () => this.editMessage(msg));
        row.querySelector('.delete-btn')?.addEventListener('click', () => this.deleteMessage(msg.id));

        listEl.appendChild(row);
        if (isMine) this.updateReadIndicator(msg.id);

        const existingReactions = msg.reactions || msg.media_meta?.reactions;
        if (existingReactions && Object.keys(existingReactions).length > 0) {
            this.renderMessageReactions(msg.id, existingReactions);
        }

        if (checkAutoScroll) {
            if (isNearBottom || isMine) {
                this.scrollToBottom(true);
            } else {
                this.unreadWhileScrolled += 1;
                this.updateScrollBottomBadge();
            }
        }
    },

    async copyMessage(msg) {
        if (!msg || !msg.content) return;
        try {
            await navigator.clipboard.writeText(msg.content);
        } catch {
            const temp = document.createElement('textarea');
            temp.value = msg.content;
            document.body.appendChild(temp);
            temp.select();
            document.execCommand('copy');
            temp.remove();
        }
    },

    async editMessage(msg) {
        const updatedText = prompt('Modifier votre message :', msg.content || '');
        if (updatedText === null) return;
        const clean = updatedText.trim();
        if (!clean || clean === msg.content) return;

        const { error } = await supabaseClient
            .from('messages')
            .update({ content: clean, edited_at: new Date().toISOString() })
            .eq('id', msg.id)
            .eq('sender_id', this.currentUserId);

        if (error) {
            alert('Impossible de modifier ce message.');
        }
    },

    async deleteMessage(messageId) {
        if (!messageId || !this.currentUserId) return;
        if (!confirm('Supprimer ce message ?')) return;

        const message = this.messages.find((item) => item.id === messageId);
        const { data: deletedMessage, error } = await supabaseClient
            .from('messages')
            .delete()
            .eq('id', messageId)
            .eq('sender_id', this.currentUserId)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('Suppression du message :', error);
            alert(`Impossible de supprimer ce message : ${error.message || 'vérifiez les autorisations'}`);
            return;
        }

        // Supabase peut ne renvoyer aucune erreur lorsqu'une règle RLS bloque la ligne.
        if (!deletedMessage) {
            console.warn('Aucun message supprimé. Vérifiez la règle RLS messages_delete_sender.');
            alert("Le message n'a pas été supprimé. Vérifiez les autorisations de suppression dans Supabase.");
            return;
        }

        // Mettre à jour immédiatement l'interface, même si Realtime n'émet pas l'événement DELETE.
        this.messages = this.messages.filter((item) => item.id !== messageId);
        document.querySelector(`#messages-list [data-message-id="${messageId}"]`)?.remove();

        // Nettoyer le fichier vocal associé après la suppression de la ligne du message.
        if (message?.type === 'audio' && message.media_url) {
            try {
                const mediaUrl = new URL(message.media_url);
                const marker = '/storage/v1/object/public/chat-media/';
                const markerIndex = mediaUrl.pathname.indexOf(marker);
                if (markerIndex !== -1) {
                    const storagePath = decodeURIComponent(mediaUrl.pathname.slice(markerIndex + marker.length));
                    if (storagePath.startsWith(`${this.currentUserId}/`)) {
                        const { error: storageError } = await supabaseClient.storage
                            .from('chat-media')
                            .remove([storagePath]);
                        if (storageError) {
                            console.warn('Message supprimé, mais le fichier audio n’a pas pu être nettoyé :', storageError);
                        }
                    }
                }
            } catch (cleanupError) {
                console.warn('Nettoyage du fichier audio impossible :', cleanupError);
            }
        }
    },

    scrollToBottom(instant = false) {
        const container = document.getElementById('messages-container');
        if (!container) return;
        container.scrollTo({
            top: container.scrollHeight,
            behavior: instant ? 'auto' : 'smooth'
        });
    },

    // =========================================================================
    // ENVOI DE MESSAGES (TEXTE & MÉDIAS)
    // =========================================================================
    async sendTextMessage() {
        if (this.isSending || !this.activeConversationId) return;

        const input = document.getElementById('message-input');
        const sendBtn = document.getElementById('btn-send-message');
        const micBtn = document.getElementById('btn-record-audio');
        const errorBanner = document.getElementById('send-error-banner');
        const errorText = document.getElementById('send-error-text');

        const content = input.value.trim();
        if (!content) return;

        this.isSending = true;
        sendBtn.disabled = true;
        errorBanner.classList.add('hidden');

        try {
            const payload = {
                conversation_id: this.activeConversationId,
                sender_id: this.currentUserId,
                content: content,
                type: 'text',
                reply_to_id: this.replyTargetMessage ? this.replyTargetMessage.id : null
            };

            if (!navigator.onLine) {
                if (!window.PulseOffline) throw new Error('Le mode hors ligne n’est pas disponible sur cet appareil.');
                const queued = await PulseOffline.enqueueMessage(payload);
                input.value = '';
                input.style.height = 'auto';
                sendBtn.classList.add('hidden');
                micBtn?.classList.remove('hidden');
                this.saveDraft(this.activeConversationId, '');
                this.clearReplyTarget();
                this.messages.push(queued);
                this.appendMessageElement(queued, true);
                return;
            }

            const { data, error } = await supabaseClient
                .from('messages')
                .insert(payload)
                .select()
                .single();

            if (error) throw error;

            input.value = '';
            input.style.height = 'auto';
            sendBtn.classList.add('hidden');
            micBtn?.classList.remove('hidden');
            this.saveDraft(this.activeConversationId, '');
            this.clearReplyTarget();

            if (!this.messages.some((m) => m.id === data.id)) {
                this.messages.push(data);
                this.appendMessageElement(data, true);
            }
        } catch (err) {
            console.error('Erreur envoi message :', err);
            const detail = err?.message || 'Erreur inconnue';
            errorText.textContent = `Échec de l'envoi : ${detail}`;
            errorBanner.classList.remove('hidden');
        } finally {
            this.isSending = false;
            sendBtn.disabled = input.value.trim().length === 0;
            input.focus();
        }
    },

    async sendMediaMessage({ type, mediaUrl, caption = '', meta = {} }) {
        if (!this.activeConversationId) return;

        const { data, error } = await supabaseClient
            .from('messages')
            .insert({
                conversation_id: this.activeConversationId,
                sender_id: this.currentUserId,
                content: caption,
                type,
                media_url: mediaUrl,
                media_meta: meta,
                reply_to_id: this.replyTargetMessage ? this.replyTargetMessage.id : null
            })
            .select()
            .single();

        if (error) {
            console.error('Erreur envoi média :', error);
            alert(`Erreur lors de l'envoi du média (${error.message || 'vérifiez la base de données'}).`);
            return;
        }

        if (caption) {
            this.saveDraft(this.activeConversationId, '');
        }
        this.clearReplyTarget();

        if (!this.messages.some((m) => m.id === data.id)) {
            this.messages.push(data);
            this.appendMessageElement(data, true);
        }
    },

    async markMessagesAsRead(conversationId, messages = this.messages) {
        await this.privacyPrefsReady;
        const incomingIds = (messages || []).filter((message) => message.conversation_id === conversationId && message.sender_id !== this.currentUserId).map((message) => message.id).filter(Boolean);
        if (incomingIds.length && this.privacyPrefs.read_receipts_enabled !== false) {
            const receipts = incomingIds.map((message_id) => ({ message_id, user_id: this.currentUserId }));
            const { error } = await supabaseClient.from('message_reads').upsert(receipts, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
            if (error) console.warn('Confirmation de lecture non enregistrée :', error.message);
        }
        // last_read_at reste nécessaire au calcul interne des messages non lus.
        await supabaseClient
            .from('conversation_members')
            .update({ last_read_at: new Date().toISOString() })
            .eq('conversation_id', conversationId)
            .eq('user_id', this.currentUserId);
    },

    // =========================================================================
    // ABONNEMENT TEMPS RÉEL À LA CONVERSATION ACTIVE
    // =========================================================================
    subscribeToActiveConversation(conversationId) {
        this.messagesChannel = supabaseClient
            .channel(`chat-room-${conversationId}`, { config: { private: true } })
            .on(
                'broadcast',
                { event: 'typing' },
                ({ payload }) => {
                    this.handlePeerTypingEvent(payload);
                }
            )
            .on(
                'broadcast',
                { event: 'reaction' },
                ({ payload }) => {
                    if (!payload || !payload.message_id) return;
                    const msg = this.messages.find((m) => m.id === payload.message_id);
                    if (msg) {
                        msg.reactions = payload.reactions || {};
                    }
                    this.renderMessageReactions(payload.message_id, payload.reactions || {});
                }
            )
            .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reads' }, (payload) => {
                const receipt = payload.new;
                if (!receipt?.message_id) return;
                if (!this.readReceipts[receipt.message_id]) this.readReceipts[receipt.message_id] = [];
                const existing = this.readReceipts[receipt.message_id].find((r) => r.user_id === receipt.user_id);
                if (existing) Object.assign(existing, receipt);
                else this.readReceipts[receipt.message_id].push(receipt);
                this.updateReadIndicator(receipt.message_id);
            })
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'messages',
                    filter: `conversation_id=eq.${conversationId}`
                },
                async (payload) => {
                    const newMsg = payload.new;
                    if (newMsg.sender_id !== this.currentUserId) {
                        this.isPeerTyping = false;
                        AppController.updateActivePeerHeaderStatus();
                    }

                    if (!this.messages.some((m) => m.id === newMsg.id)) {
                        this.messages.push(newMsg);
                        this.appendMessageElement(newMsg, true);
                    }

                    if (newMsg.sender_id !== this.currentUserId) {
                        await this.markMessagesAsRead(conversationId);
                    }
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'messages',
                    filter: `conversation_id=eq.${conversationId}`
                },
                (payload) => {
                    const updated = payload.new;
                    const idx = this.messages.findIndex((m) => m.id === updated.id);
                    if (idx !== -1) {
                        this.messages[idx] = updated;
                    }
                    const row = document.querySelector(`[data-message-id="${updated.id}"]`);
                    if (row) {
                        const textBody = row.querySelector('.msg-text-body');
                        if (textBody && updated.type === 'text') {
                            textBody.textContent = updated.content;
                        }
                        const indicator = row.querySelector(`[data-read-id="${updated.id}"]`);
                        if (indicator && updated.is_read) {
                            indicator.textContent = '✓✓';
                        }
                        if (updated.reactions) {
                            this.renderMessageReactions(updated.id, updated.reactions);
                        }
                    }
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'DELETE',
                    schema: 'public',
                    table: 'messages',
                    filter: `conversation_id=eq.${conversationId}`
                },
                (payload) => {
                    const deletedId = payload.old.id;
                    this.messages = this.messages.filter((m) => m.id !== deletedId);
                    document.querySelector(`[data-message-id="${deletedId}"]`)?.remove();
                }
            )
            .subscribe();
    },

    cleanup() {
        this.broadcastTyping(false);
        clearTimeout(this.typingTimeout);
        clearTimeout(this.peerTypingTimeout);
        this.isPeerTyping = false;
        document.querySelectorAll('.custom-audio-player audio').forEach((a) => a.pause());
        if (this.messagesChannel) {
            supabaseClient.removeChannel(this.messagesChannel);
            this.messagesChannel = null;
        }
        if (this.typingPeerChannel) {
            supabaseClient.removeChannel(this.typingPeerChannel);
            this.typingPeerChannel = null;
            this.typingPeerId = null;
        }
        // incomingNotificationsChannel et typingInboxChannel sont des canaux globaux :
        // ils doivent rester actifs quand l'utilisateur revient à la liste des discussions.
    }
};