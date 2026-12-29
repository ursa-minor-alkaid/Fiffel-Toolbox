/** 设置页分类：顺序即左侧导航顺序 */
export type SectionId = 'appearance' | 'general' | 'tools' | 'plugins' | 'data' | 'about'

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
    id: 'tools',
    label: '工具管理',
    description: '控制侧边栏中工具的显示与排列顺序'
  },
  {
    id: 'plugins',
    label: '插件',
    description: '管理已安装的插件，调整插件启用状态与插件设置'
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
