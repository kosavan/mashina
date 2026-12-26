<p align="center">
  <a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.es.md">Español</a> · <a href="README.hi.md">हिन्दी</a> · <strong>العربية</strong> · <a href="README.zh.md">简体中文</a>
</p>

# [MASHINA · سجل السيارة وصيانتها على خادمك](https://kosavan.github.io/mashina/ar/)

سجّل تعبئة الوقود والصيانة من هاتفك واعرف تكلفة تشغيل كل سيارة. تبقى سجلاتك وإيصالاتك وصورك على خادمك.

[جرّب تسجيل تعبئة الوقود](https://kosavan.github.io/mashina/guides/ar/demo.html) · [أدلة بثماني لغات](https://kosavan.github.io/mashina/guides/ar/) · [افتح النسخة التجريبية في تيليجرام](https://t.me/mashinademobot?startapp)

تيليجرام مخصص للتجربة فقط. كل البيانات المعروضة فيه وهمية.

## المزايا

- **سجل الصيانة** — سجّل الإصلاحات وقطع الغيار والوقود وقراءة العداد. أرفق الإيصالات والمستندات بكل عمل.
- **تكاليف التشغيل** — راجع النفقات حسب السيارة والفئة والفترة. احسب الاستهلاك بين تعبئتين كاملتين للخزان.
- **الأعمال القادمة** — اضبط تذكيرات حسب التاريخ والمسافة. تابع تبديل الإطارات وعمق نقشتها وأضرار الهيكل وإصلاحاته.

اختر اللغة عند تسجيل الدخول أو من الإعدادات. لن تتغير العملة أو الوحدات أو الأسماء أو الملاحظات أو الملفات.

ثبّت MASHINA كتطبيق ويب تقدمي. تتم مزامنة السجلات عند عودة الاتصال. يتطلب رفع الصور اتصالًا بالشبكة. ما زالت الاختبارات على هواتف iPhone الفعلية مستمرة.

<a id="installation"></a>

## التثبيت لأول مرة باستخدام Docker Compose

[على جهاز NAS، عيّن رمزًا لمرة واحدة في لوحة تحكم الحاوية ثم أنشئ حساب المالك الأول في المتصفح.](docs/container-image.md)

[1.24.0](https://github.com/kosavan/mashina/releases/tag/v1.24.0) · [compose.registry.yml](https://github.com/kosavan/mashina/releases/download/v1.24.0/compose.registry.yml)

نزّل ملف Compose في مجلد جديد وأنشئ فيه مجلدًا فرعيًا باسم `data`. احفظ السطر التالي في ملف `.env`.

```dotenv
MASHINA_IMAGE=ghcr.io/kosavan/mashina:1.24.0
```

نفّذ الأوامر في المجلد نفسه، ثم افتح http://localhost:8000 وسجّل الدخول. اضبط HTTPS للوصول عن بُعد.

```sh
docker compose -f compose.registry.yml pull
docker compose -f compose.registry.yml run --rm --no-deps --user 0:0 --cap-add CHOWN --entrypoint sh mashina -c 'chown 10001:10001 /app/data'
docker compose -f compose.registry.yml up -d --no-build
docker compose -f compose.registry.yml exec mashina /app/.venv/bin/python -m backend.cli create-admin
```

[بدون Docker على Linux أو macOS أو Windows (EN)](docs/standalone.md)

## Home Assistant

فعّل واجهة API في MASHINA وأنشئ مفتاحًا للقراءة فقط للمركبات المختارة. أضف [مستودع التكامل](https://github.com/kosavan/mashina-home-assistant) في HACS كتكامل مخصص وثبّته، ثم أعد تشغيل Home Assistant. أضف MASHINA وأدخل عنوان HTTPS للخادم بدون `/api` ومفتاح الوصول.

تتبع الإعدادات وأسماء المستشعرات الستة لكل سيارة لغة Home Assistant. تبقى المعرّفات الفريدة كما هي عند التحديث.

[ملف YAML للوحة المتابعة](docs/mashina-card.yaml) · [دليل مفصل بالإنجليزية](docs/integrations.md#home-assistant)

## التحديث والاستعادة

زامن الأجهزة واحتفظ بنسخة احتياطية كاملة تشمل المرفقات مع الإعدادات الخاصة وصورة الحاوية السابقة. حدّث في المجلد نفسه وتحقق من الإصدار عبر `/api/v1/health` ومن السجلات والصور. للرجوع، أوقف الخدمة واحفظ البيانات الجديدة منفصلة، ثم استعد النسخة الاحتياطية باستخدام الصورة والإعدادات المطابقة لها.

[دليل مفصل بالإنجليزية](docs/updating.md) · [الترخيص](LICENSE)
