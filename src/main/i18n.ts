import type { Locale } from '../shared/types'

/** 主进程用户可见文案字典：zh-CN 为基准，其余语言必须与基准键集合完全一致 */
const zhCN = {
  'tray.tooltip': '{app} · 左键显示，右键菜单',
  'tray.show': '显示主界面',
  'tray.restart': '重启应用',
  'tray.quit': '退出 {app}',
  'dialog.restartFailedTitle': '重启失败：构建未通过',
  'dialog.allFiles': '所有文件',
  'data.bundleFilterName': 'Fiffel 数据包',
  'data.reasonPluginNotLoaded': '插件未加载',
  'data.reasonNoExport': '插件未声明导出能力',
  'data.reasonNoExportData': '导出处理器未返回数据',
  'data.reasonNoImport': '插件未声明导入能力',
  'data.reasonNoPluginData': '数据包中没有该插件的数据',
  'update.missingLatestYml':
    '当前最新发布版本缺少更新描述文件（latest.yml），暂时无法在线更新，请等待新版本发布后重试。',
  'update.unknownError': '更新过程中发生未知错误',
  'update.unsupportedPlatform': '当前平台暂不支持自动更新',
  'update.serviceUnavailable': '更新服务不可用',
  'update.proxyUrlEmpty': '已选择手动代理，但未填写代理地址',
  'fs.labelRelative': '插件 {id} 的相对路径',
  'fs.labelAbsolute': '插件 {id} 的绝对路径',
  'fs.labelLegacy': '插件 {id} 的 legacy 路径',
  'fs.mustBeString': '{label} 必须是相对路径字符串',
  'fs.mustBeRelative': '{label} 必须为相对路径：{path}',
  'fs.outsideAllowedDir': '{label} 越出允许的目录：{path}',
  'fs.mustBeAbsolute': '{label} 必须为绝对路径：{path}',
  'error.settingsUnreadable': '应用设置文件不可读或已损坏（{reason}）',
  'error.settingsWriteStopped': '应用设置文件不可读或已损坏，已停止写入以避免覆盖数据',
  'error.settingsPatchNotObject': '设置更新参数必须是对象',
  'error.invalidCloseAction': '关闭行为只能是 tray 或 quit',
  'error.invalidDisabledPlugins': 'disabledPlugins 必须是插件 id 字符串数组',
  'error.invalidLocale': '界面语言只能是 zh-CN、zh-TW、en 或 fr',
  'error.invalidUpdateProxyMode': '更新代理模式只能是 system、manual 或 direct',
  'error.invalidUpdateProxyUrl':
    '代理地址必须以 http://、https://、socks4:// 或 socks5:// 开头',
  'error.invalidAlwaysOnTop': '始终置顶参数必须是布尔值',
  'error.invalidHardwareAcceleration': '硬件加速参数必须是布尔值',
  'error.invalidUpdateAutoCheck': '自动检查更新参数必须是布尔值',
  'error.openLogsFailed': '打开日志目录失败: {message}',
  'error.noCleanBuildRoot': '未找到可用于构建的无 # 字符盘符路径',
  'error.buildExitCode': '构建进程退出码 {code}',
  'error.noArgsAllowed': '{channel} 不接受参数',
  'error.untrustedRenderer': '拒绝来自非应用页面的调用',
  'error.invalidLoginItem': '开机自启参数必须是布尔值',
  'error.openUserDataFailed': '打开用户数据目录失败: {message}',
  'error.invalidPluginIdList': '插件 ID 列表必须是字符串数组，且元素不能为空',
  'error.invalidDataExportOptions': '数据导出选项格式不正确：includeSecrets 必须是布尔值',
  'error.importPayloadNotObject': '导入参数必须是对象',
  'error.invalidBundlePath': '数据包路径必须是非空字符串',
  'error.pluginMissingManifest': '插件缺少 manifest',
  'error.pluginIdInvalid':
    '插件 id 非法（只允许小写字母、数字与连字符，且以字母或数字开头）：{id}',
  'error.pluginIdDirMismatch': '插件 id 与目录名不一致：目录 {dir}，manifest {id}',
  'error.pluginMissingName': '插件 {id} 缺少 manifest.name',
  'error.pluginInvalidIcon': '插件 {id} 的 manifest.icon 非法：必须是非空字符串或合法图标对象',
  'error.pluginInvalidKind': '插件 {id} 的 manifest.kind 只能是 tool 或 skin',
  'error.pluginInvalidEntry': '插件 {id} 的 manifest.entry 必须包含非空字符串 main 与 view',
  'error.pluginInvalidSettings': '插件 {id} 的 manifest.settings 必须包含非空 title 与 export',
  'error.pluginProtocolsNotArray': '插件 {id} 的 manifest.protocols 必须是数组',
  'error.pluginProtocolSchemeMissing': '插件 {id} 的 manifest.protocols 每一项都必须有非空 scheme',
  'error.pluginMissingPermissions': '插件 {id} 缺少 manifest.permissions（必须是数组）',
  'error.pluginUnknownPermission': '插件 {id} 的 manifest.permissions 含未知权限：{permission}',
  'error.pluginMissingProtocolPermission':
    '插件 {id} 声明了 manifest.protocols，但 manifest.permissions 缺少 protocol',
  'error.pluginInvalidHandshake': '插件 {id} 握手数据无效',
  'error.pluginInvalidHandlerNames': '插件 {id} 回传的 handlerNames 无效',
  'error.pluginDuplicateHandlerNames': '插件 {id} 回传的 handlerNames 含重复项',
  'error.pluginInvalidProtocolSchemes': '插件 {id} 回传的 protocolSchemes 无效',
  'error.pluginUndeclaredProtocol': '插件 {id} 的协议处理器 {scheme} 未在 manifest.protocols 中声明',
  'error.pluginInvalidLifecycleHooks': '插件 {id} 回传的 lifecycleHooks 无效',
  'error.pluginMissingExportHandler': '插件 {id} 声明的导出处理器 {handler} 不存在',
  'error.pluginMissingImportHandler': '插件 {id} 声明的导入处理器 {handler} 不存在',
  'error.pluginPermissionUndefined': '插件 {id} 未声明 manifest.permissions，拒绝调用 {capability}',
  'error.pluginPermissionDenied': '插件 {id} 未声明权限 {permission}，拒绝调用 {capability}',
  'error.invalidStorageKey': '插件存储键非法：{key}',
  'error.pluginUnknownCapability': '插件 {id} 调用未知能力：{capability}',
  'error.pluginDuplicateId': '插件 id 重复：{id}',
  'error.invalidPluginId': '无效的插件 ID',
  'error.invalidMethodName': '无效的方法名',
  'error.pluginNotLoaded': '插件未加载: {id}',
  'error.pluginMethodNotFound': '插件 {id} 没有方法 {method}',
  'error.pluginNotFound': '插件不存在: {id}',
  'error.builtinPluginNotUninstallable': '内置插件不可卸载: {id}',
  'error.invalidPluginEnabled': '启用状态必须是布尔值',
  'error.pluginIdListNotArray': '插件 ID 列表必须是字符串数组',
  'error.pluginIdEmpty': '插件 ID 必须是非空字符串',
  'error.readBundleFailed': '读取数据包失败：{reason}',
  'error.bundleInvalidJson': '数据包不是有效的 JSON：{reason}',
  'error.bundleNotObject': '数据包内容必须是对象',
  'error.bundleInvalidApp': '数据包标识无效：app 字段不是 fiffel',
  'error.bundleInvalidKind': '数据包类型无效：kind 字段不是 fiffel-data',
  'error.bundleMissingVersion': '数据包缺少有效的版本号',
  'error.bundleUnsupportedVersion': '不支持的数据包版本 {version}，当前仅支持版本 {supported}',
  'error.bundleMissingPlugins': '数据包缺少插件数据列表',
  'error.bundleEntryInvalid': '数据包第 {index} 个插件条目格式无效',
  'error.bundleEntryMissingId': '数据包第 {index} 个插件条目缺少 pluginId',
  'error.exportPluginFailed': '导出插件 {name} 失败：{reason}',
  'error.nothingToExport': '没有可导出的数据',
  'error.writeBundleFailed': '写入数据包失败：{reason}',
  'error.backupBeforeImportFailed': '导入前备份失败：{reason}',
  'error.storeCorruptBackedUp':
    '存储 {ns} 已损坏（{reason}），原文件已备份到 {backupPath}，已停止读写以避免覆盖数据',
  'error.storeCorruptBackupFailed': '存储 {ns} 已损坏（{reason}），且备份失败，已停止读写以避免覆盖数据',
  'error.storeReadFailed': '读取存储 {ns} 失败（{code}），已停止读写以避免覆盖数据',
  'error.jsonParseFailed': 'JSON 解析失败',
  'error.unknownCode': '未知错误',
  'error.pluginStoreReadFailed':
    '插件 {id} 读取存储 {key} 失败（{code}），已停止读写以避免覆盖数据',
  'error.pluginJsonParseFailed': '插件 {id} 解析 JSON 失败（{path}）：{reason}',
  'error.formatError': '格式错误',
  'error.cannotRemoveDataRoot': '插件 {id} 不允许删除自己的数据根目录',
  'error.cannotRenameDataRoot': '插件 {id} 不允许重命名自己的数据根目录',
  'error.pluginProcessAlreadyStarted': '插件 {id} 进程已启动',
  'error.pluginStartTimeout': '插件 {id} 启动超时（{timeout}ms）',
  'error.pluginProcessMessage': '插件 {id} {reason}',
  'error.pluginProcessNotRunning': '进程未运行',
  'error.pluginProcessStopped': '进程已停止',
  'error.pluginProcessExitCode': '子进程已退出（退出码 {code}）',
  'error.invalidCapabilityArgs': '能力调用参数无效',
  'error.pluginCallTimeout': '插件 {id} 调用超时（{timeout}ms）',
  'error.secretsUnavailable': '系统加密不可用，已拒绝保存密钥，请勿在当前环境存放 API Key',
  'error.secretOtherPlugin': '密文属于其它插件，拒绝用插件 {id} 解密',
  'error.secretDecryptFailed': '密钥解密失败，密文已原样保留，未做任何修改',
  'error.protocolReadRequestFailed': '读取协议请求失败：{reason}',
  'error.protocolInvalidResponse': '插件协议响应无效：{reason}',
  'error.protocolRequestFailed': '插件协议请求失败：{reason}'
} as const

