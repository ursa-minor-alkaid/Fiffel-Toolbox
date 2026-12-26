/** 设置页通用控件：开关与分段选择器 */

export interface SwitchProps {
  checked: boolean
  onChange(checked: boolean): void
  /** 无可见标签时的无障碍名称 */
  label: string
  disabled?: boolean
}

/** 受控开关：原生 checkbox 负责键盘与语义，视觉由 track / thumb 绘制 */
export function Switch({ checked, onChange, label, disabled = false }: SwitchProps): JSX.Element {
  return (
    <label className={`switch${disabled ? ' is-disabled' : ''}`}>
      <input
        type="checkbox"
        className="switch-input"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </label>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
}

export interface SegmentedProps<T extends string> {
  value: T
  options: SegmentedOption<T>[]
  onChange(value: T): void
  ariaLabel: string
  disabled?: boolean
}

/** 分段选择器：每个按钮用 aria-pressed 表达选中态 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false
}: SegmentedProps<T>): JSX.Element {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            className={`segmented-item${active ? ' active' : ''}`}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/** 统一把主进程抛来的未知错误转成展示文本 */
export function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
