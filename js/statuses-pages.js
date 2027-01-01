/**
 * PAGE DÉDIÉE STATUTS (TYPE WHATSAPP) :
 * - Page plein écran dédiée (#statuses-page)
 * - Visibilité réservée aux correspondants, appliquée par le serveur (règle RLS + migration_statuts_v6.sql)
 * - Section « Mes statuts » : l'auteur voit, ouvre et supprime ses propres publications
 * - Design V2 : anneau vu / non vu, lecteur plein écran avec barres de progression, palette de couleurs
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
    SEEN_KEY: 'pulsechat_seen_statuses_v1',
    seenIds: new Set(),
    PALETTE: ['#1d4ed8', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#16a34a', '#0891b2', '#334155'],
    _held: false,
    _holdTimer: null,
    groupedStatuses: [],
    activeGroupIndex: 0,
    activeStatusIndex: 0,
    statusChannel: null,
    _loadRequest: 0,
    _viewerRefreshTimer: null,
    _pendingSeenIds: new Set(),
    activeStatusFilter: 'all',

    async init(userId, profile = null) {
        this.currentUserId = userId;
        this.currentProfile = profile;
        this.loadSavedPhoneContacts();
        await this.loadSeen();
        this.bindEvents();
        this.enhanceComposer();
        this.ensureEmptyState();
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

    // Envoie uniquement les numéros explicitement sélectionnés par l'utilisateur.
    // Le RPC fait la correspondance côté serveur sans exposer les numéros des autres comptes.
    async syncStatusContacts() {
        const phoneDigits = [...this.phoneContactDigits]
            .map((value) => this.normalizeDigits(value))
            .filter((digits) => digits.length >= 6);

        if (!this.currentUserId) {
            throw new Error('Utilisateur non authentifié pour la synchronisation des contacts.');
        }

        const { error } = await supabaseClient.rpc('sync_status_contacts', {
            phone_digits: phoneDigits
        });

        if (error) {
            console.error('Erreur RPC sync_status_contacts :', error);
            throw error;
        }

        this._contactsSyncKey = phoneDigits.slice().sort().join(',');
        return true;
    },

    async importPhoneContacts() {
        const button = document.getElementById('btn-sync-phone-contacts');
        const statusEl = document.getElementById('contacts-sync-status');

        if (!navigator.contacts || typeof navigator.contacts.select !== 'function') {
            if (statusEl) {
                statusEl.textContent = 'La synchronisation des contacts n’est pas prise en charge par ce navigateur. Essayez Chrome sur Android.';
            }
            return false;
        }

        if (button) {
            button.disabled = true;
            button.textContent = 'Synchronisation…';
        }
        if (statusEl) statusEl.textContent = 'Sélectionnez les contacts à rechercher sur PulseChat.';

        try {
            const picked = await navigator.contacts.select(['name', 'tel'], { multiple: true });
            if (!Array.isArray(picked) || picked.length === 0) {
                if (statusEl) statusEl.textContent = 'Aucun contact sélectionné. Votre liste actuelle est conservée.';
                return false;
            }

            const imported = new Set();
            picked.forEach((contact) => {
                (contact.tel || []).forEach((num) => {
                    const digits = this.normalizeDigits(num);
                    if (digits.length >= 6) imported.add(digits);
                });
            });

            if (imported.size === 0) {
                if (statusEl) statusEl.textContent = 'Aucun numéro de téléphone valide dans la sélection.';
                return false;
            }

            imported.forEach((digits) => this.phoneContactDigits.add(digits));
            localStorage.setItem(
                'pulsechat_phone_contacts_v23',
                JSON.stringify([...this.phoneContactDigits])
            );

            await this.syncStatusContacts();
            if (statusEl) {
                statusEl.textContent = `${imported.size} numéro(s) ajouté(s). Vos correspondants PulseChat sont actualisés.`;
            }

            if (typeof UsersModule !== 'undefined') {
                await UsersModule.searchUsers(document.getElementById('user-search-input')?.value || '');
            }
            return true;
        } catch (err) {
            // Une annulation du sélecteur ne doit ni effacer ni modifier les contacts existants.
            if (statusEl) statusEl.textContent = 'Sélection annulée. Aucun changement effectué.';
            return false;
        } finally {
            if (button) {
                button.disabled = false;
                button.innerHTML = '<span aria-hidden="true">↻</span> Synchroniser';
            }
        }
    },

    openPage() {
        const page = document.getElementById('statuses-page');
        if (!page) return;

        const wasHidden = page.classList.contains('hidden');
        if (!wasHidden) return;

        page.classList.remove('hidden');
        if (window.innerWidth <= 768 &&
            !(window.history.state && window.history.state.statusesPageOpen)) {
            window.history.pushState({ ...(window.history.state || {}), statusesPageOpen: true }, '');
        }

        this.renderMyStatusHeader();
        this.loadStatuses();
    },

    closePage() {
        const page = document.getElementById('statuses-page');
        if (!page) return;

        // Le lecteur ne doit jamais rester affiché au-dessus d'une autre section.
        this.closeViewer();
        page.classList.add('hidden');
    },

    renderMyStatusHeader() {
        const subtitle = document.getElementById('my-status-subtitle');
        const viewBtn = document.getElementById('btn-view-my-statuses');
        const manageBtn = document.getElementById('btn-manage-my-statuses');
        const hasStatuses = this.myStatuses.length > 0;
        if (subtitle) {
            subtitle.textContent = hasStatuses
                ? `${this.myStatuses.length} publication(s) active(s) · expiration après 24 h`
                : 'Vos statuts actifs pendant 24 heures.';
        }
        if (viewBtn) viewBtn.disabled = !hasStatuses;
        if (manageBtn) manageBtn.disabled = !hasStatuses;
    },

    bindEvents() {
        // L'ouverture de l'onglet est centralisée dans AppController pour éviter
        // les doubles écouteurs et les doubles entrées dans l'historique mobile.

        document.getElementById('btn-back-from-statuses')?.addEventListener('click', () => {
            if (window.history.state && window.history.state.statusesPageOpen) {
                window.history.back();
            } else {
                this.closePage();
            }
        });

        window.addEventListener('popstate', () => {
            this.closeViewer();
            this.closePage();
        });

        const openComposer = () => {
            const studio = document.getElementById('status-studio-modal');
            const form = document.getElementById('status-composer-form');
            if (!studio || !form) return;
            studio.classList.remove('hidden');
            document.body.classList.add('status-studio-open');
            document.getElementById('status-poll-coming-soon')?.setAttribute('hidden', '');
            window.setTimeout(() => document.getElementById('status-text-input')?.focus(), 80);
        };
        document.getElementById('btn-floating-add-status')?.addEventListener('click', openComposer);
        document.getElementById('btn-close-status-studio')?.addEventListener('click', () => {
            document.getElementById('status-studio-modal')?.classList.add('hidden');
            document.body.classList.remove('status-studio-open');
        });
        document.querySelectorAll('[data-status-tool]').forEach((button) => {
            button.addEventListener('click', () => this.handleStudioTool(button.dataset.statusTool));
        });
        document.querySelectorAll('[data-status-emoji]').forEach((button) => {
            button.addEventListener('click', () => {
                const field = document.getElementById('status-text-input');
                if (!field) return;
                const start = field.selectionStart ?? field.value.length;
                const end = field.selectionEnd ?? field.value.length;
                const emoji = button.dataset.statusEmoji || '';
                field.setRangeText(emoji, start, end, 'end');
                field.dispatchEvent(new Event('input', { bubbles: true }));
                field.focus();
            });
        });
        document.getElementById('btn-status-audio-record')?.addEventListener('click', () => this.toggleStatusAudioRecording());
        document.getElementById('btn-view-my-statuses')?.addEventListener('click', () => this.openMyStatuses(0));
        document.getElementById('btn-manage-my-statuses')?.addEventListener('click', () => this.openManageMyStatuses());
        document.querySelectorAll('[data-status-filter]').forEach((button) => {
            button.addEventListener('click', () => {
                this.activeStatusFilter = button.dataset.statusFilter || 'all';
                document.querySelectorAll('[data-status-filter]').forEach((item) => {
                    const selected = item === button;
                    item.classList.toggle('active', selected);
                    item.setAttribute('aria-pressed', String(selected));
                });
                this.renderContactsList();
            });
        });

        document.getElementById('status-composer-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.openPublicationPreview();
        });

        document.getElementById('btn-close-status-viewer')?.addEventListener('click', () => {
            this.closeViewer();
        });

        document.getElementById('btn-prev-status')?.addEventListener('click', () => {
            this.stepViewer(-1);
        });

        document.getElementById('btn-next-status')?.addEventListener('click', () => {
            this.stepViewer(1);
        });
    },

    openPollEditor() {
        let editor = document.getElementById('pulse-status-poll-editor');
        if (!editor) {
            editor = document.createElement('section');
            editor.id = 'pulse-status-poll-editor'; editor.className = 'pulse-status-poll-editor';
            editor.innerHTML = '<label for="pulse-poll-question">Question du sondage</label><input id="pulse-poll-question" maxlength="180" placeholder="Posez votre question"><div id="pulse-poll-options"><input class="pulse-poll-option" maxlength="80" placeholder="Option 1"><input class="pulse-poll-option" maxlength="80" placeholder="Option 2"></div><button type="button" id="pulse-poll-add-option">＋ Ajouter une option</button><button type="button" id="pulse-poll-remove">Retirer le sondage</button><small>Un vote par personne, modifiable pendant la durée du statut.</small>';
            document.getElementById('status-composer-form')?.appendChild(editor);
            editor.querySelector('#pulse-poll-add-option').addEventListener('click', () => { const list=editor.querySelector('#pulse-poll-options'); if(list.children.length>=6)return; const input=document.createElement('input'); input.className='pulse-poll-option'; input.maxLength=80; input.placeholder='Option '+(list.children.length+1); list.appendChild(input); });
            editor.querySelector('#pulse-poll-remove').addEventListener('click', () => { editor.hidden=true; editor.querySelector('#pulse-poll-question').value=''; editor.querySelectorAll('.pulse-poll-option').forEach((input,index)=>{input.value='';if(index>1)input.remove();}); });
        }
        editor.hidden=false; document.getElementById('status-poll-coming-soon')?.setAttribute('hidden',''); document.getElementById('pulse-poll-question')?.focus();
    },
    readPendingPoll() {
        const editor=document.getElementById('pulse-status-poll-editor'); if(!editor || editor.hidden)return null;
        const question=(editor.querySelector('#pulse-poll-question')?.value||'').trim();
        const options=[...editor.querySelectorAll('.pulse-poll-option')].map(input=>input.value.trim()).filter(Boolean);
        if(!question&&!options.length)return null;
        if(!question||options.length<2||options.length>6)throw new Error('Un sondage exige une question et 2 à 6 options.');
        if(new Set(options.map(v=>v.toLocaleLowerCase())).size!==options.length)throw new Error('Les options doivent être différentes.');
        return {question,options};
    },
    async attachPollToStatus(statusId,poll) {
        const {data,error}=await supabaseClient.from('user_status_polls').insert({status_id:statusId,question:poll.question}).select('id').single(); if(error)throw error;
        const result=await supabaseClient.from('user_status_poll_options').insert(poll.options.map((label,position)=>({poll_id:data.id,label,position}))); if(result.error)throw result.error;
    },
    async renderStatusPoll(status,bodyEl,isMine) {
        if(!status?.id||!bodyEl?.isConnected)return;
        const {data:poll,error}=await supabaseClient.from('user_status_polls').select('id,question').eq('status_id',status.id).maybeSingle(); if(error||!poll||!bodyEl.isConnected)return;
        const {data,error:resultError}=await supabaseClient.rpc('get_user_status_poll_results',{p_poll_id:poll.id}); if(resultError||!data||!bodyEl.isConnected)return;
        const card=document.createElement('section'); card.className='pulse-status-poll-card';
        const heading=document.createElement('div'); heading.className='pulse-status-poll-heading';
        const title=document.createElement('strong'); title.textContent=poll.question;
        const toggle=document.createElement('button'); toggle.type='button'; toggle.className='pulse-status-poll-toggle'; toggle.textContent='Replier le sondage'; toggle.setAttribute('aria-expanded','true');
        const choices=document.createElement('div'); choices.className='pulse-status-poll-choices';
        toggle.addEventListener('click',()=>{const collapsed=!choices.hidden;choices.hidden=collapsed;toggle.textContent=collapsed?'Déplier le sondage':'Replier le sondage';toggle.setAttribute('aria-expanded',String(!collapsed));});
        heading.append(title,toggle); card.appendChild(heading);
        (data.options||[]).forEach(option=>{
            const button=document.createElement('button'); button.type='button'; button.className='pulse-status-poll-choice';
            const label=document.createElement('span'); label.textContent=option.label; const stats=document.createElement('span'); stats.className='pulse-status-poll-stats';
            stats.textContent=(data.my_vote||isMine)?option.percent+'% · '+option.votes:'Voter'; button.append(label,stats);
            if(data.my_vote||isMine){button.disabled=true;const bar=document.createElement('i');bar.style.width=option.percent+'%';button.appendChild(bar);}
            else button.addEventListener('click',async()=>{button.disabled=true;const {data:updated,error:voteError}=await supabaseClient.rpc('cast_user_status_poll_vote',{p_poll_id:poll.id,p_option_id:option.id});if(voteError){button.disabled=false;alert('Vote impossible : '+voteError.message);return;}card.querySelectorAll('.pulse-status-poll-choice').forEach((choice,index)=>{choice.disabled=true;const item=updated.options[index];choice.querySelector('.pulse-status-poll-stats').textContent=item.percent+'% · '+item.votes;const bar=document.createElement('i');bar.style.width=item.percent+'%';choice.appendChild(bar);});card.querySelector('.pulse-status-poll-total').textContent=updated.total+' vote(s)';});
            choices.appendChild(button);
        });
        const total=document.createElement('small');total.className='pulse-status-poll-total';total.textContent=data.total+' vote(s)';choices.appendChild(total);
        card.appendChild(choices); bodyEl.appendChild(card);
    },
    handleStudioTool(tool) {
        const input = document.getElementById('status-media-input');
        const text = document.getElementById('status-text-input');
        const pollNotice = document.getElementById('status-poll-coming-soon');
        if (pollNotice) pollNotice.hidden = tool !== 'poll';
        if (tool === 'text') {
            text?.focus();
            return;
        }
        if (tool === 'poll') { this.openPollEditor(); return; }
        if (tool === 'video-studio') {
            document.getElementById('status-studio-modal')?.classList.add('hidden');
            document.body.classList.remove('status-studio-open');
            window.PulseVideoStudio?.open();
            return;
        }
        if (!input) return;
        input.removeAttribute('capture');
        if (tool === 'camera') {
            this.openPhoneCamera();
            return;
        }
        if (tool === 'photo' || tool === 'sticker') input.accept = 'image/*';
        else if (tool === 'video') input.accept = 'video/*';
        else if (tool === 'audio' || tool === 'music') input.accept = 'audio/*';
        else if (tool === 'gif') input.accept = 'image/gif';
        else input.accept = 'image/*,video/*,audio/*';
        input.click();
    },

    addCapturedMedia(blob, name, type) {
        const input = document.getElementById('status-media-input');
        if (!input || !blob) return;
        const file = new File([blob], name, { type: type || blob.type || 'application/octet-stream' });
        const transfer = new DataTransfer();
        Array.from(input.files || []).forEach((item) => transfer.items.add(item));
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    },

    async openPhoneCamera() {
        if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
            const input = document.getElementById('status-media-input');
            if (input) {
                input.accept = 'image/*,video/*';
                input.setAttribute('capture', 'environment');
                input.click();
            }
            return;
        }
        let modal = document.getElementById('pulse-status-camera');
        if (!modal) {
            modal = document.createElement('section');
            modal.id = 'pulse-status-camera';
            modal.className = 'pulse-status-camera';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.innerHTML = `
                <header class="pulse-camera-header">
                    <button type="button" data-camera-close aria-label="Fermer">×</button>
                    <div><strong>Caméra PulseChat</strong><small>Cadrez votre moment</small></div>
                    <button type="button" data-camera-switch aria-label="Changer de caméra">↻</button>
                </header>
                <div class="pulse-camera-stage"><video autoplay playsinline muted></video><div class="pulse-camera-error" hidden></div></div>
                <footer class="pulse-camera-controls">
                    <button type="button" data-camera-record>Vidéo</button>
                    <button type="button" data-camera-capture aria-label="Prendre une photo">●</button>
                    <span data-camera-hint>Appuyez pour prendre une photo</span>
                </footer>`;
            document.body.appendChild(modal);
            modal.querySelector('[data-camera-close]').addEventListener('click', () => this.closePhoneCamera());
            modal.querySelector('[data-camera-capture]').addEventListener('click', () => this.captureCameraPhoto());
            modal.querySelector('[data-camera-record]').addEventListener('click', () => this.toggleCameraRecording());
            modal.querySelector('[data-camera-switch]').addEventListener('click', () => this.switchCamera());
        }
        modal.classList.add('is-open');
        this._cameraFacing = this._cameraFacing || 'environment';
        await this.startCameraStream();
    },

    async startCameraStream() {
        const modal = document.getElementById('pulse-status-camera');
        const video = modal?.querySelector('video');
        const error = modal?.querySelector('.pulse-camera-error');
        if (!modal || !video) return;
        try {
            if (this._cameraStream) this._cameraStream.getTracks().forEach((track) => track.stop());
            this._cameraStream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: { ideal: this._cameraFacing }, width: { ideal: 1080 }, height: { ideal: 1920 } }
            });
            video.srcObject = this._cameraStream;
            await video.play();
            if (error) error.hidden = true;
        } catch (err) {
            console.warn('[Pulse Status] Accès caméra refusé ou indisponible :', err);
            if (error) {
                error.hidden = false;
                error.textContent = 'Impossible d’ouvrir la caméra. Vérifiez l’autorisation caméra de votre navigateur.';
            }
        }
    },

    async switchCamera() {
        this._cameraFacing = this._cameraFacing === 'user' ? 'environment' : 'user';
        await this.startCameraStream();
    },

    captureCameraPhoto() {
        const video = document.querySelector('#pulse-status-camera video');
        if (!video || !video.videoWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
            if (blob) {
                this.addCapturedMedia(blob, `pulse-status-photo-${Date.now()}.jpg`, 'image/jpeg');
                this.closePhoneCamera();
            }
        }, 'image/jpeg', .92);
    },

    toggleCameraRecording() {
        const button = document.querySelector('#pulse-status-camera [data-camera-record]');
        const hint = document.querySelector('#pulse-status-camera [data-camera-hint]');
        if (this._cameraRecorder?.state === 'recording') {
            this._cameraRecorder.stop();
            if (button) button.textContent = 'Vidéo';
            if (hint) hint.textContent = 'Vidéo ajoutée à votre aperçu…';
            return;
        }
        if (!this._cameraStream || typeof MediaRecorder === 'undefined') {
            if (hint) hint.textContent = 'Enregistrement vidéo non pris en charge sur cet appareil.';
            return;
        }
        try {
            const mimeType = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm']
                .find((type) => MediaRecorder.isTypeSupported(type)) || '';
            this._cameraChunks = [];
            this._cameraRecorder = new MediaRecorder(this._cameraStream, mimeType ? { mimeType } : undefined);
            this._cameraRecorder.addEventListener('dataavailable', (event) => {
                if (event.data?.size) this._cameraChunks.push(event.data);
            });
            this._cameraRecorder.addEventListener('stop', () => {
                const type = this._cameraRecorder.mimeType || 'video/webm';
                const blob = new Blob(this._cameraChunks, { type });
                this.addCapturedMedia(blob, `pulse-status-video-${Date.now()}.${type.includes('mp4') ? 'mp4' : 'webm'}`, type);
                if (hint) hint.textContent = 'Vidéo ajoutée à votre aperçu.';
            });
            this._cameraRecorder.start();
            if (button) button.textContent = '■ Arrêter';
            if (hint) hint.textContent = 'Enregistrement en cours…';
        } catch (err) {
            console.warn('[Pulse Status] Enregistrement caméra impossible :', err);
            if (hint) hint.textContent = 'Impossible de démarrer la vidéo.';
        }
    },

    closePhoneCamera() {
        const modal = document.getElementById('pulse-status-camera');
        if (this._cameraRecorder?.state === 'recording') this._cameraRecorder.stop();
        if (this._cameraStream) this._cameraStream.getTracks().forEach((track) => track.stop());
        this._cameraStream = null;
        if (modal) modal.classList.remove('is-open');
    },

    openPublicationPreview() {
        const text = (document.getElementById('status-text-input')?.value || '').trim();
        const files = Array.from(document.getElementById('status-media-input')?.files || []);
        if (!text && !files.length) {
            alert('Ajoutez un texte ou un média avant de continuer.');
            return;
        }
        let modal = document.getElementById('pulse-status-publication-preview');
        if (!modal) {
            modal = document.createElement('section');
            modal.id = 'pulse-status-publication-preview';
            modal.className = 'pulse-status-preview-modal';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.innerHTML = `
                <header class="pulse-preview-header">
                    <button type="button" data-preview-back>← Modifier</button>
                    <div><strong>Aperçu de publication</strong><small>Voici exactement ce qui sera partagé</small></div>
                    <span>APERÇU</span>
                </header>
                <div class="pulse-preview-scroll"><div class="pulse-preview-stage"></div></div>
                <footer class="pulse-preview-footer">
                    <button type="button" class="pulse-preview-edit" data-preview-back>Modifier</button>
                    <button type="button" class="pulse-preview-publish" data-preview-publish><span>Publier le statut</span><span aria-hidden="true">↗</span></button>
                </footer>`;
            document.body.appendChild(modal);
            modal.querySelectorAll('[data-preview-back]').forEach((button) => button.addEventListener('click', () => modal.classList.remove('is-open')));
            modal.querySelector('[data-preview-publish]').addEventListener('click', async () => {
                modal.classList.remove('is-open');
                await this.publishStatus();
            });
        }
        const stage = modal.querySelector('.pulse-preview-stage');
        stage.replaceChildren();
        const bg = document.getElementById('status-bg-color')?.value || '#1d4ed8';
        const card = document.createElement('article');
        card.className = 'pulse-preview-card';
        if (text) {
            const textBlock = document.createElement('div');
            textBlock.className = 'pulse-preview-text';
            textBlock.style.background = bg;
            textBlock.textContent = text;
            card.appendChild(textBlock);
        }
        const pairedImageIndex = files.findIndex((file) => file.type.startsWith('image/'));
        const pairedAudioIndex = files.findIndex((file) => file.type.startsWith('audio/'));
        const hasPhotoMusicPair = pairedImageIndex >= 0 && pairedAudioIndex >= 0;
        files.forEach((file, index) => {
            if (hasPhotoMusicPair && index === pairedAudioIndex) return;
            const item = document.createElement('div');
            item.className = 'pulse-preview-media';
            if (hasPhotoMusicPair && index === pairedImageIndex) {
                item.classList.add('has-background-music');
                const image = document.createElement('img');
                image.alt = 'Image du statut avec musique';
                image.src = URL.createObjectURL(file);
                item.appendChild(image);
                const musicBar = document.createElement('div');
                musicBar.className = 'pulse-preview-music-bar';
                const musicLabel = document.createElement('span');
                musicLabel.textContent = '♫ Musique de fond';
                musicBar.appendChild(musicLabel);
                const audio = document.createElement('audio');
                audio.src = URL.createObjectURL(files[pairedAudioIndex]);
                audio.controls = true;
                audio.preload = 'metadata';
                musicBar.appendChild(audio);
                item.appendChild(musicBar);
                const removePair = document.createElement('button');
                removePair.type = 'button';
                removePair.className = 'pulse-preview-remove';
                removePair.textContent = 'Retirer le duo';
                removePair.addEventListener('click', () => {
                    const input = document.getElementById('status-media-input');
                    const transfer = new DataTransfer();
                    Array.from(input.files || []).forEach((current, currentIndex) => {
                        if (currentIndex !== pairedImageIndex && currentIndex !== pairedAudioIndex) transfer.items.add(current);
                    });
                    input.files = transfer.files;
                    modal.classList.remove('is-open');
                    this.openPublicationPreview();
                });
                item.appendChild(removePair);
                card.appendChild(item);
                return;
            }
            if (file.type.startsWith('image/')) {
                const image = document.createElement('img');
                image.alt = 'Aperçu de la photo';
                image.src = URL.createObjectURL(file);
                item.appendChild(image);
            } else if (file.type.startsWith('video/')) {
                const video = document.createElement('video');
                video.src = URL.createObjectURL(file);
                video.controls = true;
                video.playsInline = true;
                item.appendChild(video);
            } else if (file.type.startsWith('audio/')) {
                const audio = document.createElement('audio');
                audio.src = URL.createObjectURL(file);
                audio.controls = true;
                item.appendChild(audio);
                const label = document.createElement('span');
                label.textContent = file.name || 'Fichier audio';
                item.appendChild(label);
            } else {
                const label = document.createElement('p');
                label.textContent = file.name;
                item.appendChild(label);
            }
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'pulse-preview-remove';
            remove.textContent = 'Retirer';
            remove.addEventListener('click', () => {
                const input = document.getElementById('status-media-input');
                const transfer = new DataTransfer();
                Array.from(input.files || []).forEach((current, currentIndex) => {
                    if (currentIndex !== index) transfer.items.add(current);
                });
                input.files = transfer.files;
                modal.classList.remove('is-open');
                this.openPublicationPreview();
            });
            item.appendChild(remove);
            card.appendChild(item);
        });
        if (!files.length && text) card.classList.add('text-only');
        stage.appendChild(card);
        modal.classList.add('is-open');
    },

    async toggleStatusAudioRecording() {
        const button = document.getElementById('btn-status-audio-record');
        const state = document.getElementById('status-audio-record-state');
        if (this._statusRecorder && this._statusRecorder.state === 'recording') {
            this._statusRecorder.stop();
            if (button) button.textContent = '● Enregistrer un audio';
            if (state) state.textContent = 'Finalisation de votre enregistrement…';
            return;
        }
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            if (state) state.textContent = 'L’enregistrement audio n’est pas pris en charge par ce navigateur.';
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const recorder = new MediaRecorder(stream);
            const chunks = [];
            recorder.addEventListener('dataavailable', (event) => {
                if (event.data?.size) chunks.push(event.data);
            });
            recorder.addEventListener('stop', () => {
                stream.getTracks().forEach((track) => track.stop());
                const type = recorder.mimeType || 'audio/webm';
                const blob = new Blob(chunks, { type });
                const file = new File([blob], 'pulse-status-audio.webm', { type });
                const transfer = new DataTransfer();
                Array.from(document.getElementById('status-media-input')?.files || []).forEach((existing) => transfer.items.add(existing));
                transfer.items.add(file);
                const input = document.getElementById('status-media-input');
                if (input) {
                    input.files = transfer.files;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
                if (state) state.textContent = 'Enregistrement ajouté à votre aperçu.';
            });
            this._statusRecorder = recorder;
            recorder.start();
            if (button) button.textContent = '■ Arrêter l’enregistrement';
            if (state) state.textContent = 'Enregistrement en cours…';
        } catch (error) {
            if (state) state.textContent = 'Accès au microphone refusé ou indisponible.';
            console.warn('[Statuses] Enregistrement audio impossible :', error);
        }
    },

    async publishStatus() {
        const textInput = document.getElementById('status-text-input');
        const bgInput = document.getElementById('status-bg-color');
        const fileInput = document.getElementById('status-media-input');
        const submitBtn = document.getElementById('btn-publish-status');
        const textContent = (textInput?.value || '').trim();
        const bgColor = bgInput?.value || '#1d4ed8';
        const files = Array.from(fileInput?.files || []);

        if (!textContent && files.length === 0) {
            alert('Écrivez un texte ou choisissez au moins un média pour publier un statut.');
            return;
        }
        let pollDraft; try { pollDraft=this.readPendingPoll(); } catch (error) { alert(error.message); return; }
        if (pollDraft && files.length>1) { alert('Avec un sondage, publiez un seul média à la fois.'); return; }
        if (!this.currentUserId) {
            alert('Votre session a expiré. Reconnectez-vous pour publier un statut.');
            return;
        }

        const allowedMimeTypes = [
            'image/jpeg', 'image/png', 'image/webp', 'image/gif',
            'video/mp4', 'video/webm', 'video/quicktime',
            'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg'
        ];
        const mimeByExtension = {
            jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
            webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4',
            webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg',
            m4a: 'audio/mp4', mp4a: 'audio/mp4', aac: 'audio/mp4',
            ogg: 'audio/ogg'
        };
        // Android et certains sélecteurs de fichiers renvoient des MIME M4A différents.
        const normalizedAudioMime = {
            'audio/x-m4a': 'audio/mp4',
            'audio/m4a': 'audio/mp4',
            'audio/x-mp4': 'audio/mp4',
            'audio/aac': 'audio/mp4'
        };
        const safeExtensions = {
            'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp', 'image/gif':'gif',
            'video/mp4':'mp4', 'video/webm':'webm', 'video/quicktime':'mov',
            'audio/webm':'webm', 'audio/mp4':'m4a', 'audio/mpeg':'mp3', 'audio/ogg':'ogg'
        };
        const prepared = files.map((file) => {
            const extension = file.name.split('.').pop()?.toLowerCase() || '';
            const detectedMime = normalizedAudioMime[file.type?.toLowerCase()] || file.type;
            const fileType = allowedMimeTypes.includes(detectedMime) ? detectedMime : (mimeByExtension[extension] || '');
            return { file, fileType };
        });
        const invalid = prepared.find(({ file, fileType }) => !fileType || file.size > 52428800);
        if (invalid) {
            alert(!invalid.fileType
                ? 'Format non pris en charge. Utilisez JPG/PNG/WEBP/GIF, MP4/WEBM/MOV ou MP3/M4A/OGG.'
                : 'Chaque média doit faire 50 Mo maximum.');
            return;
        }

        const imageItem = prepared.find(({ fileType }) => fileType.startsWith('image/'));
        const audioItem = prepared.find(({ fileType }) => fileType.startsWith('audio/'));
        const pairedImageAudio = imageItem && audioItem ? { image: imageItem, audio: audioItem } : null;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Publication…';
        }
        const uploadedPaths = [];
        const insertedStatusIds = [];
        const uploadOne = async ({ file, fileType }) => {
            const extension = safeExtensions[fileType];
            const filePath = this.currentUserId + '/statuses/' + Date.now() + '-' +
                Math.random().toString(36).slice(2, 9) + '.' + extension;

            // Certains sélecteurs Android conservent audio/x-m4a sur l'objet File,
            // même après normalisation. Créer un fichier avec le MIME canonique
            // empêche Storage d'envoyer le type Android non autorisé.
            const uploadFile = file.type?.toLowerCase() === fileType
                ? file
                : new File([file], file.name, {
                    type: fileType,
                    lastModified: file.lastModified || Date.now()
                });

            const { error } = await supabaseClient.storage.from('pulse-status-media').upload(filePath, uploadFile, {
                upsert: false, contentType: fileType, cacheControl: '3600'
            });
            if (error) throw error;
            uploadedPaths.push(filePath);
            return filePath;
        };
        const insertStatus = async (values) => {
            const { data, error } = await supabaseClient.from('user_statuses')
                .insert({
                    user_id: this.currentUserId,
                    content: textContent,
                    bg_color: bgColor,
                    ...values
                })
                .select('id')
                .single();
            if (error) throw error;
            if (data?.id) insertedStatusIds.push(data.id);
        };

        try {
            if (pairedImageAudio) {
                // Une ligne unique dans user_statuses : la photo est le média principal
                // et le fichier audio est attaché à cette même publication.
                const [imagePath, audioPath] = await Promise.all([
                    uploadOne(pairedImageAudio.image),
                    uploadOne(pairedImageAudio.audio)
                ]);
                await insertStatus({
                    media_type: 'image',
                    media_url: imagePath,
                    audio_url: audioPath
                });
            }

            for (const item of prepared) {
                if (pairedImageAudio && (item === imageItem || item === audioItem)) continue;
                const mediaType = item.fileType.startsWith('video/') ? 'video'
                    : item.fileType.startsWith('audio/') ? 'audio' : 'image';
                const mediaUrl = await uploadOne(item);
                await insertStatus({
                    media_type: mediaType,
                    media_url: mediaUrl,
                    audio_url: null
                });
            }

            if (!prepared.length) {
                await insertStatus({ media_type: 'text', media_url: null, audio_url: null });
            }
            if (pollDraft) { if (insertedStatusIds.length!==1) throw new Error('Le sondage doit être lié à un seul statut.'); await this.attachPollToStatus(insertedStatusIds[0],pollDraft); }

            if (textInput) textInput.value = '';
            const pollEditor=document.getElementById('pulse-status-poll-editor'); if(pollEditor)pollEditor.hidden=true;
            if (fileInput) fileInput.value = '';
            const preview = document.getElementById('status-media-preview');
            if (preview) preview.replaceChildren();
            document.getElementById('status-studio-modal')?.classList.add('hidden');
            document.body.classList.remove('status-studio-open');
            this.resetComposerUi();
            await this.loadStatuses();
        } catch (err) {
            if (insertedStatusIds.length) {
                try {
                    await supabaseClient.from('user_statuses').delete()
                        .eq('user_id', this.currentUserId).in('id', insertedStatusIds);
                } catch (rollbackError) {
                    console.warn('Annulation des statuts partiels impossible :', rollbackError);
                }
            }
            if (uploadedPaths.length) {
                try { await supabaseClient.storage.from('pulse-status-media').remove(uploadedPaths); }
                catch (cleanupError) { console.warn('Nettoyage des médias temporaires impossible :', cleanupError); }
            }
            console.error('Erreur publication statut :', err);
            const message = /audio_url/i.test(err?.message || '')
                ? 'La base Supabase doit recevoir la migration qui ajoute audio_url. Exécutez la nouvelle migration puis réessayez.'
                : (err?.message || 'erreur inconnue');
            alert(`Impossible de publier le statut : ${message}`);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Publier le statut';
            }
        }
    },

    // Envoie les numéros de contacts au serveur UNIQUEMENT pour retrouver les utilisateurs
    // PulseChat correspondants : aucun numéro n'est conservé, seuls les identifiants trouvés le sont.
    async syncStatusContacts() {
        const digits = [...this.phoneContactDigits].slice(0, 500);
        // Ne jamais effacer les correspondances déjà synchronisées si l'utilisateur
        // n'a pas importé de contacts sur cet appareil (liste locale vide).
        if (digits.length === 0) return;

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
        const requestId = ++this._loadRequest;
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
            if (requestId !== this._loadRequest) return;

            const all = await Promise.all((data || []).map(async (st) => {
                const remainingSeconds = Math.max(1, Math.floor((Date.parse(st.expires_at) - Date.now()) / 1000));
                const expiresIn = Math.min(3600, remainingSeconds);
                const result = { ...st };
                for (const [pathKey, urlKey, expiryKey] of [
                    ['media_url', 'media_url', 'media_url_expires_at'],
                    ['audio_url', 'audio_url', 'audio_url_expires_at']
                ]) {
                    const path = st[pathKey];
                    if (!path || /^https?:\/\//i.test(path)) continue;
                    const { data: signed, error: signError } = await supabaseClient.storage
                        .from('pulse-status-media').createSignedUrl(path, expiresIn);
                    if (signError || !signed?.signedUrl) {
                        console.warn('[Statuses] Média privé indisponible :', signError?.message || 'URL non générée');
                        result[urlKey] = null;
                        continue;
                    }
                    result[pathKey === 'media_url' ? 'media_path' : 'audio_path'] = path;
                    result[urlKey] = signed.signedUrl;
                    result[expiryKey] = Date.now() + expiresIn * 1000;
                }
                return result;
            }));
            if (requestId !== this._loadRequest) return;
            this.myStatuses = all.filter((st) => st.user_id === this.currentUserId);
            const others = all.filter((st) => st.user_id !== this.currentUserId);

            await this.ensureProfiles([...new Set(others.map((st) => st.user_id))]);
            if (requestId !== this._loadRequest) return;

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

            this.groupedStatuses = [...groupsByUser.values()];
            this.renderMyStatuses();
            this.renderContactsList();
        } catch (err) {
            if (requestId !== this._loadRequest) return;
            console.error('Erreur chargement statuts :', err);
            if (emptyEl) { emptyEl.textContent = 'Impossible de charger les statuts. Vérifiez votre connexion puis réessayez.'; emptyEl.classList.remove('hidden'); }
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

    renderMyStatuses() {
        const subtitleEl = document.getElementById('my-status-subtitle');
        const count = this.myStatuses.length;
        if (subtitleEl) {
            subtitleEl.textContent = count === 0
                ? 'Partagez un moment avec vos correspondants'
                : `${count} statut${count > 1 ? 's' : ''} actif${count > 1 ? 's' : ''} · appuyez sur Voir pour tout parcourir`;
        }

        const ring = document.getElementById('my-status-avatar-ring');
        if (ring) ring.classList.toggle('has-status', count > 0);

        // Aucun élément individuel n'est affiché dans le fil principal :
        // les publications restent regroupées derrière le profil de leur auteur.
        const oldList = document.getElementById('my-statuses-section');
        if (oldList) oldList.remove();

        this.renderMyStatusHeader();
    },

    openManageMyStatuses() {
        if (!this.myStatuses.length) return;

        let modal = document.getElementById('my-status-manage-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'my-status-manage-modal';
            modal.className = 'status-manage-modal';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-labelledby', 'my-status-manage-title');
            modal.innerHTML = `
                <section class="status-manage-panel">
                    <header class="status-manage-header">
                        <div><h2 id="my-status-manage-title">Gérer mes statuts</h2><p>Vos publications actives pendant 24 h</p></div>
                        <button type="button" class="status-manage-close" aria-label="Fermer">×</button>
                    </header>
                    <div class="status-manage-list" id="my-status-manage-list"></div>
                </section>`;
            document.body.appendChild(modal);
            modal.addEventListener('click', (event) => {
                if (event.target === modal || event.target.closest('.status-manage-close')) {
                    modal.classList.remove('is-open');
                    document.body.classList.remove('status-manage-open');
                }
            });
            modal.querySelector('#my-status-manage-list').addEventListener('click', async (event) => {
                const button = event.target.closest('[data-delete-managed-status]');
                if (!button) return;
                const status = this.myStatuses.find((item) => String(item.id) === button.dataset.deleteManagedStatus);
                if (status && await this.deleteMyStatus(status)) {
                    if (this.myStatuses.length) this.openManageMyStatuses();
                    else {
                        modal.classList.remove('is-open');
                        document.body.classList.remove('status-manage-open');
                    }
                }
            });
        }

        const list = modal.querySelector('#my-status-manage-list');
        list.replaceChildren();
        [...this.myStatuses].reverse().forEach((status) => {
            const row = document.createElement('article');
            row.className = 'status-manage-item';
            const thumb = document.createElement('div');
            thumb.className = 'status-manage-thumb';
            if (status.media_type === 'image' && status.media_url) {
                const image = document.createElement('img');
                image.src = status.media_url;
                image.alt = '';
                thumb.appendChild(image);
            } else {
                thumb.textContent = status.media_type === 'video' ? '▶' : status.media_type === 'audio' ? '♫' : 'Aa';
                thumb.style.background = /^#[0-9a-fA-F]{3,8}$/.test(status.bg_color || '') ? status.bg_color : '#245fe5';
            }
            const details = document.createElement('div');
            details.className = 'status-manage-details';
            const title = document.createElement('strong');
            title.textContent = status.content || (status.media_type === 'video' ? 'Vidéo' : status.media_type === 'image' ? 'Photo' : status.media_type === 'audio' ? 'Audio' : 'Statut texte');
            const expiry = document.createElement('span');
            expiry.textContent = this.formatExpiry(status.expires_at);
            details.append(title, expiry);
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'status-manage-delete';
            remove.textContent = 'Supprimer';
            remove.dataset.deleteManagedStatus = String(status.id);
            row.append(thumb, details, remove);
            list.appendChild(row);
        });
        modal.classList.add('is-open');
        document.body.classList.add('status-manage-open');
    },

    openMyStatuses(statusIdx = 0) {
        if (this.myStatuses.length === 0) return;
        this.viewerGroups = [{
            profile: {
                id: this.currentUserId,
                full_name: this.currentProfile?.full_name || 'Mon statut',
                avatar_url: this.currentProfile?.avatar_url || null
            },
            isMine: true,
            items: this.myStatuses
        }];
        this.openViewer(0, statusIdx);
    },

    async deleteMyStatus(st) {
        if (!window.confirm('Supprimer ce statut ? Vos correspondants ne pourront plus le voir.')) return false;

        try {
            let deleteQuery = supabaseClient
                .from('user_statuses')
                .delete()
                .eq('user_id', this.currentUserId);
            deleteQuery = st.id ? deleteQuery.eq('id', st.id) : deleteQuery.eq('created_at', st.created_at);

            const { error } = await deleteQuery;
            if (error) throw error;

            // Le chemin est conservé dans media_url en base ; les URL signées
            // ne servent qu'à l'affichage et ne sont jamais enregistrées.
            const pathsToRemove = [];
            for (const value of [st.media_path || st.media_url, st.audio_path || st.audio_url]) {
                if (!value) continue;
                try {
                    let path = value;
                    if (/^https?:\/\//i.test(path)) {
                        const marker = '/pulse-status-media/';
                        const pos = path.indexOf(marker);
                        path = pos === -1 ? '' : decodeURIComponent(path.substring(pos + marker.length).split('?')[0]);
                    }
                    if (path.startsWith(`${this.currentUserId}/`) && !path.includes('..')) pathsToRemove.push(path);
                } catch (e) {
                    console.warn('Chemin média invalide :', e);
                }
            }
            if (pathsToRemove.length) {
                try { await supabaseClient.storage.from('pulse-status-media').remove(pathsToRemove); }
                catch (e) { console.warn('Fichiers du statut non supprimés :', e); }
            }

            await this.loadStatuses();
            return true;
        } catch (err) {
            console.error('Erreur suppression statut :', err);
            alert(`Impossible de supprimer le statut : ${err?.message || 'erreur inconnue'}`);
            return false;
        }
    },

    // ------------------------------------------------------------------
    // VU / PAS VU (mémorisé sur l'appareil)
    // ------------------------------------------------------------------
    async loadSeen() {
        try {
            const raw = JSON.parse(localStorage.getItem(this.SEEN_KEY) || '[]');
            if (Array.isArray(raw)) raw.forEach((id) => this.seenIds.add(id));
        } catch {
            // Ignorer les erreurs de stockage local
        }

        // Synchronise les statuts déjà consultés entre les appareils du compte.
        if (this.currentUserId && typeof supabaseClient !== 'undefined') {
            try {
                const { data, error } = await supabaseClient.rpc('get_my_status_views');
                if (error) throw error;
                (data || []).forEach((row) => {
                    if (row.status_id) this.seenIds.add(row.status_id);
                });
                localStorage.setItem(this.SEEN_KEY, JSON.stringify([...this.seenIds].slice(-500)));
            } catch (error) {
                console.warn('[Statuses] Synchronisation des vues indisponible :', error.message);
            }
        }
    },

    markSeen(id) {
        if (!id || this.seenIds.has(id)) return;
        this.seenIds.add(id);
        try {
            localStorage.setItem(this.SEEN_KEY, JSON.stringify([...this.seenIds].slice(-500)));
        } catch {
            // Ignorer les erreurs de stockage local
        }
    },

    isGroupSeen(group) {
        return group.items.every((st) => this.seenIds.has(st.id));
    },

    async completeStatusView(statusId, group) {
        if (!statusId || !group || group.isMine || this.seenIds.has(statusId) || this._pendingSeenIds.has(statusId)) return;
        this._pendingSeenIds.add(statusId);
        try {
            if (!this.currentUserId || typeof supabaseClient === 'undefined') throw new Error('Session indisponible');
            const { error } = await supabaseClient.rpc('mark_status_view', { p_status_id: statusId });
            if (error) throw error;
            this.markSeen(statusId);
            this.renderContactsList();
        } catch (error) {
            console.warn('[Statuses] Enregistrement de la vue indisponible :', error.message);
        } finally {
            this._pendingSeenIds.delete(statusId);
        }
    },

    timeAgo(iso) {
        const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
        const minutes = Math.floor(diffMs / 60000);
        if (minutes < 1) return "À l'instant";
        if (minutes < 60) return `Il y a ${minutes} min`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `Il y a ${hours} h`;
        return 'Hier';
    },

    // ------------------------------------------------------------------
    // LISTE DES STATUTS DES CORRESPONDANTS
    // ------------------------------------------------------------------
    ensureEmptyState() {
        const emptyEl = document.getElementById('statuses-empty-state');
        if (!emptyEl) return;
        emptyEl.classList.add('status-empty-compact');
        emptyEl.dataset.enhanced = '1';
    },

    renderContactsList() {
        const listEl = document.getElementById('contacts-statuses-list');
        const emptyEl = document.getElementById('statuses-empty-state');
        if (!listEl) return;

        this.ensureEmptyState();
        listEl.innerHTML = '';

        // Mon profil reste toujours le premier élément du ruban horizontal,
        // même lorsqu'aucun statut n'a encore été publié.
        const ownName = this.currentProfile?.full_name || 'Mon statut';
        const ownTile = document.createElement('li');
        ownTile.className = 'status-contact-item status-own-tile';
        ownTile.tabIndex = 0;
        ownTile.setAttribute('role', 'button');
        ownTile.setAttribute('aria-label', this.myStatuses.length ? 'Voir mes statuts' : 'Ajouter un statut');
        const ownAvatar = document.createElement('div');
        ownAvatar.className = 'status-ring-wrap' + (this.myStatuses.length ? ' has-status' : '');
        const ownImage = this.currentProfile?.avatar_url;
        if (ownImage) {
            const img = document.createElement('img');
            img.className = 'avatar-img';
            img.alt = '';
            img.src = ownImage;
            ownAvatar.appendChild(img);
        } else {
            const initials = document.createElement('div');
            initials.className = 'avatar-initials';
            initials.textContent = (ownName[0] || 'M').toUpperCase();
            ownAvatar.appendChild(initials);
        }
        const plus = document.createElement('span');
        plus.className = 'status-own-plus';
        plus.textContent = '+';
        ownAvatar.appendChild(plus);
        const ownMeta = document.createElement('span');
        ownMeta.className = 'status-own-label';
        ownMeta.textContent = 'Mon statut';
        ownTile.append(ownAvatar, ownMeta);
        const openOwn = () => {
            if (this.myStatuses.length) this.openMyStatuses(0);
            else document.getElementById('btn-floating-add-status')?.click();
        };
        ownTile.addEventListener('click', openOwn);
        ownTile.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openOwn();
            }
        });
        listEl.appendChild(ownTile);

        const staticTitle = listEl.parentNode && listEl.parentNode.querySelector('.statuses-section-title');
        if (staticTitle) staticTitle.classList.add('hidden');

        const filteredGroups = this.groupedStatuses.map((group) => ({
            ...group,
            items: group.items.filter((status) => {
                if (this.activeStatusFilter === 'all') return true;
                return status.media_type === this.activeStatusFilter;
            })
        })).filter((group) => group.items.length > 0);

        if (filteredGroups.length === 0) {
            if (emptyEl) {
                emptyEl.textContent = this.activeStatusFilter === 'all'
                    ? 'Aucun statut récent de vos correspondants pour le moment.'
                    : 'Aucun statut dans cette catégorie pour le moment.';
                emptyEl.classList.remove('hidden');
            }
            return;
        }
        emptyEl?.classList.add('hidden');

        // Non vus d'abord, puis du plus récent au plus ancien
        filteredGroups.sort((a, b) => {
            const seenA = this.isGroupSeen(a) ? 1 : 0;
            const seenB = this.isGroupSeen(b) ? 1 : 0;
            if (seenA !== seenB) return seenA - seenB;
            const timeA = new Date(a.items[a.items.length - 1].created_at).getTime();
            const timeB = new Date(b.items[b.items.length - 1].created_at).getTime();
            return timeB - timeA;
        });

        let lastSection = null;

        filteredGroups.forEach((group) => {
            const seen = this.isGroupSeen(group);
            const sectionName = seen ? 'seen' : 'recent';

            if (sectionName !== lastSection) {
                lastSection = sectionName;
                const label = document.createElement('li');
                label.className = 'status-section-label';
                label.textContent = seen ? 'Déjà vus' : 'Mises à jour récentes';
                listEl.appendChild(label);
            }

            const name = group.profile.full_name || 'Correspondant';
            const latest = group.items[group.items.length - 1];
            const initials = typeof AppUtils?.getInitials === 'function'
                ? AppUtils.getInitials(name)
                : (name[0] || '?').toUpperCase();

            const avatarHtml = group.profile.avatar_url
                ? `<img src="${UsersModule.escapeHtml(group.profile.avatar_url)}" alt="" class="avatar-img">`
                : `<div class="avatar-initials">${UsersModule.escapeHtml(initials)}</div>`;

            const countLabel = group.items.length > 1 ? ` · ${group.items.length} mises à jour` : '';
            let preview = '';
            if (latest.media_type === 'image' && latest.media_url) {
                preview = `<img class="status-row-preview" src="${UsersModule.escapeHtml(latest.media_url)}" alt="">`;
            } else if (latest.media_type === 'video' && latest.media_url) {
                preview = '<span class="status-row-preview status-row-preview-icon">▶</span>';
            } else if (latest.media_type === 'audio') {
                preview = '<span class="status-row-preview status-row-preview-icon">♫</span>';
            } else {
                const bg = /^#[0-9a-fA-F]{3,8}$/.test(latest.bg_color || '') ? latest.bg_color : '#1d4ed8';
                preview = `<span class="status-row-preview status-row-preview-text" style="background:${bg}">Aa</span>`;
            }
            const previewText = latest.content || (latest.media_type === 'video' ? 'Vidéo' : latest.media_type === 'image' ? 'Photo' : latest.media_type === 'audio' ? 'Statut audio' : 'Statut');

            const li = document.createElement('li');
            li.className = 'status-contact-item';
            li.tabIndex = 0;
            li.setAttribute('role', 'button');
            li.setAttribute('aria-label', `Voir les statuts de ${name}`);
            li.innerHTML = `
                <div class="status-ring-wrap has-status${seen ? ' is-seen' : ''}">${avatarHtml}</div>
                <div class="list-item-body">
                    <span class="list-item-title">${UsersModule.escapeHtml(name)}</span>
                    <span class="list-item-sub">${UsersModule.escapeHtml(this.timeAgo(latest.created_at))}</span>
                    <span class="status-row-caption">${UsersModule.escapeHtml(previewText + countLabel)}</span>
                </div>
                ${preview}
            `;

            const openGroup = () => {
                this.viewerGroups = [group];
                this.openViewer(0, 0);
            };
            li.addEventListener('click', openGroup);
            li.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openGroup();
                }
            });

            listEl.appendChild(li);
        });
    },

    // ------------------------------------------------------------------
    // COMPOSITEUR : palette de couleurs, compteur, nom du fichier choisi
    // ------------------------------------------------------------------
    enhanceComposer() {
        const form = document.getElementById('status-composer-form');
        const textarea = document.getElementById('status-text-input');
        const bgInput = document.getElementById('status-bg-color');
        const fileInput = document.getElementById('status-media-input');
        if (!form || !textarea || !bgInput || form.dataset.enhanced) return;
        form.dataset.enhanced = '1';

        // Palette de couleurs (remplace le sélecteur de couleur du navigateur)
        const palette = document.createElement('div');
        palette.className = 'status-palette';
        this.PALETTE.forEach((color) => {
            const swatch = document.createElement('button');
            swatch.type = 'button';
            swatch.className = 'status-swatch';
            swatch.style.background = color;
            swatch.dataset.color = color;
            swatch.setAttribute('aria-label', `Couleur de fond ${color}`);
            swatch.addEventListener('click', () => {
                bgInput.value = color;
                this.applyComposerColor();
            });
            palette.appendChild(swatch);
        });
        bgInput.classList.add('hidden');
        if (bgInput.parentNode) bgInput.parentNode.insertBefore(palette, bgInput);
        this._palette = palette;

        // Compteur de caractères
        const counter = document.createElement('small');
        counter.className = 'status-counter';
        counter.textContent = `0/${textarea.maxLength > 0 ? textarea.maxLength : 200}`;
        textarea.insertAdjacentElement('afterend', counter);
        textarea.addEventListener('input', () => {
            counter.textContent = `${textarea.value.length}/${textarea.maxLength > 0 ? textarea.maxLength : 200}`;
        });
        this._counter = counter;

        // Nom du fichier choisi
        const fileName = document.createElement('small');
        fileName.className = 'status-file-name';
        if (fileInput && fileInput.closest('label')) {
            fileInput.closest('label').insertAdjacentElement('afterend', fileName);
        }
        fileInput?.addEventListener('change', () => {
            const files = Array.from(fileInput.files || []);
            // Restaure le sélecteur universel après un outil spécialisé
            // (caméra, photo, vidéo, audio ou GIF).
            fileInput.accept = 'image/*,video/*,audio/webm,audio/mp4,audio/mpeg,audio/ogg';
            fileInput.removeAttribute('capture');
            fileName.textContent = files.length
                ? `✓ ${files.length} média(s) sélectionné(s)`
                : '';
            const preview = document.getElementById('status-media-preview');
            if (!preview) return;
            preview.replaceChildren();
            files.forEach((file) => {
                const item = document.createElement('div');
                item.className = 'status-media-preview-item';
                const label = document.createElement('span');
                label.textContent = file.name;
                if (file.type.startsWith('image/')) {
                    const image = document.createElement('img');
                    image.alt = '';
                    image.src = URL.createObjectURL(file);
                    image.onload = () => URL.revokeObjectURL(image.src);
                    item.appendChild(image);
                } else {
                    const icon = document.createElement('span');
                    icon.className = 'status-media-preview-icon';
                    icon.textContent = file.type.startsWith('video/') ? '▶' : '♫';
                    item.appendChild(icon);
                }
                item.appendChild(label);
                preview.appendChild(item);
            });
        });
        this._fileName = fileName;
    },

    applyComposerColor() {
        const textarea = document.getElementById('status-text-input');
        const bgInput = document.getElementById('status-bg-color');
        if (!textarea || !bgInput) return;

        textarea.classList.add('is-colored');
        textarea.style.background = bgInput.value;

        if (this._palette) {
            this._palette.querySelectorAll('.status-swatch').forEach((sw) => {
                sw.classList.toggle('selected', sw.dataset.color === bgInput.value);
            });
        }
    },

    resetComposerUi() {
        const textarea = document.getElementById('status-text-input');
        const bgInput = document.getElementById('status-bg-color');

        if (textarea) {
            textarea.classList.remove('is-colored');
            textarea.style.background = '';
        }
        if (bgInput) bgInput.value = '#1d4ed8';
        if (this._counter) this._counter.textContent = `0/${textarea && textarea.maxLength > 0 ? textarea.maxLength : 200}`;
        if (this._fileName) this._fileName.textContent = '';
        if (this._palette) {
            this._palette.querySelectorAll('.status-swatch').forEach((sw) => sw.classList.remove('selected'));
        }
    },

    // ------------------------------------------------------------------
    // LECTEUR PLEIN ÉCRAN : barres de progression, appui gauche/droite,
    // maintien pour mettre en pause, passage automatique au suivant
    // ------------------------------------------------------------------
    ensureViewerShell() {
        const modal = document.getElementById('status-viewer-modal');
        if (!modal) return null;
        if (modal.dataset.shellReady) return modal;
        modal.dataset.shellReady = '1';

        const header = modal.querySelector('.status-viewer-header');
        const userBox = modal.querySelector('.status-viewer-user');
        if (header && userBox) {
            const avatar = document.createElement('div');
            avatar.className = 'svp-avatar';
            avatar.id = 'status-viewer-avatar';
            header.insertBefore(avatar, userBox);

            const del = document.createElement('button');
            del.type = 'button';
            del.id = 'btn-viewer-delete';
            del.className = 'svp-delete hidden';
            del.textContent = 'Supprimer';
            header.appendChild(del);

            del.addEventListener('click', async () => {
                const group = this.viewerGroups[this.activeGroupIndex];
                const st = group && group.items[this.activeStatusIndex];
                if (!group || !group.isMine || !st) return;

                modal.classList.add('paused');
                const ok = await this.deleteMyStatus(st);
                if (ok) {
                    this.closeViewer();
                } else {
                    modal.classList.remove('paused');
                }
            });
        }

        // Zones d'appui : tiers gauche = précédent, le reste = suivant
        const prevZone = document.createElement('div');
        prevZone.className = 'svp-zone prev';
        const nextZone = document.createElement('div');
        nextZone.className = 'svp-zone next';
        modal.appendChild(prevZone);
        modal.appendChild(nextZone);

        const setPaused = (on) => {
            modal.classList.toggle('paused', on);
            const media = modal.querySelector('video, audio');
            if (media) {
                if (on) {
                    media.pause();
                } else {
                    const p = media.play();
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                }
            }
        };

        [[prevZone, -1], [nextZone, 1]].forEach(([zone, delta]) => {
            zone.addEventListener('pointerdown', () => {
                this._held = false;
                clearTimeout(this._holdTimer);
                this._holdTimer = setTimeout(() => {
                    this._held = true;
                    setPaused(true);
                }, 220);
            });

            const release = () => {
                clearTimeout(this._holdTimer);
                if (this._held) setPaused(false);
            };
            zone.addEventListener('pointerup', release);
            zone.addEventListener('pointerleave', release);
            zone.addEventListener('pointercancel', release);

            zone.addEventListener('click', () => {
                if (this._held) {
                    this._held = false;
                    return;
                }
                this.stepViewer(delta);
            });
        });

        // Clavier (ordinateur)
        document.addEventListener('keydown', (e) => {
            if (modal.classList.contains('hidden')) return;
            if (e.key === 'Escape') this.closeViewer();
            if (e.key === 'ArrowRight') this.stepViewer(1);
            if (e.key === 'ArrowLeft') this.stepViewer(-1);
        });

        return modal;
    },

    buildProgress(total, activeIdx, manual, durationMs) {
        const bar = document.getElementById('status-viewer-progress');
        let activeFill = document.createElement('i');
        if (!bar) return activeFill;

        bar.innerHTML = '';
        for (let i = 0; i < total; i += 1) {
            const seg = document.createElement('div');
            seg.className = 'svp-seg' + (i < activeIdx ? ' done' : '') + (i === activeIdx ? ` active${manual ? ' manual' : ''}` : '');
            const fill = document.createElement('i');
            if (i === activeIdx) {
                seg.style.setProperty('--svp-dur', `${durationMs}ms`);
                activeFill = fill;
            }
            seg.appendChild(fill);
            bar.appendChild(seg);
        }
        return activeFill;
    },

    openViewer(groupIdx, statusIdx = 0) {
        const group = this.viewerGroups[groupIdx];
        if (!group || !group.items[statusIdx]) return;

        const modal = this.ensureViewerShell();
        const bodyEl = document.getElementById('status-viewer-body');
        if (!modal || !bodyEl) return;

        this.activeGroupIndex = groupIdx;
        this.activeStatusIndex = statusIdx;

        const st = group.items[statusIdx];
        // Une consultation compte dès l'ouverture, même si l'utilisateur passe
        // manuellement au statut suivant ou ferme le lecteur avant la fin.
        if (Date.parse(st.expires_at) <= Date.now()) {
            this.loadStatuses();
            this.closeViewer();
            return;
        }
        void this.completeStatusView(st.id, group);

        const esc = (v) => UsersModule.escapeHtml(v);
        const name = group.profile.full_name || 'Correspondant';

        const viewerHeader = document.querySelector('.status-viewer-header');
        let publicationToggle = document.getElementById('status-viewer-collapse-toggle');
        if (viewerHeader && !publicationToggle) {
            publicationToggle = document.createElement('button');
            publicationToggle.id = 'status-viewer-collapse-toggle';
            publicationToggle.type = 'button';
            publicationToggle.className = 'status-viewer-collapse-toggle';
            publicationToggle.textContent = 'Replier la publication';
            publicationToggle.setAttribute('aria-expanded', 'true');
            viewerHeader.appendChild(publicationToggle);
            publicationToggle.addEventListener('click', () => {
                const collapsed = bodyEl.hidden;
                bodyEl.hidden = !collapsed;
                publicationToggle.textContent = collapsed ? 'Replier la publication' : 'Déplier la publication';
                publicationToggle.setAttribute('aria-expanded', String(collapsed));
            });
        }
        if (publicationToggle) {
            bodyEl.hidden = false;
            publicationToggle.textContent = 'Replier la publication';
            publicationToggle.setAttribute('aria-expanded', 'true');
        }

        const authorEl = document.getElementById('status-viewer-author');
        const timeEl = document.getElementById('status-viewer-time');
        const avatarEl = document.getElementById('status-viewer-avatar');
        const deleteBtn = document.getElementById('btn-viewer-delete');

        if (authorEl) authorEl.textContent = name;
        if (timeEl) timeEl.textContent = this.timeAgo(st.created_at);
        if (avatarEl) {
            const initials = typeof AppUtils?.getInitials === 'function'
                ? AppUtils.getInitials(name)
                : (name[0] || '?').toUpperCase();
            avatarEl.innerHTML = group.profile.avatar_url
                ? `<img src="${esc(group.profile.avatar_url)}" alt="">`
                : `<span>${esc(initials)}</span>`;
        }
        if (deleteBtn) deleteBtn.classList.toggle('hidden', !group.isMine);

        // Contenu et durée d'affichage
        let durationMs = 6000;
        let isVideo = false;
        const caption = st.content ? `<div class="svp-caption">${esc(st.content)}</div>` : '';

        if (st.media_type === 'video' && st.media_url) {
            isVideo = true;
            bodyEl.innerHTML = `<video src="${esc(st.media_url)}" autoplay playsinline class="status-viewer-media"></video>${caption}`;
        } else if (st.media_type === 'image' && st.media_url) {
            if (st.audio_url) {
                isVideo = true;
                bodyEl.innerHTML = `<div class="status-photo-music-view"><img src="${esc(st.media_url)}" alt="Statut" class="status-viewer-media"><div class="status-photo-music-controls"><span>♫ Musique de fond</span><audio src="${esc(st.audio_url)}" autoplay controls playsinline preload="auto" class="status-viewer-audio"></audio></div></div>${caption}`;
            } else {
                bodyEl.innerHTML = `<img src="${esc(st.media_url)}" alt="Statut" class="status-viewer-media">${caption}`;
            }
        } else if (st.media_type === 'audio' && st.media_url) {
            isVideo = true;
            bodyEl.innerHTML = `<div class="status-audio-card"><div class="status-audio-icon">♫</div><strong>Message audio</strong><audio src="${esc(st.media_url)}" autoplay controls playsinline class="status-viewer-audio"></audio>${caption}</div>`;
        } else {
            const text = st.content || '';
            const bg = /^#[0-9a-fA-F]{3,8}$/.test(st.bg_color || '') ? st.bg_color : '#1d4ed8';
            const size = text.length <= 40 ? '2rem' : text.length <= 100 ? '1.5rem' : '1.2rem';
            durationMs = Math.min(10000, 4000 + text.length * 40);
            bodyEl.innerHTML = `<div class="status-viewer-text-card" style="background:${bg};font-size:${size}">${esc(text)}</div>`;
        }

        const fill = this.buildProgress(group.items.length, statusIdx, isVideo, durationMs);
        void this.renderStatusPoll(st, bodyEl, group.isMine);
        modal.classList.remove('hidden', 'paused');

        if (st.media_path) {
            const mediaEl = bodyEl.querySelector('img, video, audio');
            this.scheduleViewerMediaRefresh(st, mediaEl);
        }

        if (isVideo && st.media_type === 'image' && st.audio_url) {
            const audio = bodyEl.querySelector('audio');
            if (audio) {
                audio.addEventListener('timeupdate', () => {
                    if (audio.duration) fill.style.width = `${Math.min(100, (audio.currentTime / audio.duration) * 100)}%`;
                });
                audio.addEventListener('ended', () => {
                    this.completeStatusView(st.id, group);
                    this.stepViewer(1);
                });
                audio.addEventListener('error', () => {
                    console.warn('[Statuses] Lecture de la musique impossible.');
                });
                const playback = audio.play();
                if (playback?.catch) playback.catch(() => {
                    audio.controls = true;
                    audio.closest('.status-photo-music-controls')?.classList.add('needs-tap');
                });
                if (st.audio_path) this.scheduleViewerAudioRefresh(st, audio);
            }
        } else if (isVideo && st.media_type === 'audio') {
            const audio = bodyEl.querySelector('audio');
            if (audio) {
                audio.addEventListener('timeupdate', () => {
                    if (audio.duration) fill.style.width = `${Math.min(100, (audio.currentTime / audio.duration) * 100)}%`;
                });
                audio.addEventListener('ended', () => { this.completeStatusView(st.id, group); this.stepViewer(1); });
                audio.addEventListener('error', () => setTimeout(() => this.stepViewer(1), 1500));
            }
        } else if (isVideo) {
            const video = bodyEl.querySelector('video');
            if (video) {
                video.addEventListener('timeupdate', () => {
                    if (video.duration) {
                        fill.style.width = `${Math.min(100, (video.currentTime / video.duration) * 100)}%`;
                    }
                });
                video.addEventListener('ended', () => {
                    this.completeStatusView(st.id, group);
                    this.stepViewer(1);
                });
                video.addEventListener('error', () => setTimeout(() => this.stepViewer(1), 1500));
            }
        } else {
            fill.addEventListener('animationend', () => {
                this.completeStatusView(st.id, group);
                this.stepViewer(1);
            });
        }
    },

    async refreshViewerMediaUrl(st, mediaEl) {
        if (!st?.media_path || !mediaEl || !mediaEl.isConnected) return;
        const expiresAt = Date.parse(st.expires_at);
        const remainingSeconds = Math.floor((expiresAt - Date.now()) / 1000);
        // Ne pas renouveler un lien pour un statut qui va lui-même expirer.
        if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 90) return;

        const expiresIn = Math.min(3600, remainingSeconds);
        const { data, error } = await supabaseClient.storage
            .from('pulse-status-media')
            .createSignedUrl(st.media_path, expiresIn);
        if (error || !data?.signedUrl || !mediaEl.isConnected) {
            console.warn('[Statuses] Renouvellement du lien média impossible :', error?.message || 'URL non générée');
            return;
        }

        const currentGroup = this.viewerGroups[this.activeGroupIndex];
        const currentStatus = currentGroup?.items[this.activeStatusIndex];
        if (!currentStatus || currentStatus.id !== st.id || Date.parse(st.expires_at) <= Date.now()) return;

        const isMediaElement = mediaEl instanceof HTMLMediaElement;
        const wasPlaying = isMediaElement && !mediaEl.paused;
        const currentTime = isMediaElement ? mediaEl.currentTime : 0;
        currentStatus.media_url = data.signedUrl;
        currentStatus.media_url_expires_at = Date.now() + expiresIn * 1000;
        mediaEl.src = data.signedUrl;

        if (isMediaElement) {
            mediaEl.addEventListener('loadedmetadata', () => {
                if (Number.isFinite(currentTime) && currentTime > 0 && currentTime < mediaEl.duration) {
                    mediaEl.currentTime = currentTime;
                }
                if (wasPlaying) {
                    const playback = mediaEl.play();
                    if (playback?.catch) playback.catch(() => {});
                }
            }, { once: true });
            mediaEl.load();
        }
    },

    scheduleViewerMediaRefresh(st, mediaEl) {
        clearTimeout(this._viewerRefreshTimer);
        this._viewerRefreshTimer = null;
        if (!st?.media_path || !mediaEl) return;

        const expiresAt = Number(st.media_url_expires_at || 0);
        const remainingMs = expiresAt - Date.now();
        if (remainingMs <= 90000) return;

        this._viewerRefreshTimer = setTimeout(async () => {
            await this.refreshViewerMediaUrl(st, mediaEl);
            if (mediaEl.isConnected && Date.parse(st.expires_at) > Date.now()) {
                this.scheduleViewerMediaRefresh(st, mediaEl);
            }
        }, Math.max(1000, remainingMs - 60000));
    },

    async refreshViewerAudioUrl(st, audioEl) {
        if (!st?.audio_path || !audioEl?.isConnected || Date.parse(st.expires_at) <= Date.now()) return;
        const remainingSeconds = Math.floor((Date.parse(st.expires_at) - Date.now()) / 1000);
        if (remainingSeconds <= 90) return;
        const { data, error } = await supabaseClient.storage.from('pulse-status-media')
            .createSignedUrl(st.audio_path, Math.min(3600, remainingSeconds));
        if (error || !data?.signedUrl || !audioEl.isConnected) {
            console.warn('[Statuses] Renouvellement de la musique impossible :', error?.message || 'URL non générée');
            return;
        }
        const active = this.viewerGroups[this.activeGroupIndex]?.items[this.activeStatusIndex];
        if (!active || active.id !== st.id) return;
        const wasPlaying = !audioEl.paused;
        const currentTime = audioEl.currentTime;
        st.audio_url = data.signedUrl;
        audioEl.src = data.signedUrl;
        audioEl.addEventListener('loadedmetadata', () => {
            if (Number.isFinite(currentTime) && currentTime > 0 && currentTime < audioEl.duration) audioEl.currentTime = currentTime;
            if (wasPlaying) audioEl.play().catch(() => {});
        }, { once: true });
        audioEl.load();
    },

    scheduleViewerAudioRefresh(st, audioEl) {
        clearTimeout(this._viewerAudioRefreshTimer);
        this._viewerAudioRefreshTimer = null;
        if (!st?.audio_path || !audioEl) return;
        const expiresAt = Number(st.audio_url_expires_at || 0);
        const remainingMs = expiresAt - Date.now();
        if (remainingMs <= 90000) return;
        this._viewerAudioRefreshTimer = setTimeout(async () => {
            await this.refreshViewerAudioUrl(st, audioEl);
            if (audioEl.isConnected && Date.parse(st.expires_at) > Date.now()) {
                this.scheduleViewerAudioRefresh(st, audioEl);
            }
        }, Math.max(1000, remainingMs - 60000));
    },

    stepViewer(delta) {
        const modal = document.getElementById('status-viewer-modal');
        if (!modal || modal.classList.contains('hidden')) return;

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
        } else if (delta < 0) {
            this.openViewer(this.activeGroupIndex, 0);
        } else {
            this.closeViewer();
        }
    },

    closeViewer() {
        const modal = document.getElementById('status-viewer-modal');
        if (!modal || modal.classList.contains('hidden')) return;

        modal.classList.add('hidden');
        modal.classList.remove('paused');
        clearTimeout(this._viewerRefreshTimer);
        this._viewerRefreshTimer = null;

        const bodyEl = document.getElementById('status-viewer-body');
        if (bodyEl) {
            bodyEl.querySelectorAll('video, audio').forEach((media) => {
                media.pause();
                media.removeAttribute('src');
                media.load();
            });
            bodyEl.innerHTML = '';
        }
        const bar = document.getElementById('status-viewer-progress');
        if (bar) bar.innerHTML = '';

        // Met à jour les anneaux « vu / pas vu »
        this.renderContactsList();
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