/** 字典键类型，四份字典共用 */
export type MessageKey = keyof typeof zhCN

/** 占位参数：模板中的 {name} 按同名键替换 */
export type MessageParams = Record<string, string | number>

const zhTW: Record<MessageKey, string> = {
  'tray.tooltip': '{app} · 左鍵顯示，右鍵選單',
  'tray.show': '顯示主介面',
  'tray.restart': '重新啟動應用程式',
  'tray.quit': '結束 {app}',
  'dialog.restartFailedTitle': '重新啟動失敗：建置未通過',
  'dialog.allFiles': '所有檔案',
  'data.bundleFilterName': 'Fiffel 資料包',
  'data.reasonPluginNotLoaded': '外掛未載入',
  'data.reasonNoExport': '外掛未宣告匯出能力',
  'data.reasonNoExportData': '匯出處理器未回傳資料',
  'data.reasonNoImport': '外掛未宣告匯入能力',
  'data.reasonNoPluginData': '資料包中沒有該外掛的資料',
  'update.missingLatestYml':
    '目前最新發行版本缺少更新描述檔（latest.yml），暫時無法線上更新，請等待新版本發佈後重試。',
  'update.unknownError': '更新過程中發生未知錯誤',
  'update.unsupportedPlatform': '目前平台暫不支援自動更新',
  'update.serviceUnavailable': '更新服務無法使用',
  'update.proxyUrlEmpty': '已選擇手動代理，但未填寫代理位址',
  'fs.labelRelative': '外掛 {id} 的相對路徑',
  'fs.labelAbsolute': '外掛 {id} 的絕對路徑',
  'fs.labelLegacy': '外掛 {id} 的 legacy 路徑',
  'fs.mustBeString': '{label} 必須是相對路徑字串',
  'fs.mustBeRelative': '{label} 必須為相對路徑：{path}',
  'fs.outsideAllowedDir': '{label} 越出允許的目錄：{path}',
  'fs.mustBeAbsolute': '{label} 必須為絕對路徑：{path}',
  'error.settingsUnreadable': '應用程式設定檔案無法讀取或已損毀（{reason}）',
  'error.settingsWriteStopped': '應用程式設定檔案無法讀取或已損毀，已停止寫入以避免覆蓋資料',
  'error.settingsPatchNotObject': '設定更新參數必須是物件',
  'error.invalidCloseAction': '關閉行為只能是 tray 或 quit',
  'error.invalidDisabledPlugins': 'disabledPlugins 必須是外掛 id 字串陣列',
  'error.invalidLocale': '介面語言只能是 zh-CN、zh-TW、en 或 fr',
  'error.invalidUpdateProxyMode': '更新代理模式只能是 system、manual 或 direct',
  'error.invalidUpdateProxyUrl':
    '代理位址必須以 http://、https://、socks4:// 或 socks5:// 開頭',
  'error.invalidAlwaysOnTop': '始終置頂參數必須是布林值',
  'error.invalidHardwareAcceleration': '硬體加速參數必須是布林值',
  'error.invalidUpdateAutoCheck': '自動檢查更新參數必須是布林值',
  'error.openLogsFailed': '開啟日誌目錄失敗: {message}',
  'error.noCleanBuildRoot': '找不到可用於建置且不含 # 字元的磁碟機路徑',
  'error.buildExitCode': '建置程序退出碼 {code}',
  'error.noArgsAllowed': '{channel} 不接受參數',
  'error.untrustedRenderer': '拒絕來自非應用程式頁面的呼叫',
  'error.invalidLoginItem': '開機自啟動參數必須是布林值',
  'error.openUserDataFailed': '開啟使用者資料目錄失敗: {message}',
  'error.invalidPluginIdList': '外掛 ID 清單必須是字串陣列，且元素不能為空',
  'error.invalidDataExportOptions': '資料匯出選項格式不正確：includeSecrets 必須是布林值',
  'error.importPayloadNotObject': '匯入參數必須是物件',
  'error.invalidBundlePath': '資料包路徑必須是非空字串',
  'error.pluginMissingManifest': '外掛缺少 manifest',
  'error.pluginIdInvalid':
    '外掛 id 無效（只允許小寫字母、數字與連字號，且以字母或數字開頭）：{id}',
  'error.pluginIdDirMismatch': '外掛 id 與目錄名稱不一致：目錄 {dir}，manifest {id}',
  'error.pluginMissingName': '外掛 {id} 缺少 manifest.name',
  'error.pluginInvalidIcon': '外掛 {id} 的 manifest.icon 無效：必須是非空字串或合法圖示物件',
  'error.pluginInvalidKind': '外掛 {id} 的 manifest.kind 只能是 tool 或 skin',
  'error.pluginInvalidEntry': '外掛 {id} 的 manifest.entry 必須包含非空字串 main 與 view',
  'error.pluginInvalidSettings': '外掛 {id} 的 manifest.settings 必須包含非空 title 與 export',
  'error.pluginProtocolsNotArray': '外掛 {id} 的 manifest.protocols 必須是陣列',
  'error.pluginProtocolSchemeMissing': '外掛 {id} 的 manifest.protocols 每一項都必須有非空 scheme',
  'error.pluginMissingPermissions': '外掛 {id} 缺少 manifest.permissions（必須是陣列）',
  'error.pluginUnknownPermission': '外掛 {id} 的 manifest.permissions 含未知權限：{permission}',
  'error.pluginMissingProtocolPermission':
    '外掛 {id} 宣告了 manifest.protocols，但 manifest.permissions 缺少 protocol',
  'error.pluginInvalidHandshake': '外掛 {id} 握手資料無效',
  'error.pluginInvalidHandlerNames': '外掛 {id} 回傳的 handlerNames 無效',
  'error.pluginDuplicateHandlerNames': '外掛 {id} 回傳的 handlerNames 含重複項',
  'error.pluginInvalidProtocolSchemes': '外掛 {id} 回傳的 protocolSchemes 無效',
  'error.pluginUndeclaredProtocol': '外掛 {id} 的協定處理器 {scheme} 未在 manifest.protocols 中宣告',
  'error.pluginInvalidLifecycleHooks': '外掛 {id} 回傳的 lifecycleHooks 無效',
  'error.pluginMissingExportHandler': '外掛 {id} 宣告的匯出處理器 {handler} 不存在',
  'error.pluginMissingImportHandler': '外掛 {id} 宣告的匯入處理器 {handler} 不存在',
  'error.pluginPermissionUndefined': '外掛 {id} 未宣告 manifest.permissions，拒絕呼叫 {capability}',
  'error.pluginPermissionDenied': '外掛 {id} 未宣告權限 {permission}，拒絕呼叫 {capability}',
  'error.invalidStorageKey': '外掛儲存鍵無效：{key}',
  'error.pluginUnknownCapability': '外掛 {id} 呼叫未知能力：{capability}',
  'error.pluginDuplicateId': '外掛 id 重複：{id}',
  'error.invalidPluginId': '無效的外掛 ID',
  'error.invalidMethodName': '無效的方法名稱',
  'error.pluginNotLoaded': '外掛未載入: {id}',
  'error.pluginMethodNotFound': '外掛 {id} 沒有方法 {method}',
  'error.pluginNotFound': '外掛不存在: {id}',
  'error.builtinPluginNotUninstallable': '內建外掛無法解除安裝: {id}',
  'error.invalidPluginEnabled': '啟用狀態必須是布林值',
  'error.pluginIdListNotArray': '外掛 ID 清單必須是字串陣列',
  'error.pluginIdEmpty': '外掛 ID 必須是非空字串',
  'error.readBundleFailed': '讀取資料包失敗：{reason}',
  'error.bundleInvalidJson': '資料包不是有效的 JSON：{reason}',
  'error.bundleNotObject': '資料包內容必須是物件',
  'error.bundleInvalidApp': '資料包標識無效：app 欄位不是 fiffel',
  'error.bundleInvalidKind': '資料包類型無效：kind 欄位不是 fiffel-data',
  'error.bundleMissingVersion': '資料包缺少有效的版本號',
  'error.bundleUnsupportedVersion': '不支援的資料包版本 {version}，目前僅支援版本 {supported}',
  'error.bundleMissingPlugins': '資料包缺少外掛資料清單',
  'error.bundleEntryInvalid': '資料包第 {index} 個外掛條目格式無效',
  'error.bundleEntryMissingId': '資料包第 {index} 個外掛條目缺少 pluginId',
  'error.exportPluginFailed': '匯出外掛 {name} 失敗：{reason}',
  'error.nothingToExport': '沒有可匯出的資料',
  'error.writeBundleFailed': '寫入資料包失敗：{reason}',
  'error.backupBeforeImportFailed': '匯入前備份失敗：{reason}',
  'error.storeCorruptBackedUp':
    '儲存 {ns} 已損毀（{reason}），原始檔案已備份至 {backupPath}，已停止讀寫以避免覆蓋資料',
  'error.storeCorruptBackupFailed': '儲存 {ns} 已損毀（{reason}），且備份失敗，已停止讀寫以避免覆蓋資料',
  'error.storeReadFailed': '讀取儲存 {ns} 失敗（{code}），已停止讀寫以避免覆蓋資料',
  'error.jsonParseFailed': 'JSON 解析失敗',
  'error.unknownCode': '未知錯誤',
  'error.pluginStoreReadFailed':
    '外掛 {id} 讀取儲存 {key} 失敗（{code}），已停止讀寫以避免覆蓋資料',
  'error.pluginJsonParseFailed': '外掛 {id} 解析 JSON 失敗（{path}）：{reason}',
  'error.formatError': '格式錯誤',
  'error.cannotRemoveDataRoot': '外掛 {id} 不允許刪除自己的資料根目錄',
  'error.cannotRenameDataRoot': '外掛 {id} 不允許重新命名自己的資料根目錄',
  'error.pluginProcessAlreadyStarted': '外掛 {id} 程序已啟動',
  'error.pluginStartTimeout': '外掛 {id} 啟動逾時（{timeout}ms）',
  'error.pluginProcessMessage': '外掛 {id} {reason}',
  'error.pluginProcessNotRunning': '程序未執行',
  'error.pluginProcessStopped': '程序已停止',
  'error.pluginProcessExitCode': '子程序已退出（退出碼 {code}）',
  'error.invalidCapabilityArgs': '能力呼叫參數無效',
  'error.pluginCallTimeout': '外掛 {id} 呼叫逾時（{timeout}ms）',
  'error.secretsUnavailable': '系統加密無法使用，已拒絕儲存金鑰，請勿在目前環境存放 API Key',
  'error.secretOtherPlugin': '密文屬於其他外掛，拒絕用外掛 {id} 解密',
  'error.secretDecryptFailed': '金鑰解密失敗，密文已原樣保留，未做任何修改',
  'error.protocolReadRequestFailed': '讀取協定請求失敗：{reason}',
  'error.protocolInvalidResponse': '外掛協定回應無效：{reason}',
  'error.protocolRequestFailed': '外掛協定請求失敗：{reason}'
}

