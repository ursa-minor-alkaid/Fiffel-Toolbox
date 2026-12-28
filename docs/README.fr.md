<h1 align="center">Fiffel</h1>

<p align="center">
  <img alt="Electron 33" src="https://img.shields.io/badge/Electron-33-47848f">
  <img alt="version 0.2.0" src="https://img.shields.io/badge/version-0.2.0-3fb950">
  <img alt="5 plugins" src="https://img.shields.io/badge/plugins-5-8957e5">
  <img alt="7 skins" src="https://img.shields.io/badge/skins-7-f59e0b">
  <a href="../LICENSE"><img alt="License: MITNC-1.0" src="https://img.shields.io/badge/License-MITNC--1.0-red.svg"></a>
</p>

<p align="center"><a href="../README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | Français</p>

Boîte à outils de bureau personnelle locale, construite avec Electron, React et TypeScript. L'enveloppe propose sept thèmes, des réglages en pages, un bac système et le démarrage à la connexion, et embarque cinq greffons : Comptabilité, Invites, Configuration d'API, Gestion d'Inbox et HTML Hub. Toutes les données restent sur la machine, sans service cloud.

<p align="center"><img src="assets/fiffel-overview-en.svg" alt="Fiffel en un coup d'œil : enveloppe, cinq greffons et sept thèmes" width="960"></p>

Philosophie et maintenance (en chinois) : [项目思想](项目思想.md) · [开发指南](开发指南.md) · [接口配置](接口配置.md) · [决策记录](决策记录.md) · [CHANGELOG](CHANGELOG.md) · [ROADMAP](ROADMAP.md)

## Composants

### Greffons

| Greffon | Rôle | Point d'entrée |
|---|---|---|
| Comptabilité (`ledger`) | Comptabilité simple en quatre devises (CNY / EUR / USD / GBP) : soldes de comptes, catégories à deux niveaux, étiquettes, récapitulatifs par mois / semaine ISO / intervalle personnalisé, instantanés de taux historiques, registre séparé des grosses dépenses, sauvegarde et restauration complètes, export CSV / Markdown / XLSX | `plugins/ledger/main.ts` |
| Invites (`prompt-vault`) | Bibliothèque d'invites : titre, emoji, étiquettes, date de mise à jour, version et corps, avec recherche, réordonnancement par glisser-déposer, copie en un clic, export Markdown / JSON, invites intégrées Cherry Studio et migration de l'ancienne version | `plugins/prompt-vault/main.ts` |
| Configuration d'API (`api-vault`) | Conserve nom, fournisseur, URL de base, liste de modèles et notes ; les clés d'API sont chiffrées via `safeStorage` du système, avec affichage / copie / masquage et export Markdown / JSON | `plugins/api-vault/main.ts` |
| Gestion d'Inbox (`inbox-manager`) | Recherche tous les dossiers nommés inbox sur la machine, en priorité avec `es.exe` d'Everything et en repli par parcours de répertoires ; filtrage, statistiques de fichiers et d'espace, aperçu, ouverture, épinglage et notes ; export en un clic de la liste courante vers un dossier fixe au format Markdown, et règles d'exclusion intégrées masquant par défaut les chemins système, de dépendances, de cache et temporaires, désactivables sous la liste avec affichage des éléments exclus et du motif | `plugins/inbox-manager/main.ts` |
| HTML Hub (`webapp`) | Enregistre des fichiers ou dossiers HTML locaux et les sert via le protocole personnalisé `tbx://` avec un shim de persistance `localStorage` injecté ; groupes, réordonnancement, aperçu immersif, rechargement automatique, journaux de console et gestion du stockage | `plugins/webapp/main.ts` |

### Thèmes

| Thème | id | Style |
|---|---|---|
| Blanc simple (par défaut) | `plain` | Gris neutre, séparateurs fins, polices système |
| Vert terminal | `terminal` | Terminal CRT, monochrome phosphorescent, sans ombre |
| Espace profond | `cosmos` | Rétro-futurisme, punk cosmique, index orbital |
| Givre | `frost` | Lumière froide cobalt, grille fine, étoiles d'angle |
| Papier | `paper` | Lecture imprimée, empattements, filets d'encre, papier plat |
| Blanc tourbillonnant | `whirl` | Expérimentation gris-blanc, animation de caractères, verre dépoli |
| Pâturage | `pasture` | Pâturage pixel, vert prairie, rose crépuscule, illustration de fond |

## Fonctionnement

