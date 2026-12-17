/* Création et sélection des membres d'un groupe PulseChat. */
const GroupChatModule = {
    selected: new Map(),
    timer: null,
    init() {
        document.getElementById('btn-create-group')?.addEventListener('click', () => this.open());
        document.getElementById('group-title-input')?.addEventListener('input', () => this.updateCount());
        document.getElementById('group-member-search')?.addEventListener('input', () => {
            clearTimeout(this.timer); this.timer = setTimeout(() => this.search(), 250);
        });
        document.getElementById('btn-confirm-create-group')?.addEventListener('click', () => this.create());
    },
    open() {
        this.selected.clear();
        document.getElementById('group-title-input').value = '';
        document.getElementById('group-member-search').value = '';
        document.getElementById('group-member-results').innerHTML = '<li class="panel-state">Recherchez les amis à ajouter.</li>';
        this.updateCount();
        document.getElementById('modal-create-group').classList.remove('hidden');
    },
    updateCount() {
        const n = this.selected.size;
        document.getElementById('group-selected-count').textContent = n + ' ami(s) sélectionné(s)';
        document.getElementById('btn-confirm-create-group').disabled = n < 1 || !document.getElementById('group-title-input').value.trim();
    },
    async search() {
        const q = document.getElementById('group-member-search').value.trim();
        const list = document.getElementById('group-member-results');
        if (!q) { list.innerHTML = '<li class="panel-state">Recherchez les amis à ajouter.</li>'; return; }
        list.innerHTML = '<li class="panel-state">Recherche…</li>';
        const { data, error } = await supabaseClient.rpc('search_users', { search_query: q });
        if (error) { list.innerHTML = '<li class="panel-state">Recherche impossible.</li>'; console.error(error); return; }
        const users = (data || []).filter(u => u.id !== AppController.currentUser.id);
        list.innerHTML = '';
        if (!users.length) { list.innerHTML = '<li class="panel-state">Aucun utilisateur trouvé.</li>'; return; }
        users.forEach(user => {
            const li = document.createElement('li'); li.className = 'list-item group-member-row';
            const label = document.createElement('label'); label.className = 'group-member-label';
            const check = document.createElement('input'); check.type = 'checkbox'; check.checked = this.selected.has(user.id);
            const name = document.createElement('span'); name.textContent = user.full_name || user.username || 'Utilisateur';
            const handle = document.createElement('small'); handle.textContent = user.username ? '@' + user.username : '';
            label.append(check, name, handle); li.append(label);
            check.addEventListener('change', () => { if (check.checked) this.selected.set(user.id, user); else this.selected.delete(user.id); this.updateCount(); });
            list.append(li);
        });
    },
    async create() {
        const title = document.getElementById('group-title-input').value.trim();
        const button = document.getElementById('btn-confirm-create-group');
        if (!title || !this.selected.size) return;
        button.disabled = true; button.textContent = 'Création…';
        try {
            const { data, error } = await supabaseClient.rpc('create_group_conversation', { p_title: title, p_member_ids: Array.from(this.selected.keys()) });
            if (error) throw error;
            document.getElementById('modal-create-group').classList.add('hidden');
            await ConversationsModule.loadConversations();
            const group = ConversationsModule.conversations.find(c => c.id === data);
            const members = group?.members || Array.from(this.selected.values());
            await AppController.openConversation(data, { id: data, is_group: true, full_name: title, members });
        } catch (err) { console.error('Création groupe:', err); alert('Impossible de créer le groupe : ' + (err.message || 'erreur Supabase')); }
        finally { button.textContent = 'Créer le groupe'; this.updateCount(); }
    }
};
document.addEventListener('DOMContentLoaded', () => GroupChatModule.init());