const en: Record<MessageKey, string> = {
  'tray.tooltip': '{app} · Left-click to show, right-click for menu',
  'tray.show': 'Show main window',
  'tray.restart': 'Restart app',
  'tray.quit': 'Quit {app}',
  'dialog.restartFailedTitle': 'Restart failed: build failed',
  'dialog.allFiles': 'All Files',
  'data.bundleFilterName': 'Fiffel data bundle',
  'data.reasonPluginNotLoaded': 'Plugin not loaded',
  'data.reasonNoExport': 'Plugin does not declare export support',
  'data.reasonNoExportData': 'Export handler returned no data',
  'data.reasonNoImport': 'Plugin does not declare import support',
  'data.reasonNoPluginData': 'The bundle contains no data for this plugin',
  'update.missingLatestYml':
    'The latest release is missing the update metadata file (latest.yml), so online updates are temporarily unavailable. Please try again after a new release is published.',
  'update.unknownError': 'An unknown error occurred during the update',
  'update.unsupportedPlatform': 'Automatic updates are not supported on this platform yet',
  'update.serviceUnavailable': 'Update service is unavailable',
  'update.proxyUrlEmpty': 'Manual proxy is selected but no proxy address is set',
  'fs.labelRelative': 'relative path of plugin {id}',
  'fs.labelAbsolute': 'absolute path of plugin {id}',
  'fs.labelLegacy': 'legacy path of plugin {id}',
  'fs.mustBeString': '{label} must be a relative path string',
  'fs.mustBeRelative': '{label} must be a relative path: {path}',
  'fs.outsideAllowedDir': '{label} escapes the allowed directory: {path}',
  'fs.mustBeAbsolute': '{label} must be an absolute path: {path}',
  'error.settingsUnreadable': 'App settings file is unreadable or corrupted ({reason})',
  'error.settingsWriteStopped':
    'App settings file is unreadable or corrupted; writing has stopped to avoid overwriting data',
  'error.settingsPatchNotObject': 'Settings update payload must be an object',
  'error.invalidCloseAction': 'Close action must be tray or quit',
  'error.invalidDisabledPlugins': 'disabledPlugins must be an array of plugin id strings',
  'error.invalidLocale': 'Locale must be zh-CN, zh-TW, en, or fr',
  'error.invalidUpdateProxyMode': 'Update proxy mode must be system, manual, or direct',
  'error.invalidUpdateProxyUrl':
    'Proxy address must start with http://, https://, socks4://, or socks5://',
  'error.invalidAlwaysOnTop': 'The always-on-top value must be a boolean',
  'error.invalidHardwareAcceleration': 'The hardware acceleration value must be a boolean',
  'error.invalidUpdateAutoCheck': 'The auto update check value must be a boolean',
  'error.openLogsFailed': 'Failed to open the logs directory: {message}',
  'error.noCleanBuildRoot': 'No drive path without # characters was found for building',
  'error.buildExitCode': 'Build process exited with code {code}',
  'error.noArgsAllowed': '{channel} does not accept arguments',
  'error.untrustedRenderer': 'Rejected call from a non-app page',
  'error.invalidLoginItem': 'The launch-at-login value must be a boolean',
  'error.openUserDataFailed': 'Failed to open the user data directory: {message}',
  'error.invalidPluginIdList': 'Plugin ID list must be an array of non-empty strings',
  'error.invalidDataExportOptions': 'Invalid data export options: includeSecrets must be a boolean',
  'error.importPayloadNotObject': 'Import payload must be an object',
  'error.invalidBundlePath': 'Bundle path must be a non-empty string',
  'error.pluginMissingManifest': 'Plugin is missing manifest',
  'error.pluginIdInvalid':
    'Invalid plugin id (only lowercase letters, digits, and hyphens, starting with a letter or digit): {id}',
  'error.pluginIdDirMismatch': 'Plugin id does not match directory name: directory {dir}, manifest {id}',
  'error.pluginMissingName': 'Plugin {id} is missing manifest.name',
  'error.pluginInvalidIcon':
    'Plugin {id} has an invalid manifest.icon: must be a non-empty string or a valid icon object',
  'error.pluginInvalidKind': 'Plugin {id} manifest.kind must be tool or skin',
  'error.pluginInvalidEntry': 'Plugin {id} manifest.entry must include non-empty main and view strings',
  'error.pluginInvalidSettings':
    'Plugin {id} manifest.settings must include non-empty title and export',
  'error.pluginProtocolsNotArray': 'Plugin {id} manifest.protocols must be an array',
  'error.pluginProtocolSchemeMissing':
    'Every entry in plugin {id} manifest.protocols must have a non-empty scheme',
  'error.pluginMissingPermissions': 'Plugin {id} is missing manifest.permissions (must be an array)',
  'error.pluginUnknownPermission':
    'Plugin {id} manifest.permissions contains an unknown permission: {permission}',
  'error.pluginMissingProtocolPermission':
    'Plugin {id} declares manifest.protocols but manifest.permissions is missing protocol',
  'error.pluginInvalidHandshake': 'Plugin {id} handshake payload is invalid',
  'error.pluginInvalidHandlerNames': 'Plugin {id} returned invalid handlerNames',
  'error.pluginDuplicateHandlerNames': 'Plugin {id} returned duplicate handlerNames',
  'error.pluginInvalidProtocolSchemes': 'Plugin {id} returned invalid protocolSchemes',
  'error.pluginUndeclaredProtocol':
    'Protocol handler {scheme} of plugin {id} is not declared in manifest.protocols',
  'error.pluginInvalidLifecycleHooks': 'Plugin {id} returned invalid lifecycleHooks',
  'error.pluginMissingExportHandler': 'Export handler {handler} declared by plugin {id} does not exist',
  'error.pluginMissingImportHandler': 'Import handler {handler} declared by plugin {id} does not exist',
  'error.pluginPermissionUndefined':
    'Plugin {id} has no manifest.permissions; call to {capability} denied',
  'error.pluginPermissionDenied':
    'Plugin {id} does not declare permission {permission}; call to {capability} denied',
  'error.invalidStorageKey': 'Invalid plugin storage key: {key}',
  'error.pluginUnknownCapability': 'Plugin {id} called an unknown capability: {capability}',
  'error.pluginDuplicateId': 'Duplicate plugin id: {id}',
  'error.invalidPluginId': 'Invalid plugin ID',
  'error.invalidMethodName': 'Invalid method name',
  'error.pluginNotLoaded': 'Plugin not loaded: {id}',
  'error.pluginMethodNotFound': 'Plugin {id} has no method {method}',
  'error.pluginNotFound': 'Plugin not found: {id}',
  'error.builtinPluginNotUninstallable': 'Built-in plugins cannot be uninstalled: {id}',
  'error.invalidPluginEnabled': 'Enabled state must be a boolean',
  'error.pluginIdListNotArray': 'Plugin ID list must be an array of strings',
  'error.pluginIdEmpty': 'Plugin ID must be a non-empty string',
  'error.readBundleFailed': 'Failed to read data bundle: {reason}',
  'error.bundleInvalidJson': 'Data bundle is not valid JSON: {reason}',
  'error.bundleNotObject': 'Data bundle content must be an object',
  'error.bundleInvalidApp': 'Invalid bundle identifier: app field is not fiffel',
  'error.bundleInvalidKind': 'Invalid bundle type: kind field is not fiffel-data',
  'error.bundleMissingVersion': 'Data bundle is missing a valid schema version',
  'error.bundleUnsupportedVersion':
    'Unsupported bundle version {version}; only version {supported} is supported',
  'error.bundleMissingPlugins': 'Data bundle is missing the plugin data list',
  'error.bundleEntryInvalid': 'Bundle plugin entry {index} is invalid',
  'error.bundleEntryMissingId': 'Bundle plugin entry {index} is missing pluginId',
  'error.exportPluginFailed': 'Failed to export plugin {name}: {reason}',
  'error.nothingToExport': 'There is no data to export',
  'error.writeBundleFailed': 'Failed to write data bundle: {reason}',
  'error.backupBeforeImportFailed': 'Backup before import failed: {reason}',
  'error.storeCorruptBackedUp':
    'Store {ns} is corrupted ({reason}); the original file was backed up to {backupPath}, and read/write has stopped to avoid overwriting data',
  'error.storeCorruptBackupFailed':
    'Store {ns} is corrupted ({reason}) and the backup failed; read/write has stopped to avoid overwriting data',
  'error.storeReadFailed':
    'Failed to read store {ns} ({code}); read/write has stopped to avoid overwriting data',
  'error.jsonParseFailed': 'JSON parse failed',
  'error.unknownCode': 'unknown error',
  'error.pluginStoreReadFailed':
    'Plugin {id} failed to read store {key} ({code}); read/write has stopped to avoid overwriting data',
  'error.pluginJsonParseFailed': 'Plugin {id} failed to parse JSON ({path}): {reason}',
  'error.formatError': 'Invalid format',
  'error.cannotRemoveDataRoot': 'Plugin {id} cannot delete its own data root directory',
  'error.cannotRenameDataRoot': 'Plugin {id} cannot rename its own data root directory',
  'error.pluginProcessAlreadyStarted': 'Plugin {id} process has already started',
  'error.pluginStartTimeout': 'Plugin {id} startup timed out ({timeout}ms)',
  'error.pluginProcessMessage': 'Plugin {id}: {reason}',
  'error.pluginProcessNotRunning': 'process is not running',
  'error.pluginProcessStopped': 'process has stopped',
  'error.pluginProcessExitCode': 'child process exited (exit code {code})',
  'error.invalidCapabilityArgs': 'Invalid capability call arguments',
  'error.pluginCallTimeout': 'Plugin {id} call timed out ({timeout}ms)',
  'error.secretsUnavailable':
    'System encryption is unavailable; saving the secret was refused. Do not store API keys in this environment.',
  'error.secretOtherPlugin':
    'Ciphertext belongs to another plugin; plugin {id} is not allowed to decrypt it',
  'error.secretDecryptFailed': 'Failed to decrypt the secret; the ciphertext was left unchanged',
  'error.protocolReadRequestFailed': 'Failed to read protocol request: {reason}',
  'error.protocolInvalidResponse': 'Invalid plugin protocol response: {reason}',
  'error.protocolRequestFailed': 'Plugin protocol request failed: {reason}'
}

