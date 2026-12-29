/**
 * 主题变量与框架共享类的契约。
 * 插件 CSS 只能引用 THEME_VARS 中的变量与 SHARED_CLASSES 中的类名，
 * 不得写死颜色，也不得依赖皮肤私有变量。
 * 皮肤必须定义 THEME_VARS 中的全部变量（scripts/check-plugins.mjs 规则 12 会检查）。
 * 修改本文件的导出清单时，须同步确认 scripts/check-plugins.mjs 仍能从本文件解析变量名。
 */

/** 插件可用的框架 CSS 变量：键为变量名，值为语义说明 */
export const THEME_VARS = {
  // 调色板
  '--void': '最深背景色，页面与凹槽底色',
  '--panel': '一级面板底色',
  '--panel-2': '二级面板与层叠面底色',
  '--panel-3': '三级面板与高亮面底色',
  '--cyan': '主强调青色，用于高亮、链接与描边',
  '--cyan-dim': '暗青，用于次级描边与弱化文字',
  '--cyan-deep': '深青，用于分隔线、凹槽与背景条纹',
  '--pink': '主强调粉色',
  '--pink-hot': '亮粉，用于悬停与激活文字强调',
  '--pink-deep': '深粉，用于激活条、标签描边与凹陷强调',
  '--cream': '主文字色',
  '--muted': '次级与弱化文字色',
  '--red': '危险与错误提示色',
  '--green': '成功与正常状态色',
  '--amber': '警告与次级强调琥珀色',
  '--screen': '凹陷区与日志面底色',
  '--pink-glow-soft': '粉色柔光颜色',
  '--green-glow-text': '绿色发光文字阴影',

  // 面层
  '--hairline': '发丝分隔线与细边框颜色',
  '--tag-bg': '标签与计数徽标底色',
  '--tag-border': '标签描边颜色',
  '--frame-bg': '内嵌页面与预览框底色',
  '--frame-border': '内嵌页面与预览框边框色',
  '--warn-bg': '警告提示底色',
  '--warn-border': '警告提示描边色',
  '--warn-ink': '警告提示文字色',
  '--info-bg': '信息提示底色',
  '--info-border': '信息提示描边色',
  '--info-ink': '信息提示文字色',
  '--field-bg': '表单输入框底色',
  '--placeholder': '输入框占位文字色',
  '--head-bg': '标题栏与吸顶表头的渐变底色',
  '--row-hover': '列表行悬停底色',
  '--nav-active-bg': '导航与列表激活项底色',

  // 结构与手法
  '--bd': '基础边框宽度',
  '--radius': '基础圆角',
  '--radius-lg': '大圆角，用于面板与弹窗',
  '--motion': '基础过渡时长与缓动',
  '--motion-slow': '慢速过渡时长与缓动',
  '--motion-plain': '通用线性过渡时长',
  '--sidebar-motion': '侧栏收起、页首折叠与抽屉过渡时长',
  '--panel-shadow': '面板外阴影与内描边',
  '--pane-accent-shadow': '面板左侧强调竖条内阴影',
  '--overlay-shadow': '浮层阴影，用于弹窗与菜单',
  '--glow-pink': '粉色发光阴影',
  '--dot-radius': '装饰圆点圆角',
  '--btn-light': '按钮斜面亮边色',
  '--btn-dark': '按钮斜面暗边色',
  '--btn-hover-shadow': '按钮悬停阴影',
  '--btn-hover-lift': '按钮悬停位移',
  '--btn-hover-filter': '按钮悬停滤镜',
  '--btn-press-lift': '按钮按下位移',
  '--btn-press-shadow': '按钮按下阴影',

  // 排版
  '--font-heading': '标题字体族'
} as const

export type ThemeVar = keyof typeof THEME_VARS

/**
 * 皮肤语义槽位：皮肤按需定义（可只定义一部分），插件 CSS 用 var(--skin-*, 回退值) 消费。
 * 回退值应为无皮肤微调时的默认外观；槽位未定义时由回退值决定。
 */
