/**
 * 主题变量与框架共享类的契约。
 * 插件 CSS 只能引用 THEME_VARS 中的变量与 SHARED_CLASSES 中的类名，
 * 不得写死颜色，也不得依赖皮肤私有变量。
 * 皮肤必须定义 THEME_VARS 与 SKIN_REQUIRED_VARS 中的全部变量，且必须位于皮肤根块
 * [data-skin='<id>'] 或 html[data-skin='<id>'] 内（scripts/check-plugins.mjs 规则 12 与
 * scripts/build-plugins.mjs 的皮肤校验会检查）。
 * SKIN_REQUIRED_VARS 是皮肤必填的框架扩展变量清单，取值说明仅描述用途，由皮肤自行决定具体值。
 * 各导出清单由 scripts/theme-contract.mjs 解析：每份清单都必须是独立的对象或数组字面量导出，
 * 结尾写 `} as const` 或 `] as const`，块内不得引用其他常量；注释中也不要出现与导出声明相同的文本。
 * 修改本文件的导出清单时，须同步确认 scripts/theme-contract.mjs 仍能从本文件解析全部清单。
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

/** 皮肤必填的框架扩展变量：键为变量名，值为语义说明；皮肤必须在自身根块内定义全部条目 */
export const SKIN_REQUIRED_VARS = {
  '--active-bg': '导航与列表激活项渐变底色',
  '--ambient': '应用外壳的环境氛围背景层',
  '--brand-glitch': '品牌字标故障叠层的 display 开关',
  '--btn-bevel': '按钮斜面包边阴影（亮边与暗边）',
  '--btn-edge': '普通按钮外描边色',
  '--btn-face': '普通按钮表面渐变底色',
  '--btn-ink': '普通按钮文字色',
  '--btn-shadow': '普通按钮默认阴影（斜面与投影）',
  '--caret-block': '终端式块状光标的 display 开关',
  '--corner-mark': '面板角标的 display 开关',
  '--editor-shadow': '编辑区内阴影与描边',
  '--field-bg-2': '次级输入框与凹槽底色',
  '--focus-outline': '键盘焦点轮廓样式',
  '--focus-ring': '输入焦点外圈光环颜色',
  '--font-smoothing': '字体平滑方式（-webkit-font-smoothing）',
  '--font-ui': '界面正文字体族',
  '--glow-green': '绿色状态光晕阴影',
  '--heading-size': '页面主标题字号',
  '--heading-tracking': '页面主标题字距',
  '--heading-weight': '页面主标题字重',
  '--inset': '凹陷区与编辑器的深色凹槽底色',
  '--inset-ring': '凹陷区内圈描边色',
  '--label-tracking': '标签与说明文字字距',
  '--list-active-bar': '列表激活项左侧指示条阴影',
  '--list-dot': '列表项前置圆点的 display 开关',
  '--logo-shadow': '字标立体投影颜色',
  '--logo-size': '品牌字标字号',
  '--logo-text-shadow': '品牌字标多层文字阴影',
  '--logo-tracking': '品牌字标字距',
  '--nav-accent': '导航与列表强调线条颜色',
  '--nav-active-bar': '导航激活项指示条阴影',
  '--nav-drag-bg': '导航项拖拽中的底色',
  '--nav-hover-bg': '导航项悬停底色',
  '--nav-hover-border': '导航项悬停描边色',
  '--nav-radius': '导航项圆角',
  '--overlay': '页面叠加的扫描线与暗角遮罩层',
  '--plate-rule-bg': '面板顶部分段彩条背景',
  '--plate-rule-height': '面板顶部分段彩条高度',
  '--preview-surface': '预览面板底色',
  '--primary-edge': '主操作按钮外描边色',
  '--primary-face': '主操作按钮表面渐变底色',
  '--primary-ink': '主操作按钮文字色',
  '--row-alt': '斑马纹与隔行列表底色',
  '--rule-bg': '分隔线背景',
  '--rule-height': '分隔线高度',
  '--scrim': '弹窗与浮层遮罩底色',
  '--scroll-border': '滚动条轨道边线色',
  '--scroll-radius': '滚动条滑块圆角',
  '--scroll-size': '滚动条宽度与高度',
  '--scroll-thumb': '滚动条滑块底色',
  '--scroll-thumb-border': '滚动条滑块描边色',
  '--scroll-thumb-hover': '滚动条滑块悬停底色',
  '--scroll-thumb-hover-border': '滚动条滑块悬停描边色',
  '--scroll-track': '滚动条轨道底色',
  '--selection-ink': '文字选中时的文字色',
  '--shadow': '通用大投影阴影',
  '--shadow-sm': '通用小投影阴影',
  '--sidebar-bg': '侧栏背景',
  '--sidebar-border': '侧栏右边线颜色',
  '--sidebar-shadow': '侧栏外阴影',
  '--signal-strip': '信号条三色渐变背景',
  '--skeleton-stripe': '骨架屏斜纹背景',
  '--step-1': '单步阶跃缓动函数',
  '--switch-radius': '开关与切换控件圆角',
  '--text-render': '文字渲染策略（text-rendering）',
  '--th-tracking': '表头文字字距',
  '--th-transform': '表头文字大小写转换',
  '--tile-radius': '导航磁贴与卡片的圆角',
  '--title-text-shadow': '标题文字多层文字阴影',
  '--titlebar-bg': '自绘标题栏底色',
  '--titlebar-border': '自绘标题栏底边线颜色',
  '--titlebar-close-bg': '标题栏关闭按钮悬停底色',
  '--titlebar-close-ink': '标题栏关闭按钮悬停图标色',
  '--titlebar-glyph-radius': '标题栏窗口图标圆角',
  '--titlebar-glyph-weight': '标题栏窗口图标线宽',
  '--titlebar-h': '自绘标题栏高度',
  '--titlebar-hover': '标题栏按钮悬停底色',
  '--titlebar-ink': '标题栏文字与图标颜色',
  '--ui-leading': '界面正文行高',
  '--ui-size': '界面正文字号',
  '--violet': '辅助紫色，用于渐变与装饰'
} as const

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
