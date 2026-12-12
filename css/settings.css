/* ==========================================================================
   PULSECHAT : PAGE PARAMÈTRES
   À charger APRÈS css/style.css (et statuses-design.css) :
       <link rel="stylesheet" href="css/settings.css">
   Utilise uniquement les variables du design system (mode clair et sombre).
   La page réutilise la mise en page plein écran de la page Statuts.
   ========================================================================== */

.settings-page {
    background: var(--bg-app);
    color: var(--text-main);
    z-index: 46;
}

.settings-page .statuses-page-header {
    background: var(--bg-white);
    border-bottom: 1px solid var(--border-color);
    box-shadow: var(--shadow-sm);
}

.settings-body {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 16px 16px 40px;
    gap: 18px;
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
}

/* --------------------------------------------------------------------------
   CARTES
   -------------------------------------------------------------------------- */
.settings-card {
    flex: 0 0 auto;            /* ne jamais écraser une carte : la page défile */
    background: var(--bg-white);
    border: 1px solid var(--border-color);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-sm);
    overflow: hidden;
}

.settings-card-title {
    margin: 0;
    padding: 14px 16px 0;
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
}

.settings-card-body {
    padding: 10px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.settings-sub {
    display: block;
    font-size: 0.82rem;
    color: var(--text-muted);
    line-height: 1.35;
    word-break: break-word;
}

.settings-help {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--text-secondary);
}

/* --------------------------------------------------------------------------
   LIGNES ET PROFIL
   -------------------------------------------------------------------------- */
.settings-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--border-color);
}

.settings-card-body > .settings-row:first-child {
    padding-top: 0;
    border-top: 0;
}

.settings-row-text {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.settings-row-text strong {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--text-main);
}

.settings-profile {
    display: flex;
    align-items: center;
    gap: 14px;
}

.settings-profile-meta {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.settings-profile-meta strong {
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--text-main);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.settings-avatar {
    width: 44px;
    height: 44px;
    flex: 0 0 44px;
    border-radius: 50%;
    overflow: hidden;
    background: var(--primary-light);
    display: flex;
    align-items: center;
    justify-content: center;
}

.settings-avatar-lg {
    width: 60px;
    height: 60px;
    flex: 0 0 60px;
}

.settings-avatar .avatar-img,
.settings-avatar .avatar-initials {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 0.95rem;
    color: var(--primary);
    background: var(--primary-light);
}

.settings-avatar-lg .avatar-initials {
    font-size: 1.15rem;
}

/* --------------------------------------------------------------------------
   BOUTONS D'ACTION
   -------------------------------------------------------------------------- */
.settings-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.settings-card .btn-primary-sm,
.settings-card .btn-secondary-sm {
    border-radius: var(--radius-full);
    padding: 8px 16px;
    font-size: 0.85rem;
    font-weight: 600;
    white-space: nowrap;
}

.settings-card .btn-primary-sm {
    border: 0;
    background: var(--primary);
    color: #ffffff;
    cursor: pointer;
    font-family: inherit;
}

.settings-card .btn-primary-sm:hover:not(:disabled) {
    background: var(--primary-dark, var(--primary));
    filter: brightness(0.94);
}

.settings-card .btn-primary-sm:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}

.settings-refresh {
    align-self: flex-start;
}

.settings-danger-btn {
    border: 1px solid var(--danger);
    color: var(--danger);
    background: transparent;
    border-radius: var(--radius-full);
    padding: 8px 16px;
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
}

.settings-danger-btn:hover {
    background: var(--danger-bg);
}

.settings-icon-btn {
    width: 32px;
    height: 32px;
    flex: 0 0 32px;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);
    font-size: 1.3rem;
    line-height: 1;
    cursor: pointer;
}

.settings-icon-btn:hover {
    background: var(--bg-gray-100);
    color: var(--danger);
}

/* --------------------------------------------------------------------------
   AJOUT D'UN NUMÉRO
   -------------------------------------------------------------------------- */
.settings-add-form {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
    padding: 12px;
    border: 1px dashed var(--primary-border);
    border-radius: var(--radius-md);
    background: var(--primary-light);
}

.settings-add-form select,
.settings-add-form input {
    width: 100%;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-color);
    background: var(--bg-white);
    color: var(--text-main);
    font: inherit;
    font-size: 0.92rem;
}

.settings-add-form select:focus,
.settings-add-form input:focus {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
}

@media (min-width: 560px) {
    .settings-add-form {
        grid-template-columns: 1.4fr 1fr 1fr auto;
        align-items: center;
    }
}

/* --------------------------------------------------------------------------
   MESSAGES D'ÉTAT
   -------------------------------------------------------------------------- */
.settings-feedback {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    font-size: 0.86rem;
    line-height: 1.4;
    background: var(--primary-light);
    color: var(--primary);
    border: 1px solid var(--primary-border);
}

.settings-feedback.success {
    background: var(--success-bg);
    color: var(--success);
    border-color: transparent;
}

.settings-feedback.error {
    background: var(--danger-bg);
    color: var(--danger);
    border-color: transparent;
}

/* --------------------------------------------------------------------------
   LISTES DE CONTACTS
   -------------------------------------------------------------------------- */
.settings-subtitle {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 6px 0 0;
    font-size: 0.92rem;
    font-weight: 700;
    color: var(--text-main);
}

.settings-count {
    min-width: 22px;
    padding: 1px 8px;
    border-radius: var(--radius-full);
    background: var(--primary-light);
    color: var(--primary);
    font-size: 0.74rem;
    font-weight: 700;
    text-align: center;
}

.settings-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.settings-contact {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--border-color);
    border-radius: var(--radius-md);
    background: var(--bg-gray-50);
}

.settings-contact-meta {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.settings-contact-meta strong {
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--text-main);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.settings-empty {
    padding: 14px;
    border: 1px dashed var(--border-color);
    border-radius: var(--radius-md);
    text-align: center;
    font-size: 0.85rem;
    color: var(--text-muted);
}

/* --------------------------------------------------------------------------
   THÈME (contrôle segmenté) ET LIENS
   -------------------------------------------------------------------------- */
.settings-seg {
    display: inline-flex;
    padding: 3px;
    border-radius: var(--radius-full);
    background: var(--bg-gray-100);
    border: 1px solid var(--border-color);
}

.settings-seg button {
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    padding: 6px 14px;
    border-radius: var(--radius-full);
    cursor: pointer;
}

.settings-seg button.active {
    background: var(--primary);
    color: #ffffff;
}

.settings-links {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    padding-top: 12px;
    border-top: 1px solid var(--border-color);
}

.settings-links a {
    color: var(--primary);
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
}

.settings-links a:hover {
    text-decoration: underline;
}

/* Défilement fluide et zone de sécurité du téléphone */
.settings-page .statuses-page-header {
    padding-top: calc(12px + env(safe-area-inset-top, 0px));
}

.settings-body {
    padding-bottom: calc(40px + env(safe-area-inset-bottom, 0px));
}
