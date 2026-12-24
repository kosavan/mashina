<p align="center">
  <a href="README.md">English</a> · <strong>Русский</strong> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.es.md">Español</a> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ar.md">العربية</a> · <a href="README.zh.md">简体中文</a>
</p>

[![MASHINA — бортжурнал на своём сервере с записью без интернета. На экране вымышленный демогараж.](docs/assets/ru/mashina-overview.png)](https://kosavan.github.io/mashina/ru/)

**MASHINA — автомобильный бортжурнал с открытым кодом для своего сервера.** Запишите заправку с телефона, проверьте дату замены масла и узнайте, во сколько обходится каждая машина. Записи, фото и чеки хранятся на вашем сервере. Полная версия работает без Telegram.

<p align="center">
  <strong><a href="docs/container-image.ru.md">Установить с Docker</a></strong> ·
  <a href="docs/standalone.ru.md">Без Docker</a>
</p>

<p align="center">
  <a href="https://t.me/mashinademobot?startapp"><img src="docs/assets/ru/telegram.svg" alt="Открыть демо в Telegram" height="40" /></a><br />
  Демо с вымышленными данными не связано с вашим сервером.
</p>

[1.23.0](RELEASES.md) · [Релизы](https://github.com/kosavan/mashina/releases) · [Обновление и откат](docs/updating.ru.md) · [Планы](docs/roadmap.ru.md) · [Справка](docs/handbook.ru.md)

## История каждого автомобиля

| Когда пригодится | Что можно сделать |
| --- | --- |
| [На заправке](docs/fuel-capture.ru.md) | Укажите два значения из трёх — объём, цену литра или сумму. MASHINA рассчитает третье и покажет расход от полного бака до полного. |
| [В сервисе](docs/care.ru.md) | Подготовьте список работ, запишите стоимость запчастей и услуг, прикрепите чеки и задайте напоминание по дате или пробегу. |
| [После вмятины](docs/body-damage.ru.md) | Отметьте повреждение на схеме кузова, добавьте фотографии до и после ремонта и свяжите их с записью из сервиса. |
| [На шиномонтаже](docs/tires-and-locations.ru.md) | Сохраняйте даты установки, коды выпуска и замеры протектора для каждого комплекта. |
| [В конце месяца](https://kosavan.github.io/mashina/stoimost-vladeniya.html) | Сравните расходы по категориям и валютам. Покупка и продажа автомобиля учитываются отдельно. |

Делитесь доступом к машине, планируйте бюджет, проверяйте выписки перед импортом из CSV и выгружайте историю в PDF для покупателя. В приложении есть светлая и тёмная темы, [восемь языков](docs/languages.ru.md) и [быстрый ввод повседневных расходов](docs/everyday.ru.md).

**Переезжаете с LubeLogger?** Сохраните исходный экспорт и [проверьте CSV перед импортом](docs/integrations.ru.md). [Сравнить бортжурналы](https://kosavan.github.io/mashina/guides/ru/self-hosted-lubelogger-alternatives.html).

**Используете Home Assistant?** [Подключите шесть датчиков на автомобиль](docs/integrations.ru.md#home-assistant) или [возьмите готовую карточку](docs/mashina-card.yaml).

## Установка на свой сервер

Скачайте [готовый Docker-образ](docs/container-image.ru.md) или установите MASHINA [без Docker](docs/standalone.ru.md) в Linux, macOS или Windows. Если вы уже ведёте бортжурнал, воспользуйтесь [инструкцией по обновлению с резервной копией и откатом](docs/updating.ru.md).

**Устанавливаете через панель NAS?** [Задайте одноразовый код и создайте владельца в браузере](docs/container-image.ru.md). Для создания учётной записи терминал не понадобится.

### Сборка из исходников в Linux

Понадобятся Docker Engine и Compose. Последняя команда предложит создать учётную запись администратора.

~~~sh
git clone https://github.com/kosavan/mashina.git
cd mashina
cp .env.example .env
mkdir -p data
sudo chown 10001:10001 data
docker compose up -d --build
docker compose exec mashina /app/.venv/bin/python -m backend.cli create-admin
~~~

Откройте **http://localhost:8000**. Сохраняйте каталог **./data** и приватный файл **.env**. Для удалённого доступа и установки на iPhone нужен HTTPS.

[Установка на Mac и Windows](docs/testing-release.ru.md) · [PWA, Android APK и подпись iOS](docs/mobile-clients.ru.md) · [Развёртывание и резервные копии, EN](docs/self-hosting.md) · [Обновление, DE](docs/updating.de.md)

## Пробная поездка

В **Telegram** у каждого аккаунта свой демогараж с Volvo XC60 и Porsche 911. [Добавьте мойку Volvo](https://kosavan.github.io/mashina/guides/ru/telegram-demo.html) или [исправьте цену заправки](https://kosavan.github.io/mashina/guides/ru/correcting-logbook-entries.html) и проверьте графики. Используйте только вымышленные данные. Сброс вернёт исходные записи. Демо доступно на русском и английском.

Посмотрите [20-секундное видео](https://kosavan.github.io/mashina/ru/#fill-up-demo) или откройте [пример в браузере](https://kosavan.github.io/mashina/guides/ru/demo.html). За 520 км ушло 39 литров, значит расход составил **7,5 л/100 км**. Попробуйте сначала заправиться частично, затем до полного бака. Записи исчезнут при перезагрузке вкладки.

**На своём сервере** выберите **«Посмотреть демогараж»** на экране входа. У каждого сеанса своя временная база с отдельными файлами. Личный гараж останется без изменений.

<details>
<summary><strong>Посмотреть гараж и расходы на одну машину</strong></summary>

![Две машины в демогараже, пробег и ближайшее ТО](docs/assets/ru/garage.png)

![Расходы и заправки Volvo XC60 из демогаража](docs/assets/ru/analytics.png)

</details>

## Вопросы владельцев

<details>
<summary><strong>Что работает без интернета?</strong></summary>

Без связи можно сохранять записи на устройстве. После подключения к серверу оставьте приложение открытым для синхронизации. Загрузка новых файлов и распознавание чеков требуют связи с сервером. Не очищайте данные браузера, пока остались черновики или неотправленные записи.

MASHINA хранит базу SQLite и файлы локально, поддерживает полное резервное копирование и восстановление. Облачный аккаунт и платные API не нужны. Телеметрии нет. Внешняя карта открывается по нажатию. Уведомления, API с ограниченными правами и локальный MCP подключаются по желанию.

</details>

<details>
<summary><strong>Как узнать, когда меняли масло?</strong></summary>

Записывайте каждую замену как обслуживание с датой, пробегом, запчастями и стоимостью. Найдите последнюю запись в истории автомобиля. Следующее напоминание задайте по регламенту.

</details>

<details>
<summary><strong>Можно ли одновременно использовать мили, фунты и литры на 100 км?</strong></summary>

В **«Настройках»** выберите **GBP** как валюту по умолчанию, **мили** для расстояния, **литры** для объёма топлива и **л / 100 км** для расхода. Для каждого автомобиля можно выбрать свою валюту. В сохранённых записях останется исходная валюта.

</details>

<details>
<summary><strong>Где посмотреть сроки регистрации и страховки?</strong></summary>

Откройте **«Регистрация и страховка»** и выберите автомобиль. Там видны даты окончания и прошлые оплаты. К записи о регистрации можно добавить результат и отчёт техосмотра. Эти платежи также учитываются в аналитике расходов.

</details>

<details>
<summary><strong>Чем MASHINA отличается от LubeLogger?</strong></summary>

Оба проекта позволяют вести обслуживание и заправки на своём сервере и используют лицензию MIT. MASHINA построена на React, FastAPI и SQLite. В ней есть мобильное приложение PWA и изолированный демогараж после установки. [LubeLogger](https://github.com/hargata/lubelog) предлагает Docker, отдельную программу для Windows и публичное веб-демо. Сведения проверены 12 октября 2026 года. Перед выбором сверьтесь с актуальными руководствами. В [инструкции для версии 1.20.0](docs/integrations.ru.md) описаны импорт CSV из LubeLogger, Home Assistant и передача пробега.

</details>

## Разработка

Веб-интерфейс работает на React, TypeScript и Vite. Сервер использует FastAPI, SQLite/WAL и локальные вложения. Модульный монолит работает в одном контейнере без прав root на небольшом домашнем сервере.

[Разработка и тесты](docs/development.md) · [Архитектура](specs/001-mashina-platform) · [API и MCP](docs/machine-access.ru.md) · [Планы разработки](docs/roadmap.ru.md)

[Локальное распознавание текста](docs/local-ocr.md) уже включено. Проверьте и выберите поля перед сохранением. Сложные счета, специальное распознавание приборной панели, поиск по истории на естественном языке, бот для записи расходов и OBD-II остаются в планах.

Если бортжурнал вам подходит, нажмите **Star** вверху страницы GitHub, чтобы легко найти проект снова.

## Лицензия и авторство

Собственный код MASHINA распространяется по [MIT](LICENSE). У сторонних компонентов и материалов свои лицензии, в том числе у шрифтов [Onest](frontend/public/fonts/Onest-OFL.txt) и [Unbounded](frontend/public/fonts/Unbounded-OFL.txt).

Для разработки использовался [Spec Kit](https://github.com/github/spec-kit), для логотипа — [logo-design-skill](https://github.com/kaankiziltug/logo-design-skill), для первой инфографики — [Hyperframes](https://github.com/heygen-com/hyperframes).

Vibecoded with love ❤️
