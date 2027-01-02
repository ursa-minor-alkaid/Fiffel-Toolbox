/**
 * 电脑状态插件的主进程与渲染层共用类型。
 * 渲染层只能 `import type` 本文件，不得引入主进程实现。
 *
 * 口径约定：
 * - 所有 CPU 百分比为整机口径（0 到 100，已按逻辑核数归一化），与任务管理器「性能」页一致。
 * - 字节一律用 number（字节），速率用「字节每秒」。
 * - 应用聚合按进程名（去掉 .exe，大小写不敏感）合并同名进程。
 */

/** 静态硬件信息，启动后取一次，之后低频刷新 */
export interface SysStatic {
  cpu: {
    brand: string
    /** 逻辑核数 */
    cores: number
    physicalCores: number
    /** 基准频率，GHz */
    speedMax: number
    socket: string
  }
  mem: {
    total: number
    slots: SysMemSlot[]
  }
  gpu: SysStaticGpu[]
  disks: SysStaticDisk[]
  volumes: SysStaticVolume[]
  net: SysStaticNet[]
  hostname: string
  platform: string
  release: string
  /** 静态信息里读取失败的部件 */
  issues: SysIssues
}

export interface SysMemSlot {
  size: number
  type: string
  /** MHz */
  clockSpeed: number
  formFactor: string
}

export interface SysStaticGpu {
  name: string
  vendor: string
  vramTotal: number
  driver: string
}

export interface SysStaticDisk {
  device: string
  name: string
  type: string
  size: number
  interfaceType: string
}

export interface SysStaticVolume {
  fs: string
  type: string
  size: number
  used: number
  available: number
}

export interface SysStaticNet {
  iface: string
  ifaceName: string
  type: string
  ip4: string
  ip6: string
  /** 协商速率，Mbps */
  speed: number
  mac: string
}

/** 按应用名聚合后的一行占用 */
export interface SysApp {
  name: string
  pids: number
  /** 整机口径 CPU 占用，0 到 100 */
  cpu: number
  /** 常驻内存，字节 */
  mem: number
  /** 磁盘读速率，字节每秒 */
  readBps: number
  /** 磁盘写速率，字节每秒 */
  writeBps: number
  /** GPU 利用率，0 到 100 */
  gpuUtil: number
  /** GPU 显存占用，字节 */
  gpuMem: number
}

/** 某一类资源的占用排行：达到阈值的应用逐个列出，其余合并进 other */
export interface SysTop {
  /** 该资源的总量，用于计算占比：CPU 与 GPU 利用率为 100，内存与显存为总字节数，磁盘为当前总速率 */
  total: number
  items: SysApp[]
  /** 低于阈值的应用合并项；没有可合并项时为 null */
  other: SysApp | null
}

export interface SysDiskSample {
  /** 物理磁盘名，与静态信息里的 name 对应 */
  name: string
  /** 活动时间，0 到 100 */
  busy: number
  readBps: number
  writeBps: number
}

export interface SysNetSample {
  iface: string
  rxBps: number
  txBps: number
  rxTotal: number
  txTotal: number
}

export interface SysGpuSample {
  name: string
  /** 利用率，0 到 100 */
  util: number
  vramUsed: number
  vramTotal: number
  /** 摄氏度，取不到为 null */
  temp: number | null
}

/** 各部件当前的异常说明；键存在即表示该部件异常，值为给人看的原因，界面据此给卡片标红并显示原因 */
export interface SysIssues {
  cpu?: string
  mem?: string
  disks?: string
  net?: string
  gpu?: string
  wifi?: string
}

/** 快档采样：CPU、内存、磁盘、网络、显卡总量与应用排行 */
export interface SysFast {
  ts: number
  cpu: {
    load: number
    /** 每个逻辑核的占用，0 到 100 */
    cores: number[]
    /** 当前频率，GHz */
    speed: number
  }
  mem: {
    total: number
    used: number
    available: number
  }
  disks: SysDiskSample[]
  net: SysNetSample[]
  gpu: SysGpuSample[]
  top: {
    cpu: SysTop
    mem: SysTop
    disk: SysTop
  }
  counts: {
    processes: number
    threads: number
  }
  /** 开机时长，秒 */
  uptime: number
  /** 本档采集失败或部分失败的部件 */
  issues: SysIssues
}

export interface SysWifi {
  iface: string
  ssid: string
  bssid: string
  /** 无线电类型，如 802.11ax */
  radio: string
  channel: number
  /** 信号质量，0 到 100 */
  signal: number
  /** 接收速率，Mbps */
  rxRate: number
  /** 传输速率，Mbps */
  txRate: number
}

/** 慢档采样：内存细项、显卡应用排行、句柄数、Wi-Fi 连接信息 */
export interface SysSlow {
  ts: number
  mem: {
    committed: number
    commitLimit: number
    cached: number
    pagedPool: number
    nonPagedPool: number
    /** 为硬件保留的内存，字节 */
    hardwareReserved: number
  }
  top: {
    gpu: SysTop
  }
  handles: number
  wifi: SysWifi | null
  /** 本档采集失败或部分失败的部件（mem / wifi / gpu） */
  issues: SysIssues
}