- **Enveloppe** : fenêtre sans cadre, barre de titre personnalisée, instance unique, icône de notification (afficher, redémarrer, quitter), démarrage à la connexion, comportement de fermeture configurable (réduire dans le bac par défaut) et migration unique depuis l'ancien dossier de données `toolbox`.
- **Hôte de greffons** : le processus principal découvre `plugins/*/main.ts`, le rendu charge `plugins/*/view.tsx` ; les greffons accèdent au stockage JSON par espace de noms, au chiffrement du système, aux commandes externes, aux boîtes de dialogue et à l'ouverture de chemins via `PluginContext` ; chaque vue est isolée par un ErrorBoundary.
- **Stockage local** : les données des greffons résident dans `data/*.json` du dossier de données utilisateur, avec des écritures sérialisées et atomiques ; les fichiers corrompus sont sauvegardés avant l'arrêt des lectures et écritures ; les clés d'API utilisent `safeStorage` et l'enregistrement est refusé si le chiffrement est indisponible.
- **Réglages** : les réglages en pages remplacent la zone principale et couvrent Apparence (thème, densité, mouvement réduit, état de la barre latérale au démarrage), Général (démarrage à la connexion, comportement de fermeture, redémarrage), Outils (visibilité des greffons et réinitialisation de l'ordre), Données (dossier de données, espace utilisé, et import/export global des données des greffons avec sélection par greffon et sauvegarde automatique avant écrasement) et À propos (versions, environnements, licence).

## Arborescence

```text
Fiffel/
├── package.json
├── electron.vite.config.ts
├── tsconfig.json
├── AGENTS.md                 # contraintes de collaboration
├── LICENSE
├── launch-fiffel.vbs         # lanceur rapide Windows
├── bin/
│   └── es.exe                # outil en ligne de commande Everything fourni pour Inbox Manager
├── examples/
│   └── local-storage-demo.html
├── plugins/
│   ├── api-vault/            # Configuration d'API
│   ├── inbox-manager/        # Gestion d'Inbox
│   ├── ledger/               # Comptabilité
│   ├── prompt-vault/         # Invites
│   └── webapp/               # HTML Hub
├── src/
│   ├── main/                 # processus principal, hôte de greffons, réglages, secrets, stockage
│   ├── preload/              # contextBridge exposant window.fiffel
│   ├── renderer/             # enveloppe, thèmes, réglages
│   │   ├── src/skins/        # styles des sept thèmes et composants animés
│   │   └── src/settings/     # réglages en pages
│   └── shared/               # types partagés entre processus principal et greffons
├── docs/                     # traductions, journal des modifications, feuille de route, guides, images
│   ├── README.zh-CN.md
│   ├── README.fr.md
│   ├── CHANGELOG.md
│   ├── ROADMAP.md
│   ├── 项目思想.md
│   ├── 开发指南.md
│   ├── 接口配置.md
│   ├── 决策记录.md
│   ├── 设计/                 # documents de conception historiques pour Ledger et Inbox Manager
│   └── assets/               # images des README
├── README.md
└── .gitignore
```

## Utilisation

- Prérequis : Windows 10 ou plus, Node.js 18+ et npm.
- Installer les dépendances : `npm install`
- Développement : `npm run dev`
- Construction : `npm run build`, sortie dans `out/`
- Vérification de types : `npm run typecheck`
- Lancement rapide Windows : double-cliquer sur `launch-fiffel.vbs` ; le script construit d'abord puis démarre sans fenêtre de console.
- Empaquetage : lancer le script local `node scripts/build-exe.mjs` (ni le script ni sa sortie ne sont versionnés), qui produit `dist/Fiffel/Fiffel.exe` et `dist/Fiffel-0.2.0-win-x64.zip`.
- Dossier de données : `%APPDATA%/Fiffel` ; son espace utilisé et son ouverture se trouvent dans Réglages > Données.

## Dépendances

- Exécution : Electron 33.3.1, electron-vite 2.3.0, Vite 5.4.11, React 18.3.1, TypeScript 5.7.2
- Interface et export : lucide-react 1.66.0, xlsx 0.18.5
- Comptabilité : taux de change via `frankfurter.app` (facultatif, saisie manuelle possible hors ligne)
- Gestion d'Inbox : `es.exe` d'Everything facultatif (priorité au `bin/es.exe` fourni, puis PATH et chemins d'installation courants ; repli sur un parcours de répertoires)
- Configuration d'API : dépend de `safeStorage` d'Electron (DPAPI sous Windows)
- HTML Hub : aucune dépendance supplémentaire ; utilise un protocole personnalisé d'Electron

## Licence

Ce dépôt est distribué sous [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE). Cette licence, dérivée de MIT, accorde des permissions de type MIT à tout le monde sauf Anthropic, PBC et les parties exclues définies dans `LICENSE`. Le texte complet se trouve dans [LICENSE](../LICENSE).
