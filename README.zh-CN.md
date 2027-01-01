# ha-swipe-kiosk

[English](README.md) | [日本語](README.ja.md) | 简体中文

让 Home Assistant 仪表盘在平板电脑上更好用的插件。

- **滑动**：左右滑动即可切换仪表盘的选项卡，画面会跟随手指移动。手机上也可以使用。
- **全屏**：隐藏侧边栏和顶栏，默认只在 Android 平板上生效。当前选项卡的名称显示在左上角，与徽章在同一行。

![普通显示和全屏显示](docs/overview.svg)

*左：普通显示。右：全屏显示，只保留选项卡名称，左右滑动即可切换选项卡。*

需要 Home Assistant 2026.1 或更高版本。

## 安装

### 从 Marketplace 安装（Home Assistant 2026.11 或更高版本）

[![在您的 Home Assistant 的 Marketplace 中打开](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=thundermiracle&repository=ha-swipe-kiosk&category=plugin)

1. 点击上面的按钮。也可以打开 **设置** > **Marketplace**，点击右上角的 **从链接添加**，输入 `https://github.com/thundermiracle/ha-swipe-kiosk`。
   第一次添加时，Home Assistant 会要求连接 GitHub。
2. 打开 **Swipe Kiosk** 并安装，然后重新加载浏览器页面。文件和仪表盘资源会自动设置好。
3. [在仪表盘中启用](#在仪表盘中启用)。

如果使用 Home Assistant 2026.10 或更早版本，请把第 1 步换成：在 HACS 中点击 ⋮ > **Custom repositories**，以 **Dashboard** 类型添加本仓库。

### 手动安装

1. 从[最新的 Release](https://github.com/thundermiracle/ha-swipe-kiosk/releases/latest) 下载 `swipe-kiosk.js`，放到 Home Assistant 的 `/config/www/swipe-kiosk/` 中。
   如果 `www` 文件夹是刚刚新建的，请重启一次 Home Assistant。
2. 打开 **设置** > **仪表盘**，点击右上角的 ⋮ > **资源** > **添加资源**，类型选择 **JavaScript 模块**，并填写以下 URL：

   ```
   /local/swipe-kiosk/swipe-kiosk.js?v=1
   ```
3. [在仪表盘中启用](#在仪表盘中启用)。

以后要改用 Marketplace 时，请先删除手动添加的资源。

## 在仪表盘中启用

1. 打开要使用的仪表盘，点击铅笔图标进入编辑，再点击 ⋮ > **原始配置编辑器**，在最上面添加一行并保存。

   ```yaml
   swipe_kiosk: true
   ```
2. 在平板或手机上重新打开 Home Assistant。

## 全屏时的用法

点击左上角的选项卡名称，会打开选项卡列表。

- 点击列表中的选项卡，即可切换过去。
- 点击 **显示侧边栏和顶栏**，会恢复普通显示，以便编辑和设置。点击右下角的 **返回全屏**，或者重新打开 Home Assistant，即可回到全屏。

编辑时、在子视图中，以及在没有写 `swipe_kiosk` 的仪表盘中，侧边栏和顶栏不会隐藏。

## 设置

省略的项目使用默认值。

```yaml
swipe_kiosk:
  swipe: true
  kiosk: android_tablet
```

| 选项 | 值 | 作用 |
|---|---|---|
| `swipe` | `true`（默认）/ `false` | 滑动切换选项卡 |
| `kiosk` | `android_tablet`（默认） | 只在 Android 平板上全屏 |
| | `tablet` | 在 Android 平板和 iPad 上全屏 |
| | `all` | 在所有设备上全屏 |
| | `false` | 不使用全屏 |
| `debug` | `true` / `false`（默认） | 在屏幕底部显示滑动时的帧率 |

### 只更改一台设备

在该设备的浏览器中，在仪表盘 URL 的末尾加上以下任意一项并打开一次。设置会保存在该浏览器中。

- `?kiosk=on`：始终全屏，但设为 `kiosk: false` 的仪表盘除外（平板没有被识别出来，或者想在电脑上查看效果时使用）
- `?kiosk=off`：始终不全屏
- `?kiosk=auto`：恢复为使用仪表盘的 `kiosk` 设置

### 语言

按钮文字会跟随 Home Assistant 用户资料中设置的语言，支持英语、日语、简体中文和繁体中文。使用其他语言时显示英语。

## 更新

- **从 Marketplace 安装**：有新的 Release 时，会显示在 **设置** 页面的最上方。Home Assistant 会在启动时以及每 48 小时检查一次。
- **手动安装**：替换 `swipe-kiosk.js`，并修改资源 URL 中 `?v=` 后面的数字。如果不修改，设备会继续使用已保存的旧文件。

## 注意事项

- 本插件依赖 Home Assistant 未公开的内部结构，因此 Home Assistant 更新后可能无法正常工作。遇到这种情况时，插件会尽量退回到基本功能：滑动仍可切换选项卡，只是没有动画；全屏则恢复为普通显示。
- 不会隐藏 Android 系统自身的状态栏和导航栏，也不会隐藏浏览器的地址栏。
- 刚打开仪表盘时，在插件加载完成之前，会短暂看到顶栏。

## 开发

请参阅[英文版 README](README.md#development)。

## 许可证

[MIT](LICENSE)
