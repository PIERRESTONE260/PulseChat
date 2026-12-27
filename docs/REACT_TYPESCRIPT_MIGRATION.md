# Migration progressive React + TypeScript de PulseChat

## Règle de travail
Toutes les modifications sont envoyées directement sur la branche principale `main`. Aucune branche de travail supplémentaire n'est utilisée.

## État actuel vérifié
- Application existante en HTML, CSS et JavaScript natif.
- Entrée principale : `index.html`.
- Authentification et fonctionnalités métier déjà reliées à Supabase.
- Projet Supabase actif, PostgreSQL 17.
- Le dépôt contient déjà un `package.json` et un `package-lock.json` avec le CLI Supabase.
- L'interface et les pages existantes doivent rester fonctionnelles pendant la migration.

## Étape préparatoire
Le fichier `src/types/database.types.ts` est généré depuis le schéma public réel de Supabase. Il sert de contrat TypeScript pour typer les tables et fonctions RPC existantes.

## Plan de migration
1. Installer React, React DOM, TypeScript, Vite et les types nécessaires en conservant le CLI Supabase et en régénérant le lockfile avec npm.
2. Ajouter un point de montage React isolé sans remplacer immédiatement `index.html` ni les scripts historiques.
3. Migrer les composants progressivement en préservant les classes CSS, les identifiants DOM utilisés par les anciens scripts et le rendu responsive.
4. Typer le client Supabase avec le schéma généré.
5. Tester chaque parcours : connexion, inscription, conversations, messages, médias, groupes, statuts, appels, notifications et paramètres.
6. Ne retirer les anciens scripts qu'après validation fonctionnelle.

## Sécurité Supabase — audit à traiter séparément
Le contrôle du projet a signalé des fonctions SECURITY DEFINER avec des privilèges d'exécution à examiner, la protection contre les mots de passe compromis désactivée et plusieurs tables avec RLS activé sans politique. Ces alertes nécessitent une revue fonction par fonction et table par table. Ne pas ajouter de politiques génériques et ne pas déployer de SQL en production sans tests avec des comptes de rôles différents.

## Garde-fous
- Ne pas modifier le design existant sans demande explicite.
- Ne pas exposer de clé `service_role` ou de secret dans le frontend.
- Ne pas modifier les données de production pendant la migration.
- Ne pas remplacer tout le frontend en une seule opération.
- Conserver le comportement des pages de connexion, inscription et PWA.