const fr: Record<MessageKey, string> = {
  'tray.tooltip': '{app} · Clic gauche pour afficher, clic droit pour le menu',
  'tray.show': 'Afficher la fenêtre principale',
  'tray.restart': 'Redémarrer l’application',
  'tray.quit': 'Quitter {app}',
  'dialog.restartFailedTitle': 'Échec du redémarrage : la compilation a échoué',
  'dialog.allFiles': 'Tous les fichiers',
  'data.bundleFilterName': 'Paquet de données Fiffel',
  'data.reasonPluginNotLoaded': 'Plugin non chargé',
  'data.reasonNoExport': 'Le plugin ne déclare pas de prise en charge de l’export',
  'data.reasonNoExportData': 'Le gestionnaire d’export n’a renvoyé aucune donnée',
  'data.reasonNoImport': 'Le plugin ne déclare pas de prise en charge de l’import',
  'data.reasonNoPluginData': 'Le paquet ne contient aucune donnée pour ce plugin',
  'update.missingLatestYml':
    'La dernière version publiée ne contient pas le fichier de description des mises à jour (latest.yml) ; la mise à jour en ligne est temporairement indisponible. Veuillez réessayer après la publication d’une nouvelle version.',
  'update.unknownError': 'Une erreur inconnue s’est produite pendant la mise à jour',
  'update.unsupportedPlatform':
    'Les mises à jour automatiques ne sont pas encore prises en charge sur cette plateforme',
  'update.serviceUnavailable': 'Le service de mise à jour est indisponible',
  'update.proxyUrlEmpty': 'Le proxy manuel est sélectionné mais aucune adresse n’est renseignée',
  'fs.labelRelative': 'chemin relatif du plugin {id}',
  'fs.labelAbsolute': 'chemin absolu du plugin {id}',
  'fs.labelLegacy': 'chemin legacy du plugin {id}',
  'fs.mustBeString': '{label} doit être une chaîne de chemin relatif',
  'fs.mustBeRelative': '{label} doit être un chemin relatif : {path}',
  'fs.outsideAllowedDir': '{label} sort du répertoire autorisé : {path}',
  'fs.mustBeAbsolute': '{label} doit être un chemin absolu : {path}',
  'error.settingsUnreadable':
    'Le fichier des paramètres de l’application est illisible ou corrompu ({reason})',
  'error.settingsWriteStopped':
    'Le fichier des paramètres de l’application est illisible ou corrompu ; l’écriture est arrêtée pour éviter d’écraser les données',
  'error.settingsPatchNotObject': 'Les paramètres de mise à jour doivent être un objet',
  'error.invalidCloseAction': 'Le comportement de fermeture doit être tray ou quit',
  'error.invalidDisabledPlugins':
    'disabledPlugins doit être un tableau de chaînes d’identifiants de plugins',
  'error.invalidLocale': 'La langue de l’interface doit être zh-CN, zh-TW, en ou fr',
  'error.invalidUpdateProxyMode': 'Le mode de proxy doit être system, manual ou direct',
  'error.invalidUpdateProxyUrl':
    'L’adresse du proxy doit commencer par http://, https://, socks4:// ou socks5://',
  'error.invalidAlwaysOnTop': 'La valeur de maintien au premier plan doit être un booléen',
  'error.invalidHardwareAcceleration':
    'La valeur d’accélération matérielle doit être un booléen',
  'error.invalidUpdateAutoCheck':
    'La valeur de vérification automatique des mises à jour doit être un booléen',
  'error.openLogsFailed':
    'Échec de l’ouverture du répertoire des journaux : {message}',
  'error.noCleanBuildRoot':
    'Aucun chemin de lecteur sans caractères spéciaux n’a été trouvé pour la compilation',
  'error.buildExitCode': 'Le processus de compilation s’est terminé avec le code {code}',
  'error.noArgsAllowed': '{channel} n’accepte aucun argument',
  'error.untrustedRenderer': 'Appel refusé depuis une page qui n’est pas celle de l’application',
  'error.invalidLoginItem': 'La valeur de lancement au démarrage doit être un booléen',
  'error.openUserDataFailed':
    'Échec de l’ouverture du répertoire des données utilisateur : {message}',
  'error.invalidPluginIdList':
    'La liste d’identifiants de plugins doit être un tableau de chaînes non vides',
  'error.invalidDataExportOptions':
    'Options d’export des données invalides : includeSecrets doit être un booléen',
  'error.importPayloadNotObject': 'Les paramètres d’importation doivent être un objet',
  'error.invalidBundlePath': 'Le chemin du paquet doit être une chaîne non vide',
  'error.pluginMissingManifest': 'Le plugin n’a pas de manifest',
  'error.pluginIdInvalid':
    'Identifiant de plugin invalide (lettres minuscules, chiffres et traits d’union uniquement, commençant par une lettre ou un chiffre) : {id}',
  'error.pluginIdDirMismatch':
    'L’identifiant du plugin ne correspond pas au nom du dossier : dossier {dir}, manifest {id}',
  'error.pluginMissingName': 'Le plugin {id} n’a pas de manifest.name',
  'error.pluginInvalidIcon':
    'manifest.icon du plugin {id} est invalide : doit être une chaîne non vide ou un objet d’icône valide',
  'error.pluginInvalidKind': 'manifest.kind du plugin {id} doit être tool ou skin',
  'error.pluginInvalidEntry':
    'manifest.entry du plugin {id} doit contenir des chaînes main et view non vides',
  'error.pluginInvalidSettings':
    'manifest.settings du plugin {id} doit contenir title et export non vides',
  'error.pluginProtocolsNotArray': 'manifest.protocols du plugin {id} doit être un tableau',
  'error.pluginProtocolSchemeMissing':
    'Chaque entrée de manifest.protocols du plugin {id} doit avoir un scheme non vide',
  'error.pluginMissingPermissions':
    'Le plugin {id} n’a pas de manifest.permissions (doit être un tableau)',
  'error.pluginUnknownPermission':
    'manifest.permissions du plugin {id} contient une permission inconnue : {permission}',
  'error.pluginMissingProtocolPermission':
    'Le plugin {id} déclare manifest.protocols mais manifest.permissions ne contient pas protocol',
  'error.pluginInvalidHandshake': 'Les données de handshake du plugin {id} sont invalides',
  'error.pluginInvalidHandlerNames': 'Le plugin {id} a renvoyé des handlerNames invalides',
  'error.pluginDuplicateHandlerNames': 'Le plugin {id} a renvoyé des handlerNames en double',
  'error.pluginInvalidProtocolSchemes': 'Le plugin {id} a renvoyé des protocolSchemes invalides',
  'error.pluginUndeclaredProtocol':
    'Le gestionnaire de protocole {scheme} du plugin {id} n’est pas déclaré dans manifest.protocols',
  'error.pluginInvalidLifecycleHooks': 'Le plugin {id} a renvoyé des lifecycleHooks invalides',
  'error.pluginMissingExportHandler':
    'Le gestionnaire d’export {handler} déclaré par le plugin {id} n’existe pas',
  'error.pluginMissingImportHandler':
    'Le gestionnaire d’import {handler} déclaré par le plugin {id} n’existe pas',
  'error.pluginPermissionUndefined':
    'Le plugin {id} n’a pas de manifest.permissions ; appel à {capability} refusé',
  'error.pluginPermissionDenied':
    'Le plugin {id} ne déclare pas la permission {permission} ; appel à {capability} refusé',
  'error.invalidStorageKey': 'Clé de stockage de plugin invalide : {key}',
  'error.pluginUnknownCapability':
    'Le plugin {id} a appelé une capacité inconnue : {capability}',
  'error.pluginDuplicateId': 'Identifiant de plugin en double : {id}',
  'error.invalidPluginId': 'Identifiant de plugin invalide',
  'error.invalidMethodName': 'Nom de méthode invalide',
  'error.pluginNotLoaded': 'Plugin non chargé : {id}',
  'error.pluginMethodNotFound': 'Le plugin {id} n’a pas de méthode {method}',
  'error.pluginNotFound': 'Plugin introuvable : {id}',
  'error.builtinPluginNotUninstallable':
    'Les plugins intégrés ne peuvent pas être désinstallés : {id}',
  'error.invalidPluginEnabled': 'L’état d’activation doit être un booléen',
  'error.pluginIdListNotArray':
    'La liste d’identifiants de plugins doit être un tableau de chaînes',
  'error.pluginIdEmpty': 'L’identifiant de plugin doit être une chaîne non vide',
  'error.readBundleFailed': 'Échec de la lecture du paquet de données : {reason}',
  'error.bundleInvalidJson': 'Le paquet de données n’est pas un JSON valide : {reason}',
  'error.bundleNotObject': 'Le contenu du paquet de données doit être un objet',
  'error.bundleInvalidApp': 'Identifiant de paquet invalide : le champ app n’est pas fiffel',
  'error.bundleInvalidKind':
    'Type de paquet invalide : le champ kind n’est pas fiffel-data',
  'error.bundleMissingVersion': 'Le paquet de données n’a pas de numéro de version valide',
  'error.bundleUnsupportedVersion':
    'Version de paquet non prise en charge {version} ; seule la version {supported} est prise en charge',
  'error.bundleMissingPlugins':
    'Le paquet de données n’a pas de liste de données de plugins',
  'error.bundleEntryInvalid': 'L’entrée de plugin {index} du paquet est invalide',
  'error.bundleEntryMissingId': 'L’entrée de plugin {index} du paquet n’a pas de pluginId',
  'error.exportPluginFailed': 'Échec de l’export du plugin {name} : {reason}',
  'error.nothingToExport': 'Aucune donnée à exporter',
  'error.writeBundleFailed': 'Échec de l’écriture du paquet de données : {reason}',
  'error.backupBeforeImportFailed': 'Échec de la sauvegarde avant importation : {reason}',
  'error.storeCorruptBackedUp':
    'Le stockage {ns} est corrompu ({reason}) ; le fichier d’origine a été sauvegardé dans {backupPath} et les lectures/écritures sont arrêtées pour éviter d’écraser les données',
  'error.storeCorruptBackupFailed':
    'Le stockage {ns} est corrompu ({reason}) et la sauvegarde a échoué ; les lectures/écritures sont arrêtées pour éviter d’écraser les données',
  'error.storeReadFailed':
    'Échec de la lecture du stockage {ns} ({code}) ; les lectures/écritures sont arrêtées pour éviter d’écraser les données',
  'error.jsonParseFailed': 'Échec de l’analyse JSON',
  'error.unknownCode': 'erreur inconnue',
  'error.pluginStoreReadFailed':
    'Le plugin {id} n’a pas pu lire le stockage {key} ({code}) ; les lectures/écritures sont arrêtées pour éviter d’écraser les données',
  'error.pluginJsonParseFailed':
    'Le plugin {id} n’a pas pu analyser le JSON ({path}) : {reason}',
  'error.formatError': 'Format invalide',
  'error.cannotRemoveDataRoot':
    'Le plugin {id} n’est pas autorisé à supprimer son propre répertoire de données racine',
  'error.cannotRenameDataRoot':
    'Le plugin {id} n’est pas autorisé à renommer son propre répertoire de données racine',
  'error.pluginProcessAlreadyStarted': 'Le processus du plugin {id} a déjà démarré',
  'error.pluginStartTimeout': 'Le démarrage du plugin {id} a expiré ({timeout}ms)',
  'error.pluginProcessMessage': 'Plugin {id} : {reason}',
  'error.pluginProcessNotRunning': 'le processus n’est pas en cours d’exécution',
  'error.pluginProcessStopped': 'le processus est arrêté',
  'error.pluginProcessExitCode': 'le processus enfant s’est terminé (code de sortie {code})',
  'error.invalidCapabilityArgs': 'Paramètres d’appel de capacité invalides',
  'error.pluginCallTimeout': 'L’appel du plugin {id} a expiré ({timeout}ms)',
  'error.secretsUnavailable':
    'Le chiffrement système n’est pas disponible ; l’enregistrement de la clé a été refusé. N’entreposez pas de clé API dans cet environnement.',
  'error.secretOtherPlugin':
    'Le texte chiffré appartient à un autre plugin ; le plugin {id} n’est pas autorisé à le déchiffrer',
  'error.secretDecryptFailed':
    'Échec du déchiffrement de la clé ; le texte chiffré a été conservé tel quel',
  'error.protocolReadRequestFailed':
    'Échec de la lecture de la requête de protocole : {reason}',
  'error.protocolInvalidResponse': 'Réponse de protocole de plugin invalide : {reason}',
  'error.protocolRequestFailed': 'Échec de la requête de protocole du plugin : {reason}'
}

const dictionaries: Record<string, Record<MessageKey, string>> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  fr
}

/**
 * 当前语言由 app-settings 在加载与更新设置时写入。
 * 这里不能反向 import app-settings：store.ts 依赖本模块，app-settings 又依赖 store，
 * 双向引用会让打包后的主进程在初始化阶段访问未初始化的绑定。
 */
let currentLocale: Locale = 'zh-CN'

/** 同步当前语言；非法值回落简体中文 */
export function setLocale(locale: Locale): void {
  currentLocale = dictionaries[locale] ? locale : 'zh-CN'
}

/** 取当前语言的文案：缺键回落 zh-CN，再缺回落键名本身；{name} 占位按 params 替换 */
export function t(key: MessageKey, params?: MessageParams): string {
  const dictionary = dictionaries[currentLocale] ?? zhCN
  const template = dictionary[key] ?? zhCN[key] ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}
