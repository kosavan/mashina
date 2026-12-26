<p align="center">
  <a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.es.md">Español</a> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ar.md">العربية</a> · <strong>简体中文</strong>
</p>

# [MASHINA · 自托管汽车保养与用车记录](https://kosavan.github.io/mashina/zh-hans/)

用手机记录加油和保养，查看每辆车的用车成本。记录、收据和照片都保存在自己的服务器上。

[试记一次加油](https://kosavan.github.io/mashina/guides/zh-hans/demo.html) · [八种语言的指南](https://kosavan.github.io/mashina/guides/zh-hans/) · [在 Telegram 中打开演示版](https://t.me/mashinademobot?startapp)

Telegram 仅用于演示，所有演示记录均为虚构。

## 功能

- **保养历史** — 记录维修、零件、燃油和里程，将收据和文件附在对应的项目下。
- **用车成本** — 按车辆、类别和时间查看支出，计算两次加满油之间的油耗。
- **待办事项** — 按日期和里程设置提醒，记录轮胎更换、胎纹深度、车身损伤和维修情况。

登录时或在设置中选择语言。切换语言不会更改货币、单位、名称、备注或文件。

把 MASHINA 安装为 PWA。恢复连接后，离线记录会自动同步。上传照片需要联网。iPhone 真机测试仍在进行中。

<a id="installation"></a>

## 首次使用 Docker Compose 安装

[在 NAS 的容器管理面板中设置一次性代码，即可在浏览器中创建首个所有者账户。](docs/container-image.md)

[1.24.0](https://github.com/kosavan/mashina/releases/tag/v1.24.0) · [compose.registry.yml](https://github.com/kosavan/mashina/releases/download/v1.24.0/compose.registry.yml)

将 Compose 文件下载到新目录。在该目录下创建 `data` 子目录，并将以下内容写入 `.env` 文件。

```dotenv
MASHINA_IMAGE=ghcr.io/kosavan/mashina:1.24.0
```

在该目录执行以下命令，打开 http://localhost:8000 并登录。远程访问时请配置 HTTPS。

```sh
docker compose -f compose.registry.yml pull
docker compose -f compose.registry.yml run --rm --no-deps --user 0:0 --cap-add CHOWN --entrypoint sh mashina -c 'chown 10001:10001 /app/data'
docker compose -f compose.registry.yml up -d --no-build
docker compose -f compose.registry.yml exec mashina /app/.venv/bin/python -m backend.cli create-admin
```

[在 Linux、macOS 或 Windows 上免 Docker 安装 (EN)](docs/standalone.md)

## Home Assistant

在 MASHINA 中启用 API，为选中的车辆创建只读密钥。在 HACS 中将[集成仓库](https://github.com/kosavan/mashina-home-assistant)添加为自定义集成，安装后重启 Home Assistant。添加 MASHINA 时，输入不含 `/api` 的服务器 HTTPS 地址和密钥。

设置界面和每辆车的六个传感器名称会使用 Home Assistant 的语言。更新后，传感器的唯一标识符保持不变。

[仪表盘 YAML 配置](docs/mashina-card.yaml) · [英文详细指南](docs/integrations.md#home-assistant)

## 更新与回滚

先同步所有设备。保留含附件的完整备份、私有配置和原有镜像。在原目录中更新，通过 `/api/v1/health` 核对版本，并检查记录和照片。如需回滚，请停止服务，另存新记录，再使用原镜像和对应的配置恢复备份。

[英文详细指南](docs/updating.md) · [许可证](LICENSE)
