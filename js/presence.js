/**
 * GESTION DE LA PRÉSENCE TEMPS RÉEL ET DES PRÉFÉRENCES DE VISIBILITÉ
 */
const PresenceModule = {
    channel: null,
    onlineUserIds: new Set(),
    currentUserId: null,
    heartbeatInterval: null,
    subscribed: false,
    tracked: false,
    privacyPrefs: {
        online_visibility: true,
        last_seen_visibility: true
    },

    async init(userId) {
        this.currentUserId = userId;
        await this.loadPrivacySettings();
        await this.updateLastSeen();

        this.channel = supabaseClient.channel('global-online-users', {
            config: { private: true, presence: { key: userId } }
        });

        this.channel
            .on('presence', { event: 'sync' }, () => {
                const state = this.channel.presenceState();
                this.onlineUserIds = new Set(Object.keys(state));
                this.notifyPresenceChanged();
            })
            .on('presence', { event: 'join' }, ({ key }) => {
                this.onlineUserIds.add(key);
                this.notifyPresenceChanged();
            })
            .on('presence', { event: 'leave' }, ({ key }) => {
                this.onlineUserIds.delete(key);
                this.notifyPresenceChanged();
            })
            .subscribe(async (status, err) => {
                if (status === 'SUBSCRIBED') {
                    this.subscribed = true;
                    await this.syncTracking();
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    this.subscribed = false;
                    this.tracked = false;
                    console.warn('Canal de présence indisponible :', status, err);
                }
            });

        this.heartbeatInterval = setInterval(() => {
            if (document.visibilityState === 'visible') this.updateLastSeen();
        }, 60000);

        this._visibilityHandler = () => {
            if (document.visibilityState === 'visible') {
                this.updateLastSeen();
                this.syncTracking();
            }
        };
        document.addEventListener('visibilitychange', this._visibilityHandler);
        window.addEventListener('beforeunload', () => this.cleanup(), { once: true });
    },

    async loadPrivacySettings() {
        try {
            const { data, error } = await supabaseClient
                .from('user_privacy_settings')
                .select('online_visibility,last_seen_visibility')
                .eq('user_id', this.currentUserId)
                .maybeSingle();
            if (error) throw error;
            if (data) this.privacyPrefs = { ...this.privacyPrefs, ...data };
        } catch (error) {
            console.warn('Préférences de présence indisponibles, valeurs par défaut utilisées :', error.message);
        }
    },

    async applyPrivacySettings(settings = {}) {
        this.privacyPrefs = { ...this.privacyPrefs, ...settings };
        await this.syncTracking();
        await this.updateLastSeen();
        this.notifyPresenceChanged();
    },

    async syncTracking() {
        if (!this.channel || !this.subscribed) return;
        if (this.privacyPrefs.online_visibility === false) {
            if (this.tracked) {
                await this.channel.untrack();
                this.tracked = false;
            }
            this.onlineUserIds.delete(this.currentUserId);
        } else if (!this.tracked) {
            const status = await this.channel.track({
                user_id: this.currentUserId,
                online_at: new Date().toISOString()
            });
            if (status === 'ok') this.tracked = true;
            else console.warn('Publication du statut en ligne impossible :', status);
        }
    },

    isOnline(userId) {
        return this.onlineUserIds.has(userId);
    },

    async updateLastSeen() {
        if (!this.currentUserId) return;
        const lastSeen = this.privacyPrefs.last_seen_visibility === false
            ? null
            : new Date().toISOString();
        const { error } = await supabaseClient
            .from('profiles')
            .update({ last_seen: lastSeen })
            .eq('id', this.currentUserId);
        if (error) console.warn('Mise à jour de la dernière connexion impossible :', error.message);
    },

    notifyPresenceChanged() {
        document.dispatchEvent(new CustomEvent('presence:updated', {
            detail: { onlineIds: this.onlineUserIds }
        }));
    },

    async cleanup() {
        if (this._visibilityHandler) {
            document.removeEventListener('visibilitychange', this._visibilityHandler);
            this._visibilityHandler = null;
        }
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
        await this.updateLastSeen();
        if (this.channel) {
            try {
                if (this.tracked) await this.channel.untrack();
                await supabaseClient.removeChannel(this.channel);
            } catch (error) {
                console.warn('Nettoyage de la présence incomplet :', error);
            }
            this.channel = null;
            this.subscribed = false;
            this.tracked = false;
        }
    }
};
