<p align="center">
  <a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <strong>Español</strong> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ar.md">العربية</a> · <a href="README.zh.md">简体中文</a>
</p>

# [MASHINA · Registro de gastos y mantenimiento del coche en tu servidor](https://kosavan.github.io/mashina/es/)

Registra repostajes y revisiones desde el móvil. Consulta cuánto te cuesta cada coche. Tus registros, recibos y fotos se quedan en tu servidor.

[Simular una carga de combustible](https://kosavan.github.io/mashina/guides/es/demo.html) · [Guías en ocho idiomas](https://kosavan.github.io/mashina/guides/es/) · [Abrir la demo en Telegram](https://t.me/mashinademobot?startapp)

Telegram solo se usa para la demo. Todos los datos de ejemplo son ficticios.

## Funciones

- **Historial de mantenimiento** — Anota reparaciones, piezas, combustible y kilometraje. Guarda los recibos y documentos con cada trabajo.
- **Gastos de uso** — Consulta los gastos por coche, categoría y periodo. Calcula el consumo entre dos depósitos llenos.
- **Tareas pendientes** — Programa avisos por fecha y kilometraje. Registra cambios de neumáticos, profundidad del dibujo, daños de carrocería y reparaciones.

Elige el idioma al iniciar sesión o en los ajustes. El idioma no cambia la divisa ni las unidades. Los nombres, las notas y los archivos se conservan tal como los guardaste.

Instala MASHINA como PWA. Los registros sin conexión se sincronizan al reconectar. Las fotos requieren conexión para subirse. Seguimos probando en iPhone físicos.

<a id="installation"></a>

## Instalación nueva con Docker Compose

[En un NAS, define un código de un solo uso en el panel del contenedor y crea la primera cuenta en el navegador.](docs/container-image.md)

[1.23.0](https://github.com/kosavan/mashina/releases/tag/v1.23.0) · [compose.registry.yml](https://github.com/kosavan/mashina/releases/download/v1.23.0/compose.registry.yml)

Descarga el archivo de Compose en una carpeta nueva. Crea la subcarpeta `data` y guarda esta línea en `.env`.

```dotenv
MASHINA_IMAGE=ghcr.io/kosavan/mashina:1.23.0
```

Ejecuta estos comandos desde esa carpeta. Abre http://localhost:8000 e inicia sesión. Para el acceso remoto configura HTTPS.

```sh
docker compose -f compose.registry.yml pull
docker compose -f compose.registry.yml run --rm --no-deps --user 0:0 --cap-add CHOWN --entrypoint sh mashina -c 'chown 10001:10001 /app/data'
docker compose -f compose.registry.yml up -d --no-build
docker compose -f compose.registry.yml exec mashina /app/.venv/bin/python -m backend.cli create-admin
```

[Sin Docker en Linux, macOS o Windows (EN)](docs/standalone.md)

## Home Assistant

Activa la API en MASHINA. Crea una clave de solo lectura para los vehículos que quieras ver. En HACS, añade [el repositorio de la integración](https://github.com/kosavan/mashina-home-assistant) como integración personalizada, instálala y reinicia Home Assistant. Al añadir MASHINA, introduce la URL HTTPS de tu servidor sin `/api` y la clave.

La configuración y los nombres de los seis sensores por coche siguen el idioma de Home Assistant. Al actualizar se mantienen los identificadores únicos.

[YAML del panel](docs/mashina-card.yaml) · [Guía detallada en inglés](docs/integrations.md#home-assistant)

## Actualización y recuperación

Sincroniza los dispositivos. Guarda una copia completa con los adjuntos, la configuración privada y la imagen anterior. Actualiza en la misma carpeta y comprueba la versión en `/api/v1/health`, los registros y las fotos. Para volver atrás, detén el servicio, conserva aparte los datos nuevos y restaura la copia con su imagen y configuración originales.

[Guía detallada en inglés](docs/updating.md) · [Licencia](LICENSE)
