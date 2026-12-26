/** 设置页分类：顺序即左侧导航顺序 */
export type SectionId = 'appearance' | 'general' | 'tools' | 'about'

export interface SettingsSection {
  id: SectionId
  label: string
  description: string
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: 'appearance',
    label: '外观',
    description: '切换界面皮肤，调整动效与侧边栏启动状态'
  },
  {
    id: 'general',
    label: '常规',
    description: '设置开机自启、关闭窗口行为与重启应用'
  },
  {
    id: 'tools',
    label: '工具管理',
    description: '控制侧边栏中工具的显示与排列顺序'
  },
  {
    id: 'about',
    label: '数据与关于',
    description: '查看应用版本、运行环境与本地存储占用'
  }
]

export const DEFAULT_SECTION: SectionId = 'appearance'