export const SKIN_SLOTS = {
  '--skin-glass-bg': '玻璃/浮层底色',
  '--skin-glass-blur': '毛玻璃 backdrop-filter 值',
  '--skin-sheet-bg': '侧栏浮层底色',
  '--skin-sheet-opacity': '侧栏浮层不透明度',
  '--skin-ghost-solid': '拖拽幽灵与拖动中卡片的实色底',
  '--skin-ink-border': '细线/暖墨边框色',
  '--skin-flat-radius': '压平圆角',
  '--skin-pill-bg': '计数药丸底色',
  '--skin-pill-ink': '计数药丸文字色',
  '--skin-count-ink': '计数/统计文字色',
  '--skin-count-glow': '计数文字 text-shadow',
  '--skin-count-spacing': '计数文字字距',
  '--skin-count-transform': '计数文字 text-transform',
  '--skin-count-weight': '计数文字字重',
  '--skin-chip-font': 'chip / 分段按钮字体',
  '--skin-body-font': '正文与编辑区字体',
  '--skin-body-line-height': '正文行高',
  '--skin-body-spacing': '正文字距',
  '--skin-caret': '输入光标色',
  '--skin-input-border-width': '输入框四周边框宽度（边框微调槽位）',
  '--skin-input-border-ink': '输入框四周边框色，取该皮肤 input 的通用边框色，供插件输入框继承',
  '--skin-input-border-bottom-ink': '输入框底边边框色，仅底边需要单独微调时定义',
  '--skin-input-shadow': '输入框阴影',
  '--skin-panel-shadow': '浮层阴影',
  '--skin-panel-border-ink': '浮层边框色',
  '--skin-outline-ink': '选中轮廓色',
  '--skin-undo-bg': '撤销按钮底色',
  '--skin-row-ink': '数据行文字色',
  '--skin-log-ink': '日志行文字色',
  '--skin-label-font': '标签字体',
  '--skin-chip-shadow': 'chip / 拖放区阴影（none 表示去阴影）',
  '--skin-chip-border-ink': 'chip 边框色',
  '--skin-trigger-border-ink': '触发器边框色',
  '--skin-pane-bg': '主面板与预览面板底色',
  '--skin-pane-blur': '主面板毛玻璃 backdrop-filter',
  '--skin-pane-border': '主面板与侧栏浮层边框色',
  '--skin-log-bg': '日志与数据面板底色',
  '--skin-ghost-border': '拖拽幽灵边框色',
  '--skin-rule-style': '分隔线与虚线轮廓线型',
  '--skin-log-size': '日志与数据行字号',
  '--skin-caption-size': '小号说明与标签字号',
  '--skin-label-spacing': '标签与小字字距',
  '--skin-label-transform': '标签文字大小写转换',
  '--skin-label-ink': '标签文字色',
  '--skin-mono-size': '等宽路径文字字号',
  '--skin-control-size': '控件按钮字号',
  '--skin-pill-padding': '计数药丸内边距',
  '--skin-pill-size': '计数药丸字号',
  '--skin-pill-border': '计数药丸描边色',
  '--skin-pill-radius': '计数药丸圆角',
  '--skin-pill-hover-ink': '计数药丸悬停文字色',
  '--skin-pill-hover-bg': '计数药丸悬停底色',
  '--skin-pill-hover-border': '计数药丸悬停描边色',
  '--skin-trigger-hover-bg': '触发器悬停底色',
  '--skin-trigger-hover-ink': '触发器悬停文字色',
  '--skin-trigger-hover-border': '触发器悬停描边色',
  '--skin-drop-ring': '拖放目标内圈高亮',
  '--skin-divider-ink': '分隔标签文字色',
  '--skin-option-active-bg': '选择项激活底色',
  '--skin-option-active-border': '选择项激活描边色'
} as const

export type SkinSlot = keyof typeof SKIN_SLOTS

/** 插件可复用的框架通用类名 */
export const SHARED_CLASSES = [
  // 排布
  'toolbar',
  'spacer',
  'banner',
  'info',
  'split',
  'panes',
  'content',
  'page',
  'row',
  'status',
  'form-grid',
  'field',
  'full',
  'input-actions',
  'model-grid',

  // 列表与面板
  'list-pane',
  'list-pane-head',
  'list-item',
  'list-item-title',
  'list-item-sub',
  'editor',
  'preview',
  'preview-head',
  'table-wrap',
  'skeleton',
  'empty',
  'empty-mark',

  // 浮层
  'modal-backdrop',
  'modal',
  'modal-title',
  'menu-backdrop',
  'context-menu',

  // 文字与标记
  'dim',
  'mono',
  'tag',
  'tag--muted',

  // 按钮
  'ghost',
  'primary',
  'small',

  // 状态
  'is-on',
  'is-sorting',
  'is-dragging'
] as const

export type SharedClass = (typeof SHARED_CLASSES)[number]
