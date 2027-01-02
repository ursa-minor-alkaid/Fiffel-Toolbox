import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { LOCALES, type CloseAction, type Locale } from '../../../../shared/types'
import { LOCALE_LABELS, useI18n } from '../../i18n'
import { Switch, Segmented, formatError, type SegmentedOption } from '../controls'
import { RestartConfirmDialog } from '../restart'

export default function General(): JSX.Element {
  const { t, locale, setLocale } = useI18n()
  const [loginItem, setLoginItem] = useState(false)
  const [loginReady, setLoginReady] = useState(false)
  const [loginPending, setLoginPending] = useState(false)
  const [loginError, setLoginError] = useState('')

  const [closeAction, setCloseAction] = useState<CloseAction>('tray')
  const [closeReady, setCloseReady] = useState(false)
  const [closePending, setClosePending] = useState(false)
  const [closeError, setCloseError] = useState('')

  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  const [alwaysReady, setAlwaysReady] = useState(false)
  const [alwaysPending, setAlwaysPending] = useState(false)
  const [alwaysError, setAlwaysError] = useState('')

  const [localeReady, setLocaleReady] = useState(false)
  const [localePending, setLocalePending] = useState(false)
  const [localeError, setLocaleError] = useState('')

  const [confirmOpen, setConfirmOpen] = useState(false)

  const closeActionOptions: SegmentedOption<CloseAction>[] = [
    { value: 'tray', label: t('settings.general.closeAction.tray') },
    { value: 'quit', label: t('settings.general.closeAction.quit') }
  ]

  // 读取系统真实的自启状态，失败时显示错误并保持禁用
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getLoginItem()
      .then((state) => {
        if (!alive) return
        setLoginItem(state.openAtLogin)
        setLoginReady(true)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setLoginError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 关闭行为存在主进程，读取失败时整行禁用并提示
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        setCloseAction(settings.closeAction)
        setCloseReady(true)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setCloseError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 始终置顶存在主进程，读取失败时整行禁用并提示
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        setAlwaysOnTop(settings.alwaysOnTop)
        setAlwaysReady(true)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setAlwaysError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 语言同样以主进程设置为准，读取失败时禁用语言行并提示
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        setLocale(settings.locale)
        setLocaleReady(true)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setLocaleError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [setLocale])

  // 不乐观更新：以主进程返回值回填开关状态
  const changeLoginItem = (next: boolean): void => {
    if (!loginReady || loginPending) return
    setLoginPending(true)
    setLoginError('')
    void window.fiffel
      .setLoginItem(next)
      .then((state) => {
        setLoginItem(state.openAtLogin)
      })
      .catch((error: unknown) => {
        setLoginError(formatError(error))
      })
      .finally(() => {
        setLoginPending(false)
      })
  }

  // 以 updateAppSettings 的返回值回填分段选择
  const changeCloseAction = (next: CloseAction): void => {
    if (!closeReady || closePending) return
    setClosePending(true)
    setCloseError('')
    void window.fiffel
      .updateAppSettings({ closeAction: next })
      .then((settings) => {
        setCloseAction(settings.closeAction)
      })
      .catch((error: unknown) => {
        setCloseError(formatError(error))
      })
      .finally(() => {
        setClosePending(false)
      })
  }

  // 以 updateAppSettings 的返回值回填始终置顶开关
  const changeAlwaysOnTop = (next: boolean): void => {
    if (!alwaysReady || alwaysPending) return
    setAlwaysPending(true)
    setAlwaysError('')
    void window.fiffel
      .updateAppSettings({ alwaysOnTop: next })
      .then((settings) => {
        setAlwaysOnTop(settings.alwaysOnTop)
      })
      .catch((error: unknown) => {
        setAlwaysError(formatError(error))
      })
      .finally(() => {
        setAlwaysPending(false)
      })
  }

  // 语言切换以主进程返回值为准，回填后由 App 即时应用并同步 html lang
  const changeLocale = (next: Locale): void => {
    if (!localeReady || localePending) return
    setLocalePending(true)
    setLocaleError('')
    void window.fiffel
      .updateAppSettings({ locale: next })
      .then((settings) => {
        setLocale(settings.locale)
      })
      .catch((error: unknown) => {
        setLocaleError(formatError(error))
      })
      .finally(() => {
        setLocalePending(false)
      })
  }

  return (
    <>
      {loginError && (
        <div className="banner" role="alert">
          {t('settings.general.banner.loginItem', { error: loginError })}
        </div>
      )}
      {closeError && (
        <div className="banner" role="alert">
          {t('settings.general.banner.closeAction', { error: closeError })}
        </div>
      )}
      {alwaysError && (
        <div className="banner" role="alert">
          {t('settings.general.banner.alwaysOnTop', { error: alwaysError })}
        </div>
      )}
      {localeError && (
        <div className="banner" role="alert">
          {t('settings.general.banner.locale', { error: localeError })}
        </div>
      )}

      <div className="set-group">
        <div className="set-row" data-setting="general-login-item">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.general.loginItem.title')}</span>
            <span className="set-row-desc">{t('settings.general.loginItem.desc')}</span>
          </span>
          <span className="set-row-control">
            <Switch
              checked={loginItem}
              disabled={!loginReady || loginPending}
              onChange={changeLoginItem}
              label={t('settings.general.loginItem.title')}
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row" data-setting="general-close-action">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.general.closeAction.title')}</span>
            <span className="set-row-desc">{t('settings.general.closeAction.desc')}</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={closeAction}
              options={closeActionOptions}
              onChange={changeCloseAction}
              ariaLabel={t('settings.general.closeAction.title')}
              disabled={!closeReady || closePending}
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row" data-setting="general-always-on-top">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.general.alwaysOnTop.title')}</span>
            <span className="set-row-desc">{t('settings.general.alwaysOnTop.desc')}</span>
          </span>
          <span className="set-row-control">
            <Switch
              checked={alwaysOnTop}
              disabled={!alwaysReady || alwaysPending}
              onChange={changeAlwaysOnTop}
              label={t('settings.general.alwaysOnTop.title')}
            />
          </span>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row" data-setting="general-language">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.general.language.title')}</span>
            <span className="set-row-desc">{t('settings.general.language.desc')}</span>
          </span>
          <span className="set-row-control">
            <span className="set-select-wrap">
              <select
                className="set-select"
                value={locale}
                aria-label={t('settings.general.language.title')}
                disabled={!localeReady || localePending}
                onChange={(event) => changeLocale(event.target.value as Locale)}
              >
                {LOCALES.map((value) => (
                  <option key={value} value={value}>
                    {LOCALE_LABELS[value]}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="set-select-arrow"
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </span>
          </span>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row" data-setting="general-restart">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.general.restart.title')}</span>
            <span className="set-row-desc">{t('settings.general.restart.desc')}</span>
          </span>
          <span className="set-row-control">
            <button type="button" className="ghost" onClick={() => setConfirmOpen(true)}>
              {t('settings.general.restart.button')}
            </button>
          </span>
        </div>
      </div>

      <RestartConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} />
    </>
  )
}
