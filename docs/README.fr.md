<h1 align="center">Fiffel</h1>

<p align="center">
  <img alt="Electron 33" src="https://img.shields.io/badge/Electron-33-47848f">
  <img alt="version 0.3.15" src="https://img.shields.io/badge/version-0.3.15-3fb950">
  <img alt="7 plugins" src="https://img.shields.io/badge/plugins-7-8957e5">
  <img alt="10 skins" src="https://img.shields.io/badge/skins-10-f59e0b">
  <a href="../LICENSE"><img alt="License: MITNC-1.0" src="https://img.shields.io/badge/License-MITNC--1.0-red.svg"></a>
</p>

<p align="center"><a href="../README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | Français</p>

Boîte à outils de bureau personnelle locale, construite avec Electron, React et TypeScript. L'enveloppe fournit la fenêtre et le bac système, l'enveloppe des réglages, le moteur de thèmes, l'hôte de greffons, le stockage et les secrets, ainsi que l'import et l'export de données. Les outils et les thèmes sont des greffons autonomes dans `plugins/tools/<id>/` et `plugins/skins/<catégorie>/<id>/`, déclarés par `plugin.json`. Le dépôt embarque sept greffons d'outils (Comptabilité, Invites, Configuration d'API, Gestion d'intégration, HTML Hub, Mémo vocal, État de l'ordinateur) et dix greffons de thème (Blanc simple, Vert terminal, Espace profond, GitHub sombre, Hermès cyanotype, Papier, Verre liquide, Pâturage, Anti-Humain, Windows 11). Toutes les données restent sur la machine, sans service cloud.

<p align="center"><img src="assets/fiffel-overview-en.svg" alt="Fiffel en un coup d'œil : enveloppe, sept greffons et dix thèmes" width="960"></p>

Philosophie et maintenance (en chinois) : [项目思想](项目思想.md) · [开发指南](开发指南.md) · [工具插件开发规范](工具插件开发规范.md) · [皮肤插件开发指南](皮肤插件开发指南.md) · [接口配置](接口配置.md) · [决策记录](决策记录.md) · [CHANGELOG](CHANGELOG.md) · [ROADMAP](ROADMAP.md)

## Composants

### Greffons

| Greffon | Rôle | Point d'entrée |
|---|---|---|
| Comptabilité (`ledger`) | Comptabilité simple en quatre devises (CNY / EUR / USD / GBP) : soldes de comptes, catégories à deux niveaux, étiquettes, récapitulatifs par mois / semaine ISO / intervalle personnalisé, instantanés de taux historiques, registre séparé des grosses dépenses, sauvegarde et restauration complètes, export CSV / Markdown / XLSX | `plugins/tools/ledger/main.ts` |
| Invites (`prompt-vault`) | Bibliothèque d'invites : titre, emoji, étiquettes, date de mise à jour, version et corps, avec recherche, réordonnancement par glisser-déposer, copie en un clic, export Markdown / JSON, invites intégrées Cherry Studio et migration de l'ancienne version | `plugins/tools/prompt-vault/main.ts` |
| Configuration d'API (`api-vault`) | Conserve nom, fournisseur, URL de base, liste de modèles et notes ; les clés d'API sont chiffrées via `safeStorage` du système dans un espace de noms par greffon, avec affichage / copie / masquage et export Markdown / JSON | `plugins/tools/api-vault/main.ts` |
| Gestion d'intégration (`inbox-manager`) | Deux panneaux commutables toujours montés, le basculement ne relance pas les recherches : l'arborescence des fichiers de l'espace de travail parcourt tous les disques sauf le disque système, exclut les dossiers générés par les logiciels et le système, présente les dossiers et leurs trois niveaux de sous-dossiers en arborescence repliable et exporte les dossiers cochés en Markdown ; Gestion d'Inbox recherche tous les dossiers nommés inbox sur la machine, en priorité avec `es.exe` d'Everything et en repli par parcours de répertoires, avec filtrage, statistiques de fichiers et d'espace, aperçu, ouverture, épinglage et notes, export en un clic de la liste courante vers un dossier fixe au format Markdown, et règles d'exclusion intégrées masquant par défaut les chemins système, de dépendances, de cache et temporaires, désactivables sous la liste avec affichage des éléments exclus et du motif | `plugins/tools/inbox-manager/main.ts` |
| HTML Hub (`webapp`) | Enregistre des fichiers ou dossiers HTML locaux et les sert via le protocole personnalisé `tbx://` avec un shim de persistance `localStorage` injecté ; groupes, réordonnancement, aperçu immersif, rechargement automatique, journaux de console et gestion du stockage | `plugins/tools/webapp/main.ts` |
| Mémo vocal (`voice-memo`) | Enregistrement au micro dans l'application (deux minutes maximum par prise, avec avertissement à l'approche de la limite et arrêt forcé à l'échéance), envoyé à la reconnaissance vocale DeepSeek `POST https://api.deepseek.com/v1/tools/asr` (`multipart/form-data`, champ `file`, authentification Bearer, WAV PCM 16 bits ou Ogg Opus uniquement, 8 Mio et 120 secondes maximum par requête, sans flux ni horodatage) ; le texte reconnu est inséré au curseur du mémo ouvert ; gestion des mémos et des dossiers (création, suppression, renommage, réordonnancement par glisser-déposer, déplacement), édition manuelle avec alerte de modification externe, emplacement de stockage au choix avec migration, export Markdown d'un mémo et zip d'un dossier ou d'une sélection, clé d'API saisie dans les réglages du greffon | `plugins/tools/voice-memo/main.ts` |
| État de l'ordinateur (`sys-monitor`) | Vue au-dessus des onglets Performances et Processus du Gestionnaire des tâches : colonne gauche de cartes de ressources (CPU, mémoire, chaque disque, cartes réseau actives, chaque GPU) avec mini-courbes, colonne droite avec la grande courbe de 60 secondes de la ressource sélectionnée, grille de statistiques et applications les plus gourmandes ; trois paliers de collecte dans le processus principal (matériel statique, rapide et lent) mis en cache 60 secondes, 600 ms et 3000 ms ; applications agrégées par nom de processus sans `.exe`, sans distinction de casse, celles sous 1 % d'une ressource étant fusionnées dans « Autre (N processus) » ; pas d'occupation réseau par application | `plugins/tools/sys-monitor/main.ts` |

Chaque greffon d'outil est un dossier autonome : `plugin.json` est l'unique source du manifeste, `main.ts` fournit les gestionnaires du processus principal et `view.tsx` fournit l'interface. Le code du processus principal s'exécute dans un `utilityProcess` Electron distinct ; les appels de capacités passent par RPC et sont vérifiés par l'hôte selon les permissions déclarées dans `plugin.json`.

### Thèmes

| Thème | id | Style |
|---|---|---|
| Blanc simple (par défaut) | `plain` | Gris neutre, séparateurs fins, polices système |
| Vert terminal | `terminal` | Terminal CRT, monochrome phosphorescent, sans ombre |
| Espace profond | `cosmos` | Rétro-futurisme, punk cosmique, index orbital |
| GitHub sombre | `github-dark` | Jetons Primer, canevas sombre, accent bleu et boutons principaux verts |
| Hermès cyanotype | `cyanotype` | Bleu Hermès adouci et Oswald, cyanotypes botaniques sur fond bleu de Prusse |
| Papier | `paper` | Lecture imprimée, empattements, filets d'encre, papier plat |
| Verre liquide | `liquid-glass` | Verre dépoli macOS : panneau latéral et zone principale translucides sur un fond presque blanc parsemé de taches pastel qui dérivent, cartes blanches, accent rose brume |
| Pâturage | `pasture` | Pâturage pixel, vert prairie, rose crépuscule, illustration de fond |
| Anti-Humain | `anti-human` | Papier sable chaud, accent terracotta, titres à empattements, cartes à filets fins |
| Windows 11 | `windows-11` | Ressources de thème clair WinUI 3 : brume mica teintée par le fond d'écran, couche de contenu translucide, tuiles d'icônes colorées par greffon, Segoe UI Variable, bleu d'accent système, états de survol et de pression Fluent |

Les thèmes sont aussi des greffons, avec `kind: "skin"`. Chacun réside dans `plugins/skins/<catégorie>/<id>/`, où la catégorie `light`, `dark` ou `style` correspond aux groupes clair, sombre et style de la page Apparence des réglages, avec un `plugin.json` incluant les champs d'aperçu `windowBg` et `swatch`, et un `style.css` définissant tout le contrat de variables de thème. Ajouter ou supprimer un dossier de thème puis lancer la construction met à jour la liste des thèmes et le fond du premier affichage.

## Fonctionnement

- **Enveloppe** : fenêtre sans cadre, barre de titre personnalisée, instance unique, icône de notification (afficher, redémarrer, quitter), démarrage à la connexion, comportement de fermeture configurable (réduire dans le bac par défaut), restauration du dernier outil ouvert au démarrage, menu contextuel de la barre latérale (masquer cet outil, gérer dans les réglages, épingler en haut ou retirer l'épingle, avec un voile de menu qui n'assombrit pas la page), largeur de la barre latérale ajustable de 180 à 360 px avec réinitialisation par double-clic sur la poignée et largeur repliée fixe de 56 px, bouton d'épingle à gauche des contrôles de fenêtre de la barre de titre pour basculer le mode toujours au premier plan, badge de nouvelle version dans la barre de titre (affiché lorsqu'une mise à jour est disponible, clic vers la section À propos) et migration unique depuis l'ancien dossier de données `toolbox`. La sortie console du processus principal est aussi écrite dans `userData/logs/main.log`, avec rotation vers `main.1.log` au-delà de 2 Mo et au plus 3 fichiers d'historique.
- **Hôte de greffons** : le processus principal lit les `plugin.json` de `out/plugins` et du dossier utilisateur `userData/plugins` (le dossier utilisateur est prioritaire), puis lance chaque greffon d'outil activé dans son propre sous-processus. La page des réglages permet d'activer, désactiver, recharger et, pour les greffons utilisateur, désinstaller ; l'état d'échec reste en mémoire sans modifier les réglages enregistrés.
- **SDK et isolation** : les greffons importent uniquement `@fiffel/sdk/main`, `@fiffel/sdk/renderer`, `@fiffel/sdk/theme` et `@fiffel/sdk/paths`. Le rendu associe ces modules et React via une import map vers `fiffel-plugin://__sdk__/*`, afin que l'enveloppe et tous les greffons partagent une seule instance de React et du SDK. Les styles des greffons sont limités à `[data-plugin='<id>']` à la construction et n'utilisent que les variables et classes partagées.
- **Moteur de thèmes** : les greffons de thème déclarent `kind: "skin"`, conservent les sélecteurs `[data-skin='<id>']` et doivent définir toutes les variables de `THEME_VARS` et `SKIN_REQUIRED_VARS` dans le bloc racine du thème (`[data-skin='<id>']` ou `html[data-skin='<id>']`). Le script de démarrage du premier affichage est généré par `scripts/build-skin-boot.mjs` à partir des manifestes.
- **Stockage local** : les données des greffons résident dans `userData/plugin-data/<id>/` ; le stockage clé-valeur utilise des écritures sérialisées et atomiques, et les fichiers corrompus sont sauvegardés avant l'arrêt des lectures et écritures. Les anciennes données sont copiées dans `lifecycle.onActivate` sans supprimer les originaux, puis marquées par `.legacy-migrated`. Les secrets sont chiffrés via `safeStorage` sous l'espace de noms `enc:v1:<id>:`.
- **Réglages** : les réglages en pages remplacent la zone principale et couvrent Général (démarrage à la connexion, comportement de fermeture, langue via une liste déroulante en chinois simplifié, chinois traditionnel, anglais et français, redémarrage), Apparence (thème, mouvement réduit, état de la barre latérale au démarrage, densité, taille de police en petit, moyen et grand), Greffons (greffons d'outils avec activer, désactiver, recharger, désinstaller les greffons utilisateur, interrupteur d'affichage dans la barre latérale et panneaux de réglages fournis par les greffons, et greffons de thème classés par clair, sombre et style), Données (dossier de données, espace utilisé, et import/export global avec sélection par greffon et sauvegarde automatique avant écrasement), Diagnostic (utilisation de la mémoire avec une barre de part et un pourcentage, interrupteur d'accélération matérielle avec marque de redémarrage requis, et accès au dossier des journaux) et À propos (versions, environnements, licence, vérification automatique des mises à jour, mode de proxy et adresse du proxy de mise à jour, et vérification, téléchargement et installation des mises à jour). La navigation des réglages comporte une recherche à index statique qui bascule vers le volet correspondant, fait défiler, surligne pendant 1,5 seconde et focalise la ligne ; les réglages nécessitant un redémarrage affichent une bannière en haut avec redémarrage en un clic et une marque dans la ligne, partageant une boîte de confirmation de redémarrage. Le changement de langue prend effet immédiatement et reconstruit le menu du bac système ; les noms et descriptions des greffons et des thèmes suivent la langue de l'hôte lorsque le manifeste fournit des traductions `i18n`, tandis que les textes internes des greffons restent en chinois simplifié.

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
│   └── es.exe                # outil en ligne de commande Everything fourni pour le panneau Gestion d'Inbox
├── examples/
│   └── local-storage-demo.html
├── plugins/
│   ├── tools/                # greffons d'outils
│   │   ├── _template/        # modèle minimal de greffon, ignoré par la construction, les contrôles et le chargement
│   │   ├── api-vault/        # Configuration d'API
│   │   ├── inbox-manager/    # Gestion d'intégration
│   │   ├── ledger/           # Comptabilité
│   │   ├── prompt-vault/     # Invites
│   │   ├── sys-monitor/      # État de l'ordinateur
│   │   ├── voice-memo/       # Mémo vocal
│   │   └── webapp/           # HTML Hub
│   └── skins/                # greffons de thème
│       ├── light/            # thèmes clairs
│       │   ├── liquid-glass/ # greffon de thème
│       │   ├── plain/        # greffon de thème par défaut
│       │   └── windows-11/   # greffon de thème
│       ├── dark/             # thèmes sombres
│       │   ├── cosmos/       # greffon de thème
│       │   ├── github-dark/  # greffon de thème
│       │   └── terminal/     # greffon de thème
│       └── style/            # thèmes de style
│           ├── anti-human/   # greffon de thème
│           ├── cyanotype/    # greffon de thème
│           ├── paper/        # greffon de thème
│           └── pasture/      # greffon de thème
├── scripts/
│   ├── build-plugins.mjs     # construction par greffon dans out/plugins
│   ├── build-sdk-modules.mjs # modules React et SDK partagés dans out/sdk
│   ├── build-skin-boot.mjs   # amorce du premier affichage des thèmes
│   ├── check-plugins.mjs     # contrôles de cohérence des greffons (règles 1-15)
│   ├── postcss-plugin-scope.mjs
│   ├── vite-plugin-csp.mjs
│   └── vite-plugin-forbid-node.mjs
├── src/
│   ├── main/                 # processus principal, hôte de greffons, sous-processus et protocoles, réglages, secrets, stockage
│   ├── preload/              # contextBridge exposant window.fiffel
│   ├── renderer/             # enveloppe, thèmes, réglages
│   │   └── src/settings/     # réglages en pages
│   ├── sdk/                  # @fiffel/sdk/main|renderer|theme|paths
│   ├── shared/               # types partagés et contrat RPC des greffons
│   └── plugin-bootstrap.ts   # amorce d'entrée utilityProcess
├── docs/                     # traductions, journal des modifications, feuille de route, guides, images
│   ├── README.zh-CN.md
│   ├── README.fr.md
│   ├── CHANGELOG.md
│   ├── ROADMAP.md
│   ├── 项目思想.md
│   ├── 开发指南.md
│   ├── 接口配置.md
│   ├── 决策记录.md
│   ├── 工具插件开发规范.md
│   ├── 皮肤插件开发指南.md
│   ├── 设计/                 # documents de conception historiques pour Ledger et Gestion d'intégration
│   └── assets/               # images des README
├── README.md
└── .gitignore
```

`out/` (sortie de construction), `dist/`, `node_modules/`, `local/`, `.tmp/` et `scripts/build-exe.mjs` sont ignorés par Git.

## Utilisation

- Prérequis : Windows 10 ou plus, Node.js 18+ et npm.
- Installer les dépendances : `npm install`
- Développement : `npm run dev` ; construit d'abord les greffons, les modules SDK et l'amorce des thèmes, puis démarre l'application.
- Construction : `npm run build`, sortie dans `out/` (greffons et thèmes dans `out/plugins/<id>/`, modules partagés dans `out/sdk/`).
- Contrôle de cohérence des greffons : `node scripts/check-plugins.mjs` (`--strict` renvoie le code de sortie 1 en cas d'erreur).
- Vérification de types : `npm run typecheck`
- Modèle de greffon : copier `plugins/tools/_template/` vers `plugins/tools/<nouvel-id>/`, mettre à jour `plugin.json` et l'id du greffon dans `view.tsx` ; les dossiers commençant par `_` dans chaque dossier de catégorie sont ignorés par la construction, les contrôles et le chargeur.
- Lancement rapide Windows : double-cliquer sur `launch-fiffel.vbs` ; le script construit d'abord puis démarre sans fenêtre de console.
- Empaquetage : lancer le script local `node scripts/build-exe.mjs` (ni le script ni sa sortie ne sont versionnés), qui produit `dist/Fiffel-<version>/Fiffel.exe` et `dist/Fiffel-<version>-win-x64.zip`.
- Dossier de données : `%APPDATA%/Fiffel` ; les données des greffons se trouvent dans `plugin-data/<id>/`, les greffons utilisateur dans `plugins/<id>/`, et leur espace utilisé s'affiche dans Réglages > Données.

## Dépendances

- Exécution : Electron 33.3.1, electron-vite 2.3.0, Vite 5.4.11, React 18.3.1, TypeScript 5.7.2
- Interface : lucide-react 1.66.0, react-dom 18.3.1
- Export : xlsx 0.18.5 (devDependency, intégré aux sorties des greffons à la construction)
- Comptabilité : taux de change via `frankfurter.app` (facultatif, saisie manuelle possible hors ligne)
- Gestion d'intégration : `es.exe` d'Everything facultatif pour le panneau Gestion d'Inbox uniquement (priorité au `bin/es.exe` fourni, puis PATH et chemins d'installation courants ; repli sur un parcours de répertoires) ; l'arborescence des fichiers de l'espace de travail lit directement les répertoires et n'a pas besoin d'Everything
- Configuration d'API : dépend de `safeStorage` d'Electron (DPAPI sous Windows)
- HTML Hub : aucune dépendance supplémentaire ; utilise un protocole personnalisé d'Electron
- Mémo vocal : la transcription passe par la reconnaissance vocale DeepSeek (`https://api.deepseek.com/v1/tools/asr`) ; la clé d'API repose sur `safeStorage` d'Electron
- État de l'ordinateur : l'échantillonnage du matériel et des processus utilise le paquet npm `systeminformation` (`^6.8.1`, dépendance d'exécution intégrée à `main.cjs` du greffon à la construction, environ 1 Mo, `node_modules` n'étant pas distribué) ; les données GPU viennent de `nvidia-smi` quand il est disponible, sinon de `systeminformation` ; le palier lent exécute un script PowerShell et les informations Wi-Fi viennent de `netsh wlan show interfaces`

## Licence

Ce dépôt est distribué sous [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE). Cette licence, dérivée de MIT, accorde des permissions de type MIT à tout le monde sauf Anthropic, PBC et les parties exclues définies dans `LICENSE`. Le texte complet se trouve dans [LICENSE](../LICENSE).
