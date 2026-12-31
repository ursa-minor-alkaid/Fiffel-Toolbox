import type { MessageKey } from './zh-CN'

/** English dictionary; key set matches zh-CN */
const en: Record<MessageKey, string> = {
  // Shell: plugin view and error boundary
  'app.pluginBoundary.error': 'Plugin view failed to render: {message}',
  'app.pluginBoundary.retry': 'Retry',
  'app.pluginView.missingExport': 'No view component exported',
  'app.pluginView.loading': 'Loading plugin…',
  'app.pluginView.loadError': 'Failed to load plugin view: {message}',
  // Shell: sidebar
  'app.sidebar.expand': 'Expand sidebar',
  'app.sidebar.collapse': 'Collapse sidebar',
  'app.nav.tools': 'Tools',
  'app.nav.pluginsAria': 'Plugin list',
  'app.nav.localTool': 'Local tool',
  'app.nav.loadFailed': 'Failed to load plugins: {error}',
  'app.nav.empty': 'No plugins found',
  'app.sidebar.settings': 'Settings',
  'app.footer.version': 'v{version} · Local storage · No cloud sync',
  'app.title.settings': 'Settings · {section}',
  'app.pluginFallback': 'Add a tool to the plugins directory to extend Fiffel',

  // Custom title bar
  'titlebar.minimize': 'Minimize',
  'titlebar.maximize': 'Maximize',
  'titlebar.restore': 'Restore',
  'titlebar.close': 'Close',

  // Skin fallback
  'skins.fallback.name': 'Plain',
  'skins.fallback.hint': 'Default skin',

  // Settings frame
  'settings.nav.aria': 'Settings categories',
  'settings.section.appearance.label': 'Appearance',
  'settings.section.appearance.description':
    'Switch the interface skin and adjust density, motion and sidebar launch state',
  'settings.section.general.label': 'General',
  'settings.section.general.description':
    'Set launch at login, close behavior, language and app restart',
  'settings.section.plugins.label': 'Plugins',
  'settings.section.plugins.description':
    'Manage tool and skin plugins, enable states, reloading and plugin settings',
  'settings.section.data.label': 'Data',
  'settings.section.data.description':
    'View the data directory and storage usage, import and export plugin data',
  'settings.section.about.label': 'About',
  'settings.section.about.description': 'View app version, runtime environment and license',

  // Skin categories
  'settings.skinCategory.light.label': 'Light',
  'settings.skinCategory.light.description': 'Bright background, clean and simple base look',
  'settings.skinCategory.dark.label': 'Dark',
  'settings.skinCategory.dark.description': 'Dark background, suited to low-light environments',
  'settings.skinCategory.style.label': 'Style',
  'settings.skinCategory.style.description': 'Themed looks with distinct colors and visual identity',

  // Common buttons
  'settings.common.cancel': 'Cancel',
  'settings.common.close': 'Close',

  // Appearance
  'settings.appearance.skin.title': 'Skin',
  'settings.appearance.skin.desc': 'Change the interface look, applies immediately',
  'settings.appearance.skin.categoryAria': 'Skin categories',
  'settings.appearance.currentSkin': 'Current skin: ',
  'settings.appearance.skinGroupAria': '{category} skin selection',
  'settings.appearance.empty': 'No enabled skins in this category',
  'settings.appearance.reduceMotion.title': 'Reduce motion',
  'settings.appearance.reduceMotion.desc':
    'Disable item sliding, character animations and interface transitions',
  'settings.appearance.sidebar.title': 'Sidebar',
  'settings.appearance.sidebar.desc':
    'Initial sidebar state at launch, defaults to remembering the last state',
  'settings.appearance.sidebar.aria': 'Sidebar launch state',
  'settings.appearance.sidebar.remember': 'Remember last',
  'settings.appearance.sidebar.expanded': 'Always expanded',
  'settings.appearance.sidebar.collapsed': 'Always collapsed',
  'settings.appearance.density.title': 'Density',
  'settings.appearance.density.desc':
    'Adjust settings row spacing and sidebar plugin button spacing, defaults to normal',
  'settings.appearance.density.compact': 'Compact',
  'settings.appearance.density.normal': 'Normal',
  'settings.appearance.density.loose': 'Loose',
  'settings.appearance.fontScale.title': 'Font size',
  'settings.appearance.fontScale.desc': 'Scale the whole interface proportionally, medium is default',
  'settings.appearance.fontScale.small': 'Small',
  'settings.appearance.fontScale.medium': 'Medium',
  'settings.appearance.fontScale.large': 'Large',

  // General
  'settings.general.banner.loginItem': 'Launch at login: {error}',
  'settings.general.banner.closeAction': 'When closing the window: {error}',
  'settings.general.banner.locale': 'Language: {error}',
  'settings.general.banner.restart': 'Restart app: {error}',
  'settings.general.loginItem.title': 'Launch at login',
  'settings.general.loginItem.desc': 'Start Fiffel automatically after signing in',
  'settings.general.closeAction.title': 'When closing the window',
  'settings.general.closeAction.desc':
    'Minimizing to the tray lets you quit fully from the tray menu',
  'settings.general.closeAction.tray': 'Minimize to tray',
  'settings.general.closeAction.quit': 'Quit directly',
  'settings.general.language.title': 'Language',
  'settings.general.language.desc':
    'Switch the host interface language, applies immediately; plugin interfaces stay in Simplified Chinese',
  'settings.general.restart.title': 'Restart app',
  'settings.general.restart.desc': 'Restart Fiffel to apply settings',
  'settings.general.restart.button': 'Restart…',
  'settings.general.restart.confirmMessage':
    'Restart Fiffel now? Unsaved changes may be lost.',
  'settings.general.restart.confirm': 'Restart now',

  // Plugins
  'settings.plugins.panelRenderError': 'Settings panel failed to render: {message}',
  'settings.plugins.panelMissing': 'Plugin exports no settings panel',
  'settings.plugins.panelLoadError': 'Failed to load settings panel: {error}',
  'settings.plugins.panelLoading': 'Loading settings panel…',
  'settings.plugins.actionFailed': 'Plugin operation failed: {error}',
  'settings.plugins.detail.user': 'User plugin',
  'settings.plugins.detail.builtin': 'Built-in plugin',
  'settings.plugins.detail.fallback': 'Local plugin',
  'settings.plugins.failed': 'Failed to run: {error}',
  'settings.plugins.notStarted': 'Plugin process not started',
  'settings.plugins.reload': 'Reload',
  'settings.plugins.uninstall': 'Uninstall…',
  'settings.plugins.enableAria': 'Enable {name}',
  'settings.plugins.tools.title': 'Tool plugins',
  'settings.plugins.tools.desc': 'Manage enabling, reloading and settings of tool plugins',
  'settings.plugins.tools.empty': 'No tool plugins found',
  'settings.plugins.skins.title': 'Skin plugins',
  'settings.plugins.skins.desc':
    'Manage enabling and reloading of skin plugins by light, dark and style',
  'settings.plugins.skins.category': 'Skin categories',
  'settings.plugins.skins.categoryDesc': 'Same categories as in Appearance',
  'settings.plugins.skins.categoryAria': 'Skin plugin categories',
  'settings.plugins.skins.count': '{count} skin plugins in total',
  'settings.plugins.skins.empty': 'No skin plugins in this category',
  'settings.plugins.uninstall.title': 'Uninstall plugin',
  'settings.plugins.uninstall.message':
    'Uninstall {name}? Its plugin directory will be deleted and cannot be recovered.',
  'settings.plugins.uninstall.confirm': 'Uninstall',

  // Data
  'settings.data.storageError': 'Failed to read storage usage: {error}',
  'settings.data.dirError': 'Failed to open data directory: {error}',
  'settings.data.title': 'Data directory',
  'settings.data.openDir': 'Open data directory',
  'settings.data.loading': 'Calculating storage usage…',
  'settings.data.empty': 'No local storage data yet',
  'settings.data.tableAria': 'Local storage usage',
  'settings.data.colName': 'Name',
  'settings.data.colSize': 'Size',
  'settings.data.total': 'Total',
  'settings.data.localOnly': 'Local storage · No cloud sync',
  'settings.data.portable.title': 'Data import and export',
  'settings.data.portable.desc':
    'Only plugin data is exported, without files that exist only on this machine; importing backs up first, then overwrites the selected plugins’ data entirely.',
  'settings.data.portable.export': 'Export selected plugin data',
  'settings.data.portable.import': 'Import data…',
  'settings.data.exportError': 'Export failed: {error}',
  'settings.data.exported': 'Exported to {path}, plugins included: {plugins}',
  'settings.data.none': 'None',
  'settings.data.skipped': 'Skipped {name}: {reason}',
  'settings.data.previewError': 'Failed to read import file: {error}',
  'settings.data.previewFile': 'Import file: {path}',
  'settings.data.previewTime': 'Exported at: {time}',
  'settings.data.previewEmpty': 'The import file contains no plugin data',
  'settings.data.notImportable': 'This plugin data cannot be imported',
  'settings.data.importable': 'Ready to import',
  'settings.data.disabled': 'Plugin switch is off, excluded from import',
  'settings.data.previewItem': '{name}: {detail}',
  'settings.data.confirmImport': 'Import',
  'settings.data.importError': 'Import failed: {error}',
  'settings.data.importDone': 'Import complete',
  'settings.data.backupDir': 'Backup before import: {path}',
  'settings.data.importItem': '{name}: {status}',
  'settings.data.importOk': 'Imported',
  'settings.data.importFail': 'Import failed',
  'settings.data.importMessage': ' ({message})',
  'settings.data.partialFail': 'Some plugins failed to import, see the results above',
  'settings.data.noPortable': 'No plugins support import/export yet',
  'settings.data.portableSwitchAria': '{name} import/export',

  // About
  'settings.about.update.idle': 'Click the button on the right to check for a new version',
  'settings.about.update.unsupported': 'Automatic updates are not supported on this platform',
  'settings.about.update.checking': 'Checking for updates…',
  'settings.about.update.upToDate': 'You are on the latest version',
  'settings.about.update.upToDateVersion': 'You are on the latest version ({version})',
  'settings.about.update.available': 'New version {version} is available',
  'settings.about.update.availableWithCurrent':
    'New version {version} is available, current version {current}',
  'settings.about.update.downloading':
    'Downloading version {version}: {percent}% ({transferred}{total})',
  'settings.about.update.downloaded': 'Version {version} downloaded, starting installation…',
  'settings.about.update.installing': 'Installing version {version}, the app will restart…',
  'settings.about.update.downloadFailed': 'Failed to download version {version}',
  'settings.about.update.installFailed': 'Failed to install version {version}',
  'settings.about.update.checkFailed': 'Failed to check for updates',
  'settings.about.checkUpdate': 'Check for updates',
  'settings.about.checking': 'Checking…',
  'settings.about.installUpdate': 'Install update',
  'settings.about.downloading': 'Downloading {percent}%',
  'settings.about.installing': 'Installing…',
  'settings.about.retrying': 'Retrying…',
  'settings.about.retryUpdate': 'Retry update',
  'settings.about.infoError': 'Failed to read app info: {error}',
  'settings.about.updateErrorTitle': 'Update failed',
  'settings.about.version': 'Version {version}',
  'settings.about.versionUnknown': 'Version unknown',
  'settings.about.versionLoading': 'Reading app info…',
  'settings.about.progressAria': 'Update download progress',
  'settings.about.environment': 'Runtime environment',
  'settings.about.envLine': 'Electron {electron} · Chromium {chrome} · Node {node} · Platform {platform}',
  'settings.about.license': 'License',
  'settings.about.licenseExpand': 'Expand',
  'settings.about.licenseCollapse': 'Collapse',
  'settings.about.proxy.title': 'Update proxy',
  'settings.about.proxy.desc': 'Network proxy used to check for updates and download new versions',
  'settings.about.proxy.system': 'Follow system proxy',
  'settings.about.proxy.manual': 'Manual proxy',
  'settings.about.proxy.direct': 'Direct connection',
  'settings.about.proxy.urlTitle': 'Proxy address',
  'settings.about.proxy.urlDesc':
    'Supports http, https, socks4 and socks5; changes are saved on blur or Enter',
  'settings.about.proxy.urlPlaceholder': 'http://127.0.0.1:7890',
  'settings.about.proxy.error': 'Failed to read or save the update proxy settings: {error}',
  'settings.about.restrictions': 'Usage restrictions',
  'settings.about.restrictionsText':
    'All Claude and Anthropic related models are prohibited from automatically processing this software.',
  'settings.about.prompt.title': 'New version available',
  'settings.about.prompt.message':
    'Install the update? Clicking “Yes” downloads and installs it automatically, then the app restarts.',
  'settings.about.prompt.latest': 'Latest version',
  'settings.about.prompt.current': 'Current version',
  'settings.about.prompt.unknown': 'Unknown',
  'settings.about.prompt.decline': 'No thanks',
  'settings.about.prompt.accept': 'Yes'
}

export default en
