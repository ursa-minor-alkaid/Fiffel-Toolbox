import { useState } from 'react'
import { Check } from 'lucide-react'
import {
  readDensity,
  readReduceMotion,
  readSidebarLaunch,
  setDensity,
  setReduceMotion,
  writeSidebarLaunch,
  type Density,
  type SidebarLaunch
} from '../../prefs'
import type { Skin, SkinId } from '../../skins'
import { Segmented, Switch, type SegmentedOption } from '../controls'

export interface AppearanceSectionProps {
  skin: SkinId
  skins: Skin[]
  onSkinChange(skin: SkinId): void
}

const SIDEBAR_LAUNCH_OPTIONS: SegmentedOption<SidebarLaunch>[] = [
  { value: 'remember', label: '记住上次' },
  { value: 'expanded', label: '总是展开' },
  { value: 'collapsed', label: '总是收起' }
]

const DENSITY_OPTIONS: SegmentedOption<Density>[] = [
  { value: 'compact', label: '紧凑' },
  { value: 'normal', label: '普通' },
  { value: 'loose', label: '宽松' }
]

/** 根据缩略图底色亮度选线条墨色，保证每种皮肤下都可见 */
function lineInk(background: string): string {
  const raw = background.replace('#', '')
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw
  const value = Number.parseInt(full.slice(0, 6), 16)
  if (!Number.isFinite(value)) return 'rgba(255, 255, 255, 0.18)'
  const r = (value >> 16) & 0xff
  const g = (value >> 8) & 0xff
  const b = value & 0xff
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55
    ? 'rgba(0, 0, 0, 0.16)'
    : 'rgba(255, 255, 255, 0.18)'
}

export default function Appearance({
  skin,
  skins,
  onSkinChange
}: AppearanceSectionProps): JSX.Element {
  const [reduceMotion, setReduceMotionState] = useState<boolean>(readReduceMotion)
  const [sidebarLaunch, setSidebarLaunchState] = useState<SidebarLaunch>(readSidebarLaunch)
  const [density, setDensityState] = useState<Density>(readDensity)

  const changeReduceMotion = (enabled: boolean): void => {
    setReduceMotion(enabled)
    setReduceMotionState(enabled)
  }

  const changeSidebarLaunch = (value: SidebarLaunch): void => {
    writeSidebarLaunch(value)
    setSidebarLaunchState(value)
  }

  const changeDensity = (value: Density): void => {
    setDensity(value)
    setDensityState(value)
  }

  return (
    <>
      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">皮肤</span>
            <span className="set-row-desc">切换界面外观，立即生效</span>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <div className="skin-grid" role="group" aria-label="皮肤选择">
            {skins.map((item) => {
              const active = item.id === skin
              const line = lineInk(item.swatch[0])
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`skin-card${active ? ' active' : ''}`}
                  aria-pressed={active}
                  title={item.hint}
                  onClick={() => onSkinChange(item.id)}
                >
                  <span
                    className="skin-card-thumb"
                    aria-hidden="true"
                    style={{ backgroundColor: item.swatch[0] }}
                  >
                    <span
                      className="skin-card-bar"
                      style={{ backgroundColor: item.swatch[1] }}
                    />
                    <span
                      className="skin-card-side"
                      style={{ backgroundColor: item.swatch[1] }}
                    />
                    <span
                      className="skin-card-dot"
                      style={{ backgroundColor: item.swatch[2] }}
                    />
                    <span className="skin-card-line" style={{ backgroundColor: line }} />
                    <span className="skin-card-line" style={{ backgroundColor: line }} />
                    <span className="skin-card-line" style={{ backgroundColor: line }} />
                  </span>
                  <span className="skin-card-label">
                    <span
                      className="skin-card-swatch"
                      aria-hidden="true"
                      style={{
                        backgroundColor: item.swatch[0],
                        borderColor: item.swatch[1],
                        boxShadow: `inset 0 0 0 2px ${item.swatch[2]}`
                      }}
                    />
                    <span className="skin-card-name">{item.name}</span>
                    <span className="skin-card-hint">{item.hint}</span>
                    {active && (
                      <span className="skin-card-check" aria-hidden="true">
                        <Check size={14} strokeWidth={1.75} />
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">减少动效</span>
            <span className="set-row-desc">关闭条目滑动、字符动效与界面过渡</span>
          </span>
          <span className="set-row-control">
            <Switch
              checked={reduceMotion}
              onChange={changeReduceMotion}
              label="减少动效"
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">侧边栏</span>
            <span className="set-row-desc">启动时侧边栏的初始状态，默认记住上次</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={sidebarLaunch}
              options={SIDEBAR_LAUNCH_OPTIONS}
              onChange={changeSidebarLaunch}
              ariaLabel="侧边栏启动状态"
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">紧凑程度</span>
            <span className="set-row-desc">调整设置页行间距与侧边栏插件按钮间距，默认普通</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={density}
              options={DENSITY_OPTIONS}
              onChange={changeDensity}
              ariaLabel="紧凑程度"
            />
          </span>
        </div>
      </div>
    </>
  )
}
