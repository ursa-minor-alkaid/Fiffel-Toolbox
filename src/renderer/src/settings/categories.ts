/** 设置页分类：顺序即左侧导航顺序 */
export type SectionId = 'appearance' | 'general' | 'plugins' | 'data' | 'about'

export interface SettingsSection {
  id: SectionId
  label: string
  description: string
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: 'appearance',
    label: '外观',
    description: '切换界面皮肤，调整紧凑程度、动效与侧边栏启动状态'
  },
  {
    id: 'general',
    label: '常规',
    description: '设置开机自启、关闭窗口行为与重启应用'
  },
  {
    id: 'plugins',
    label: '插件',
    description: '管理工具插件与皮肤插件，调整启用状态、重载与插件设置'
  },
  {
    id: 'data',
    label: '数据',
    description: '查看数据目录与存储占用，导入导出插件数据'
  },
  {
    id: 'about',
    label: '关于',
    description: '查看应用版本、运行环境与许可证'
  }
]

export const DEFAULT_SECTION: SectionId = 'appearance'
