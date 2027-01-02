import type { MessageKey } from './zh-CN'

/** Dictionnaire français ; jeu de clés identique à zh-CN */
const fr: Record<MessageKey, string> = {
  // Coque : vue de plugin et frontière d’erreur
  'app.pluginBoundary.error': 'Échec du rendu de la vue du plugin : {message}',
  'app.pluginBoundary.retry': 'Réessayer',
  'app.pluginView.missingExport': 'Aucun composant de vue exporté',
  'app.pluginView.loading': 'Chargement du plugin…',
  'app.pluginView.loadError': 'Échec du chargement de la vue du plugin : {message}',
  // Coque : barre latérale
  'app.sidebar.expand': 'Déplier la barre latérale',
  'app.sidebar.collapse': 'Replier la barre latérale',
  'app.nav.tools': 'Outils',
  'app.nav.pluginsAria': 'Liste des plugins',
  'app.nav.localTool': 'Outil local',
  'app.nav.loadFailed': 'Échec du chargement des plugins : {error}',
  'app.nav.empty': 'Aucun plugin trouvé',
  'app.nav.menu.hide': 'Masquer cet outil',
  'app.nav.menu.manage': 'Gérer dans les paramètres',
  'app.nav.menu.pin': 'Épingler en haut',
  'app.nav.menu.unpin': 'Désépingler',
  'app.sidebar.settings': 'Paramètres',
  'app.footer.version': 'v{version} · Stockage local · Sans synchronisation cloud',
  'app.title.settings': 'Paramètres · {section}',
  'app.pluginFallback': 'Ajoutez un outil dans le dossier plugins pour étendre Fiffel',

  // Barre de titre personnalisée
  'titlebar.minimize': 'Réduire',
  'titlebar.maximize': 'Agrandir',
  'titlebar.restore': 'Restaurer',
  'titlebar.close': 'Fermer',
  'titlebar.updateAvailable': 'Mise à jour disponible',
  'titlebar.pin': 'Toujours au premier plan',
  'titlebar.unpin': 'Désactiver le premier plan',

  // Skin de secours
  'skins.fallback.name': 'Blanc uni',
  'skins.fallback.hint': 'Skin par défaut',

  // Cadre des paramètres
  'settings.nav.aria': 'Catégories des paramètres',
  'settings.section.appearance.label': 'Apparence',
  'settings.section.appearance.description':
    'Changer le skin de l’interface et ajuster la densité, les animations et l’état de la barre latérale au démarrage',
  'settings.section.general.label': 'Général',
  'settings.section.general.description':
    'Configurer le démarrage automatique, le comportement de fermeture, la langue et le redémarrage',
  'settings.section.plugins.label': 'Plugins',
  'settings.section.plugins.description':
    'Gérer les plugins d’outils et de skin, leur activation, leur rechargement et leurs paramètres',
  'settings.section.data.label': 'Données',
  'settings.section.data.description':
    'Consulter le dossier de données et l’espace de stockage, importer et exporter les données des plugins',
  'settings.section.diagnostics.label': 'Diagnostics',
  'settings.section.diagnostics.description':
    'Ajuster l’accélération matérielle et ouvrir l’emplacement des journaux',
  'settings.section.about.label': 'À propos',
  'settings.section.about.description':
    'Consulter la version de l’application, l’environnement d’exécution et la licence',

  // Catégories de skin
  'settings.skinCategory.light.label': 'Clair',
  'settings.skinCategory.light.description': 'Fond lumineux, apparence de base sobre et nette',
  'settings.skinCategory.dark.label': 'Sombre',
  'settings.skinCategory.dark.description': 'Fond sombre, adapté aux environnements peu éclairés',
  'settings.skinCategory.style.label': 'Style',
  'settings.skinCategory.style.description':
    'Apparences thématiques avec une palette et une identité visuelle propres',

  // Boutons communs
  'settings.common.cancel': 'Annuler',
  'settings.common.close': 'Fermer',

  // Recherche et redémarrage requis
  'settings.search.placeholder': 'Rechercher un paramètre…',
  'settings.search.aria': 'Rechercher des paramètres',
  'settings.search.empty': 'Aucun paramètre correspondant',
  'settings.restartRequired.banner':
    'Certains paramètres prennent effet après le redémarrage de l’application',
  'settings.restartRequired.button': 'Redémarrer maintenant',
  'settings.restartRequired.badge': 'Redémarrage requis',

  // Apparence
  'settings.appearance.skin.title': 'Skin',
  'settings.appearance.skin.desc': 'Changer l’apparence de l’interface, effet immédiat',
  'settings.appearance.skin.categoryAria': 'Catégories de skin',
  'settings.appearance.currentSkin': 'Skin actuel : ',
  'settings.appearance.skinGroupAria': 'Choix du skin {category}',
  'settings.appearance.empty': 'Aucun skin activé dans cette catégorie',
  'settings.appearance.reduceMotion.title': 'Réduire les animations',
  'settings.appearance.reduceMotion.desc':
    'Désactiver le glissement des éléments, les animations de caractères et les transitions de l’interface',
  'settings.appearance.sidebar.title': 'Barre latérale',
  'settings.appearance.sidebar.desc':
    'État initial de la barre latérale au démarrage, mémorise le dernier état par défaut',
  'settings.appearance.sidebar.aria': 'État de la barre latérale au démarrage',
  'settings.appearance.sidebar.remember': 'Mémoriser',
  'settings.appearance.sidebar.expanded': 'Toujours dépliée',
  'settings.appearance.sidebar.collapsed': 'Toujours repliée',
  'settings.appearance.density.title': 'Densité',
  'settings.appearance.density.desc':
    'Ajuster l’espacement des lignes des paramètres et des boutons de plugins, normale par défaut',
  'settings.appearance.density.compact': 'Compacte',
  'settings.appearance.density.normal': 'Normale',
  'settings.appearance.density.loose': 'Aérée',
  'settings.appearance.fontScale.title': 'Taille de police',
  'settings.appearance.fontScale.desc':
    'Mettre à l’échelle toute l’interface proportionnellement, moyenne par défaut',
  'settings.appearance.fontScale.small': 'Petite',
  'settings.appearance.fontScale.medium': 'Moyenne',
  'settings.appearance.fontScale.large': 'Grande',

  // Général
  'settings.general.banner.loginItem': 'Démarrage automatique : {error}',
  'settings.general.banner.closeAction': 'À la fermeture de la fenêtre : {error}',
  'settings.general.banner.locale': 'Langue : {error}',
  'settings.general.banner.restart': 'Redémarrage : {error}',
  'settings.general.loginItem.title': 'Démarrage automatique',
  'settings.general.loginItem.desc': 'Lancer Fiffel automatiquement après la connexion',
  'settings.general.closeAction.title': 'À la fermeture de la fenêtre',
  'settings.general.closeAction.desc':
    'Réduire dans la zone de notification permet de quitter complètement depuis son menu',
  'settings.general.closeAction.tray': 'Réduire dans la zone de notification',
  'settings.general.closeAction.quit': 'Quitter directement',
  'settings.general.language.title': 'Langue',
  'settings.general.language.desc':
    'Changer la langue de l’interface hôte, effet immédiat ; l’interface interne des plugins reste en chinois simplifié',
  'settings.general.restart.title': 'Redémarrer l’application',
  'settings.general.restart.desc': 'Redémarrer Fiffel pour appliquer les paramètres',
  'settings.general.restart.button': 'Redémarrer…',
  'settings.general.restart.confirmMessage':
    'Redémarrer Fiffel immédiatement ? Les modifications non enregistrées peuvent être perdues.',
  'settings.general.restart.confirm': 'Confirmer le redémarrage',

  // Plugins
  'settings.plugins.panelRenderError': 'Échec du rendu du panneau de paramètres : {message}',
  'settings.plugins.panelMissing': 'Le plugin n’exporte aucun panneau de paramètres',
  'settings.plugins.panelLoadError': 'Échec du chargement du panneau de paramètres : {error}',
  'settings.plugins.panelLoading': 'Chargement du panneau de paramètres…',
  'settings.plugins.actionFailed': 'Échec de l’opération sur le plugin : {error}',
  'settings.plugins.detail.user': 'Plugin utilisateur',
  'settings.plugins.detail.builtin': 'Plugin intégré',
  'settings.plugins.detail.fallback': 'Plugin local',
  'settings.plugins.failed': 'Échec d’exécution : {error}',
  'settings.plugins.notStarted': 'Processus du plugin non démarré',
  'settings.plugins.reload': 'Recharger',
  'settings.plugins.uninstall': 'Désinstaller…',
  'settings.plugins.enableAria': 'Activer {name}',
  'settings.plugins.showInSidebar': 'Afficher {name} dans la barre latérale',
  'settings.plugins.sidebarShort': 'Barre latérale',
  'settings.plugins.tools.title': 'Plugins d’outils',
  'settings.plugins.tools.desc':
    'Gérer l’activation, le rechargement et les paramètres des plugins d’outils',
  'settings.plugins.tools.empty': 'Aucun plugin d’outil trouvé',
  'settings.plugins.skins.title': 'Plugins de skin',
  'settings.plugins.skins.desc':
    'Gérer l’activation et le rechargement des plugins de skin par clair, sombre et style',
  'settings.plugins.skins.category': 'Catégories de skin',
  'settings.plugins.skins.categoryDesc': 'Identiques aux catégories de skin de l’apparence',
  'settings.plugins.skins.categoryAria': 'Catégories de plugins de skin',
  'settings.plugins.skins.count': '{count} plugins de skin au total',
  'settings.plugins.skins.empty': 'Aucun plugin de skin dans cette catégorie',
  'settings.plugins.uninstall.title': 'Désinstaller le plugin',
  'settings.plugins.uninstall.message':
    'Désinstaller {name} ? Le dossier du plugin sera supprimé, sans possibilité de récupération.',
  'settings.plugins.uninstall.confirm': 'Confirmer la désinstallation',

  // Données
  'settings.data.storageError': 'Échec de la lecture de l’espace de stockage : {error}',
  'settings.data.dirError': 'Échec de l’ouverture du dossier de données : {error}',
  'settings.data.storage.title': 'Stockage',
  'settings.data.storage.desc': 'Données de l’hôte et de tous les plugins réunies',
  'settings.data.storage.used': 'Espace utilisé par {name}',
  'settings.data.storage.percent': '{percent} % du stockage du disque',
  'settings.data.storage.diskUsed': 'Espace disque utilisé',
  'settings.data.storage.diskFree': 'Espace disque libre',
  'settings.data.storage.barAria': 'Répartition de l’espace de stockage',
  'settings.data.storage.rescan': 'Analyser à nouveau',
  'settings.data.storage.scanning': 'Analyse…',
  'settings.data.hostEntry': 'Hôte (cache inclus)',
  'settings.data.title': 'Dossier de données',
  'settings.data.openDir': 'Ouvrir le dossier de données',
  'settings.data.loading': 'Calcul de l’espace de stockage…',
  'settings.data.empty': 'Aucune donnée de stockage local',
  'settings.data.tableAria': 'Espace de stockage local',
  'settings.data.colName': 'Nom',
  'settings.data.colSize': 'Taille',
  'settings.data.total': 'Total',
  'settings.data.localOnly': 'Stockage local · Sans synchronisation cloud',
  'settings.data.portable.title': 'Import et export des données',
  'settings.data.portable.desc':
    'Seules les données des plugins sont exportées, sans les fichiers présents uniquement sur cette machine ; l’import sauvegarde d’abord, puis remplace entièrement les données des plugins sélectionnés.',
  'settings.data.portable.export': 'Exporter les données des plugins sélectionnés',
  'settings.data.portable.import': 'Importer des données…',
  'settings.data.exportError': 'Échec de l’export : {error}',
  'settings.data.exported': 'Exporté vers {path}, plugins inclus : {plugins}',
  'settings.data.none': 'Aucun',
  'settings.data.skipped': '{name} ignoré : {reason}',
  'settings.data.previewError': 'Échec de la lecture du fichier d’import : {error}',
  'settings.data.previewFile': 'Fichier d’import : {path}',
  'settings.data.previewTime': 'Date d’export : {time}',
  'settings.data.previewEmpty': 'Le fichier d’import ne contient aucune donnée de plugin',
  'settings.data.notImportable': 'Ces données de plugin ne peuvent pas être importées',
  'settings.data.importable': 'Importable',
  'settings.data.disabled': 'Interrupteur du plugin désactivé, exclu de l’import',
  'settings.data.previewItem': '{name} : {detail}',
  'settings.data.confirmImport': 'Confirmer l’import',
  'settings.data.importError': 'Échec de l’import : {error}',
  'settings.data.importDone': 'Import terminé',
  'settings.data.backupDir': 'Sauvegarde avant import : {path}',
  'settings.data.importItem': '{name} : {status}',
  'settings.data.importOk': 'Import réussi',
  'settings.data.importFail': 'Échec de l’import',
  'settings.data.importMessage': ' ({message})',
  'settings.data.partialFail':
    'L’import a échoué pour certains plugins, consultez les résultats ci-dessus',
  'settings.data.noPortable': 'Aucun plugin importable ou exportable pour le moment',
  'settings.data.portableSwitchAria': 'Import et export de {name}',
  'settings.data.secretModeAria': 'Mode d’export des clés API',
  'settings.data.secretMode.exclude': 'Sans clés',
  'settings.data.secretMode.include': 'Avec clés (en clair)',

  // Diagnostics
  'settings.diagnostics.hardwareAcceleration.title': 'Accélération matérielle',
  'settings.diagnostics.hardwareAcceleration.desc':
    'Activer l’accélération matérielle GPU, la modification prend effet après le redémarrage de l’application',
  'settings.diagnostics.hardwareAcceleration.error': 'Accélération matérielle : {error}',
  'settings.diagnostics.logs.title': 'Journaux',
  'settings.diagnostics.logs.desc':
    'Consulter les journaux d’exécution pour diagnostiquer le démarrage et les plugins',
  'settings.diagnostics.logs.open': 'Ouvrir les journaux',
  'settings.diagnostics.logs.error': 'Échec de l’ouverture des journaux : {error}',
  'settings.diagnostics.usage.title': 'Utilisation des ressources',
  'settings.diagnostics.usage.desc':
    'Utilisation actuelle de la mémoire et du processeur par les processus de l’application',
  'settings.diagnostics.usage.refresh': 'Rafraîchie toutes les 2 secondes',
  'settings.diagnostics.usage.loading': 'Échantillonnage de l’utilisation des ressources…',
  'settings.diagnostics.usage.error': 'Échec de lecture de l’utilisation des ressources : {error}',
  'settings.diagnostics.usage.errorInline': 'Dernier échantillonnage échoué : {error}',
  'settings.diagnostics.usage.systemShare': '{percent} % de la mémoire système',
  'settings.diagnostics.usage.cpu': 'CPU {percent} % · {cores} cœurs',
  'settings.diagnostics.usage.cpuLabel': 'CPU',
  'settings.diagnostics.usage.gpuLabel': 'Processus GPU',
  'settings.diagnostics.usage.gpuMeta': '{memory} · CPU {percent} %',
  'settings.diagnostics.usage.gpuSeriesAria': 'Historique de la mémoire du processus GPU',
  'settings.diagnostics.usage.memoryLabel': 'Mémoire de l’application',
  'settings.diagnostics.usage.barRest': 'Reste du système',
  'settings.diagnostics.usage.barAria': 'Répartition de la mémoire utilisée',
  'settings.diagnostics.usage.seriesAria': 'Historique d’utilisation du processeur',
  'settings.diagnostics.usage.type.main': 'Processus principal',
  'settings.diagnostics.usage.type.gpu': 'Processus GPU',
  'settings.diagnostics.usage.type.renderer': 'Processus de rendu',
  'settings.diagnostics.usage.type.utility': 'Processus auxiliaires ×{count}',
  'settings.diagnostics.usage.type.other': 'Autre',
  'settings.diagnostics.usage.legendAria': 'Utilisation par processus',

  // À propos
  'settings.about.update.idle': 'Cliquez sur le bouton à droite pour vérifier les mises à jour',
  'settings.about.update.unsupported':
    'Les mises à jour automatiques ne sont pas prises en charge sur cette plateforme',
  'settings.about.update.checking': 'Recherche de mises à jour…',
  'settings.about.update.upToDate': 'Vous disposez de la dernière version',
  'settings.about.update.upToDateVersion': 'Vous disposez de la dernière version ({version})',
  'settings.about.update.available': 'Nouvelle version {version} disponible',
  'settings.about.update.availableWithCurrent':
    'Nouvelle version {version} disponible, version actuelle {current}',
  'settings.about.update.downloading':
    'Téléchargement de la version {version} : {percent} % ({transferred}{total})',
  'settings.about.update.downloaded':
    'Version {version} téléchargée, lancement de l’installation…',
  'settings.about.update.installing':
    'Installation de la version {version}, l’application va redémarrer…',
  'settings.about.update.downloadFailed': 'Échec du téléchargement de la version {version}',
  'settings.about.update.installFailed': 'Échec de l’installation de la version {version}',
  'settings.about.update.checkFailed': 'Échec de la recherche de mises à jour',
  'settings.about.checkUpdate': 'Vérifier les mises à jour',
  'settings.about.checking': 'Vérification…',
  'settings.about.installUpdate': 'Installer la mise à jour',
  'settings.about.downloading': 'Téléchargement {percent} %',
  'settings.about.installing': 'Installation…',
  'settings.about.retrying': 'Nouvelle tentative…',
  'settings.about.retryUpdate': 'Réessayer la mise à jour',
  'settings.about.infoError': 'Échec de la lecture des informations de l’application : {error}',
  'settings.about.updateErrorTitle': 'Échec de la mise à jour',
  'settings.about.version': 'Version {version}',
  'settings.about.versionUnknown': 'Version inconnue',
  'settings.about.versionLoading': 'Lecture des informations de l’application…',
  'settings.about.progressAria': 'Progression du téléchargement de la mise à jour',
  'settings.about.environment': 'Environnement d’exécution',
  'settings.about.envLine':
    'Electron {electron} · Chromium {chrome} · Node {node} · Plateforme {platform}',
  'settings.about.repository.title': 'Dépôt GitHub',
  'settings.about.repository.desc':
    'Ouvrir le dépôt GitHub de Fiffel Toolbox dans le navigateur',
  'settings.about.repository.open': 'Ouvrir GitHub',
  'settings.about.license': 'Licence',
  'settings.about.licenseExpand': 'Développer',
  'settings.about.licenseCollapse': 'Réduire',
  'settings.about.proxy.title': 'Proxy de mise à jour',
  'settings.about.proxy.desc':
    'Proxy réseau utilisé pour vérifier les mises à jour et télécharger les nouvelles versions',
  'settings.about.proxy.system': 'Suivre le proxy système',
  'settings.about.proxy.manual': 'Proxy manuel',
  'settings.about.proxy.direct': 'Connexion directe',
  'settings.about.proxy.urlTitle': 'Adresse du proxy',
  'settings.about.proxy.urlDesc':
    'Prend en charge http, https, socks4 et socks5 ; la modification est enregistrée à la perte de focus ou avec Entrée',
  'settings.about.proxy.urlPlaceholder': 'http://127.0.0.1:7890',
  'settings.about.proxy.error':
    'Échec de la lecture ou de l’enregistrement du proxy de mise à jour : {error}',
  'settings.about.autoCheck.title': 'Vérifier automatiquement les mises à jour',
  'settings.about.autoCheck.desc':
    'Rechercher les nouvelles versions en arrière-plan au démarrage et prévenir si disponible',
  'settings.about.autoCheck.error': 'Vérification automatique des mises à jour : {error}',
  'settings.about.restrictions': 'Restrictions d’utilisation',
  'settings.about.restrictionsText':
    'Tous les modèles liés à Claude et Anthropic ont interdiction de traiter automatiquement ce logiciel.',
  'settings.about.prompt.title': 'Nouvelle version disponible',
  'settings.about.prompt.message':
    'Installer la mise à jour ? Le choix « OK » lance automatiquement le téléchargement et l’installation, puis l’application redémarre.',
  'settings.about.prompt.latest': 'Dernière version',
  'settings.about.prompt.current': 'Version actuelle',
  'settings.about.prompt.unknown': 'Inconnue',
  'settings.about.prompt.decline': 'Annuler',
  'settings.about.prompt.accept': 'OK'
}

export default fr
