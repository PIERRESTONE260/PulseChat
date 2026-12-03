/**
 * MODULE SÉCURITÉ PULSECHAT : blocage, signalement, suppression de compte
 *
 * À placer dans : js/safety.js
 * À charger dans index.html APRÈS whatsapp-pro.js :
 *     <script src="js/safety.js"></script>
 *
 * Ce module crée lui-même ses boutons et ses fenêtres : aucune autre modification
 * de index.html n'est nécessaire. Il s'appuie sur les fonctions SQL de
 * migration_securite_v3.sql et v4 (blocked_users, report_user, delete_my_account).
 */

const SafetyModule = {
    currentUserId: null,
    blockedIds: new Set(),
    peerInView: null,   // contact dont le profil est ouvert
    peerInChat: null,   // contact de la discussion active

    REPORT_REASONS: [
        ['spam', 'Spam ou publicité'],
        ['harcelement', 'Harcèlement ou menaces'],
        ['contenu_inapproprie', 'Contenu inapproprié'],
        ['usurpation', 'Usurpation d’identité'],
        ['mineur_en_danger', 'Mineur en danger'],
        ['autre', 'Autre motif']
    ],

    async init() {
        const { data } = await supabaseClient.auth.getSession();
        const user = data?.session?.user;
        if (!user) return;

        this.currentUserId = user.id;
        this.injectStyles();
        this.injectPeerProfileButtons();
        this.injectReportModal();
        this.injectDeleteAccountUI();
        this.injectBlockedBanner();
        this.hookExistingModules();
        await this.loadBlocks();
    },

    // ------------------------------------------------------------------
    // CHARGEMENT DES BLOCAGES
    // ------------------------------------------------------------------
    async loadBlocks() {
        const { data, error } = await supabaseClient
            .from('blocked_users')
            .select('blocked_id')
            .eq('blocker_id', this.currentUserId);

        if (error) {
            console.error('Erreur chargement des blocages :', error);
            return;
        }
        this.blockedIds = new Set((data || []).map((row) => row.blocked_id));
        this.refreshChatState();
        this.refreshPeerProfileButtons();
    },

    isBlocked(userId) {
        return this.blockedIds.has(userId);
    },

    // ------------------------------------------------------------------
    // CONNEXION AVEC LES MODULES EXISTANTS (sans modifier leur code)
    // ------------------------------------------------------------------
    hookExistingModules() {
        // 1. Ouverture du profil d'un contact
        if (typeof ProfileModule !== 'undefined' && ProfileModule.openPeerProfileModal) {
            const originalOpenPeer = ProfileModule.openPeerProfileModal.bind(ProfileModule);
            ProfileModule.openPeerProfileModal = (peer) => {
                originalOpenPeer(peer);
                this.peerInView = peer || null;
                this.refreshPeerProfileButtons();
            };
        }

        // 2. Ouverture d'une discussion
        if (typeof AppController !== 'undefined' && AppController.openConversation) {
            const originalOpenConv = AppController.openConversation.bind(AppController);
            AppController.openConversation = async (conversationId, peer) => {
                const result = await originalOpenConv(conversationId, peer);
                this.peerInChat = peer || AppController.activePeer || null;
                this.refreshChatState();
                return result;
            };
        }

        // 3. Les utilisateurs bloqués n'apparaissent plus dans la recherche de contacts
        if (typeof UsersModule !== 'undefined' && UsersModule.renderUsersList) {
            const originalRender = UsersModule.renderUsersList.bind(UsersModule);
            UsersModule.renderUsersList = (users) => {
                originalRender((users || []).filter((u) => !this.isBlocked(u.id)));
            };
        }
    },

    // ------------------------------------------------------------------
    // INTERFACE : STYLES
    // ------------------------------------------------------------------
    injectStyles() {
        if (document.getElementById('safety-styles')) return;
        const style = document.createElement('style');
        style.id = 'safety-styles';
        style.textContent = `
            .safety-actions { display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:16px; width:100%; }
            .safety-btn { padding:9px 14px; border-radius:10px; border:1px solid rgba(128,128,128,.45); background:transparent; color:inherit; cursor:pointer; font:inherit; font-size:.9rem; }
            .safety-btn.danger { color:#dc2626; border-color:#dc2626; }
            .safety-btn:disabled { opacity:.6; cursor:not-allowed; }
            .safety-danger-zone { margin-top:20px; padding-top:16px; border-top:1px solid rgba(128,128,128,.3); }
            .safety-danger-zone p { font-size:.85rem; opacity:.8; margin:0 0 10px; }
            .blocked-banner { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 16px; background:rgba(220,38,38,.08); border-top:1px solid rgba(220,38,38,.3); font-size:.92rem; }
            .safety-note { font-size:.85rem; opacity:.8; margin:0 0 4px; }
        `;
        document.head.appendChild(style);
    },

    // ------------------------------------------------------------------
    // INTERFACE : BOUTONS BLOQUER / SIGNALER DANS LE PROFIL DU CONTACT
    // ------------------------------------------------------------------
    injectPeerProfileButtons() {
        const container = document.querySelector('#modal-peer-profile .peer-profile-view');
        if (!container || document.getElementById('safety-peer-actions')) return;

        const wrap = document.createElement('div');
        wrap.id = 'safety-peer-actions';
        wrap.className = 'safety-actions';
        wrap.innerHTML = `
            <button type="button" id="btn-block-peer" class="safety-btn danger">Bloquer</button>
            <button type="button" id="btn-report-peer" class="safety-btn">Signaler</button>
        `;
        container.appendChild(wrap);

        document.getElementById('btn-block-peer').addEventListener('click', () => this.toggleBlock(this.peerInView));
        document.getElementById('btn-report-peer').addEventListener('click', () => this.openReportModal(this.peerInView));
    },

    refreshPeerProfileButtons() {
        const blockBtn = document.getElementById('btn-block-peer');
        if (!blockBtn || !this.peerInView) return;
        blockBtn.textContent = this.isBlocked(this.peerInView.id) ? 'Débloquer' : 'Bloquer';
    },

    // ------------------------------------------------------------------
    // INTERFACE : BANDEAU « CONTACT BLOQUÉ » DANS LA DISCUSSION
    // ------------------------------------------------------------------
    injectBlockedBanner() {
        const footer = document.getElementById('chat-footer-bar');
        if (!footer || document.getElementById('blocked-banner')) return;

        const banner = document.createElement('div');
        banner.id = 'blocked-banner';
        banner.className = 'blocked-banner hidden';
        banner.innerHTML = `
            <span>Vous avez bloqué ce contact.</span>
            <button type="button" id="btn-unblock-banner" class="safety-btn">Débloquer</button>
        `;
        footer.parentNode.insertBefore(banner, footer);

        document.getElementById('btn-unblock-banner').addEventListener('click', () => {
            const peer = this.peerInChat || (typeof AppController !== 'undefined' ? AppController.activePeer : null);
            if (peer) this.setBlocked(peer, false);
        });
    },

    refreshChatState() {
        const banner = document.getElementById('blocked-banner');
        const footer = document.getElementById('chat-footer-bar');
        if (!banner || !footer) return;

        const peer = this.peerInChat || (typeof AppController !== 'undefined' ? AppController.activePeer : null);
        const blocked = Boolean(peer && this.isBlocked(peer.id));

        banner.classList.toggle('hidden', !blocked);
        footer.classList.toggle('hidden', blocked);
    },

    // ------------------------------------------------------------------
    // BLOCAGE
    // ------------------------------------------------------------------
    async toggleBlock(peer) {
        if (!peer) return;
        const blocked = this.isBlocked(peer.id);

        if (!blocked) {
            const ok = window.confirm(
                `Bloquer ${peer.full_name || 'ce contact'} ?\n\nVous ne pourrez plus échanger de messages avec cette personne.`
            );
            if (!ok) return;
        }
        await this.setBlocked(peer, !blocked);
    },

    async setBlocked(peer, shouldBlock) {
        try {
            if (shouldBlock) {
                const { error } = await supabaseClient
                    .from('blocked_users')
                    .insert({ blocker_id: this.currentUserId, blocked_id: peer.id });
                if (error && error.code !== '23505') throw error; // 23505 = déjà bloqué
                this.blockedIds.add(peer.id);
            } else {
                const { error } = await supabaseClient
                    .from('blocked_users')
                    .delete()
                    .eq('blocker_id', this.currentUserId)
                    .eq('blocked_id', peer.id);
                if (error) throw error;
                this.blockedIds.delete(peer.id);
            }

            this.refreshChatState();
            this.refreshPeerProfileButtons();
        } catch (err) {
            console.error('Erreur blocage :', err);
            window.alert("Impossible de modifier le blocage pour le moment. Vérifiez votre connexion et réessayez.");
        }
    },

    // ------------------------------------------------------------------
    // SIGNALEMENT
    // ------------------------------------------------------------------
    injectReportModal() {
        if (document.getElementById('modal-report')) return;

        const options = this.REPORT_REASONS
            .map(([value, label]) => `<option value="${value}">${label}</option>`)
            .join('');

        const modal = document.createElement('div');
        modal.id = 'modal-report';
        modal.className = 'modal-backdrop hidden';
        modal.innerHTML = `
            <div class="modal-card">
                <div class="modal-header">
                    <h3>Signaler</h3>
                    <button type="button" class="modal-close" id="btn-close-report">&times;</button>
                </div>
                <div class="modal-body stacked-form">
                    <p id="report-target-label" class="safety-note"></p>
                    <label>
                        <span>Motif</span>
                        <select id="report-reason">${options}</select>
                    </label>
                    <label>
                        <span>Détails (facultatif)</span>
                        <textarea id="report-details" rows="3" maxlength="500" placeholder="Expliquez brièvement ce qui s'est passé…"></textarea>
                    </label>
                    <div id="report-alert" class="alert hidden"></div>
                    <button type="button" id="btn-submit-report" class="btn-primary">Envoyer le signalement</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('btn-close-report').addEventListener('click', () => this.closeReportModal());
        document.getElementById('btn-submit-report').addEventListener('click', () => this.submitReport());
    },

    openReportModal(peer) {
        if (!peer) return;
        this.reportTarget = peer;
        document.getElementById('report-target-label').textContent =
            `Vous signalez ${peer.full_name || 'cet utilisateur'} (@${peer.username || ''}).`;
        document.getElementById('report-reason').value = 'spam';
        document.getElementById('report-details').value = '';
        document.getElementById('report-alert').classList.add('hidden');
        document.getElementById('btn-submit-report').disabled = false;
        document.getElementById('modal-report').classList.remove('hidden');
    },

    closeReportModal() {
        document.getElementById('modal-report')?.classList.add('hidden');
    },

    showReportAlert(message, type) {
        const box = document.getElementById('report-alert');
        box.textContent = message;
        box.className = `alert alert-${type}`;
        box.classList.remove('hidden');
    },

    async submitReport() {
        const peer = this.reportTarget;
        if (!peer) return;

        const btn = document.getElementById('btn-submit-report');
        btn.disabled = true;

        try {
            const { error } = await supabaseClient.rpc('report_user', {
                target_user_id: peer.id,
                report_reason: document.getElementById('report-reason').value,
                report_details: document.getElementById('report-details').value.trim(),
                target_message_id: null
            });
            if (error) throw error;

            this.showReportAlert('Merci. Votre signalement a bien été envoyé.', 'success');
            setTimeout(() => this.closeReportModal(), 1400);
        } catch (err) {
            console.error('Erreur signalement :', err);
            this.showReportAlert(err.message || "Impossible d'envoyer le signalement.", 'error');
            btn.disabled = false;
        }
    },

    // ------------------------------------------------------------------
    // SUPPRESSION DE COMPTE
    // ------------------------------------------------------------------
    injectDeleteAccountUI() {
        const body = document.querySelector('#modal-profile .modal-body');
        if (!body || document.getElementById('btn-open-delete-account')) return;

        const zone = document.createElement('div');
        zone.className = 'safety-danger-zone';
        zone.innerHTML = `
            <p>Supprimer définitivement votre compte, vos messages et vos fichiers.</p>
            <button type="button" id="btn-open-delete-account" class="safety-btn danger">Supprimer mon compte</button>
        `;
        body.appendChild(zone);

        const modal = document.createElement('div');
        modal.id = 'modal-delete-account';
        modal.className = 'modal-backdrop hidden';
        modal.innerHTML = `
            <div class="modal-card">
                <div class="modal-header">
                    <h3>Supprimer mon compte</h3>
                    <button type="button" class="modal-close" id="btn-close-delete-account">&times;</button>
                </div>
                <div class="modal-body stacked-form">
                    <p class="safety-note">Cette action est <strong>définitive</strong> : votre profil, vos messages, vos statuts et vos fichiers seront supprimés et ne pourront pas être récupérés.</p>
                    <label>
                        <span>Tapez SUPPRIMER pour confirmer</span>
                        <input type="text" id="delete-account-confirm" autocomplete="off" autocapitalize="characters">
                    </label>
                    <div id="delete-account-alert" class="alert hidden"></div>
                    <button type="button" id="btn-confirm-delete-account" class="safety-btn danger" disabled>Supprimer définitivement</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const input = document.getElementById('delete-account-confirm');
        const confirmBtn = document.getElementById('btn-confirm-delete-account');

        document.getElementById('btn-open-delete-account').addEventListener('click', () => {
            document.getElementById('modal-profile')?.classList.add('hidden');
            input.value = '';
            confirmBtn.disabled = true;
            document.getElementById('delete-account-alert').classList.add('hidden');
            modal.classList.remove('hidden');
        });
        document.getElementById('btn-close-delete-account').addEventListener('click', () => modal.classList.add('hidden'));
        input.addEventListener('input', () => {
            confirmBtn.disabled = input.value.trim().toUpperCase() !== 'SUPPRIMER';
        });
        confirmBtn.addEventListener('click', () => this.deleteAccount());
    },

    async removeUserFiles() {
        // Meilleur effort : supprime les fichiers rangés dans un dossier portant l'id de l'utilisateur.
        const uid = this.currentUserId;
        const folders = [uid, `${uid}/statuses`];

        for (const bucket of ['avatars', 'chat-media']) {
            for (const folder of folders) {
                try {
                    const { data: files } = await supabaseClient.storage
                        .from(bucket)
                        .list(folder, { limit: 1000 });

                    // Les sous-dossiers n'ont pas d'identifiant : on ne supprime que les fichiers
                    const paths = (files || [])
                        .filter((f) => f.id)
                        .map((f) => `${folder}/${f.name}`);

                    if (paths.length > 0) {
                        await supabaseClient.storage.from(bucket).remove(paths);
                    }
                } catch (err) {
                    console.warn(`Nettoyage du stockage "${bucket}/${folder}" ignoré :`, err);
                }
            }
        }
    },

    async deleteAccount() {
        const confirmBtn = document.getElementById('btn-confirm-delete-account');
        const alertBox = document.getElementById('delete-account-alert');
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Suppression en cours…';
        alertBox.classList.add('hidden');

        try {
            await this.removeUserFiles();

            const { error } = await supabaseClient.rpc('delete_my_account');
            if (error) throw error;

            try {
                if (typeof PresenceModule !== 'undefined') await PresenceModule.cleanup();
            } catch (e) { /* sans importance */ }

            await supabaseClient.auth.signOut({ scope: 'local' });
            window.location.replace('login.html');
        } catch (err) {
            console.error('Erreur suppression de compte :', err);
            alertBox.textContent = err.message || 'Impossible de supprimer le compte pour le moment.';
            alertBox.className = 'alert alert-error';
            alertBox.classList.remove('hidden');
            confirmBtn.disabled = false;
            confirmBtn.textContent = 'Supprimer définitivement';
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    SafetyModule.init().catch((err) => console.error('Erreur module sécurité :', err));
});
