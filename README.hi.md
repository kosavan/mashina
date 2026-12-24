<p align="center">
  <a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.es.md">Español</a> · <strong>हिन्दी</strong> · <a href="README.ar.md">العربية</a> · <a href="README.zh.md">简体中文</a>
</p>

# [MASHINA · अपने सर्वर पर कार की सर्विस और खर्च का रिकॉर्ड](https://kosavan.github.io/mashina/hi/)

फ़ोन से ईंधन और सर्विस दर्ज करें। देखें कि हर कार चलाने पर कितना खर्च आता है। आपके रिकॉर्ड, रसीदें और फ़ोटो आपके अपने सर्वर पर रहते हैं।

[ईंधन भरने की एंट्री आज़माएँ](https://kosavan.github.io/mashina/guides/hi/demo.html) · [आठ भाषाओं में गाइड](https://kosavan.github.io/mashina/guides/hi/) · [Telegram में डेमो खोलें](https://t.me/mashinademobot?startapp)

Telegram सिर्फ़ डेमो के लिए है। इसके सभी रिकॉर्ड काल्पनिक हैं।

## सुविधाएँ

- **सर्विस का इतिहास** — मरम्मत, पुर्ज़े, ईंधन और चली गई दूरी दर्ज करें। हर काम के साथ उसकी रसीद और दस्तावेज़ रखें।
- **कार चलाने का खर्च** — कार, श्रेणी और अवधि के अनुसार खर्च देखें। दो बार टैंक पूरा भरने के बीच की ईंधन खपत निकालें।
- **आने वाले काम** — तारीख और दूरी के हिसाब से रिमाइंडर लगाएँ। टायर बदलने, ट्रेड की गहराई, बॉडी की क्षति और मरम्मत का रिकॉर्ड रखें।

साइन इन करते समय या सेटिंग में भाषा चुनें। भाषा बदलने से मुद्रा, इकाइयाँ, नाम, नोट और फ़ाइलें नहीं बदलते।

MASHINA को PWA के तौर पर इंस्टॉल करें। कनेक्शन लौटने पर ऑफ़लाइन रिकॉर्ड सिंक होते हैं। फ़ोटो अपलोड करने के लिए कनेक्शन चाहिए। असली iPhone पर परीक्षण जारी है।

<a id="installation"></a>

## Docker Compose से पहली बार इंस्टॉल करना

[NAS पर कंटेनर की सेटिंग में एक बार इस्तेमाल होने वाला कोड सेट करें और ब्राउज़र में मालिक का पहला खाता बनाएँ।](docs/container-image.md)

[1.23.0](https://github.com/kosavan/mashina/releases/tag/v1.23.0) · [compose.registry.yml](https://github.com/kosavan/mashina/releases/download/v1.23.0/compose.registry.yml)

Compose फ़ाइल नए फ़ोल्डर में डाउनलोड करें। उसके अंदर `data` फ़ोल्डर बनाएँ और नीचे की लाइन `.env` में सहेजें।

```dotenv
MASHINA_IMAGE=ghcr.io/kosavan/mashina:1.23.0
```

उसी फ़ोल्डर में ये कमांड चलाएँ। http://localhost:8000 खोलकर साइन इन करें। दूर से इस्तेमाल करने के लिए HTTPS सेट करें।

```sh
docker compose -f compose.registry.yml pull
docker compose -f compose.registry.yml run --rm --no-deps --user 0:0 --cap-add CHOWN --entrypoint sh mashina -c 'chown 10001:10001 /app/data'
docker compose -f compose.registry.yml up -d --no-build
docker compose -f compose.registry.yml exec mashina /app/.venv/bin/python -m backend.cli create-admin
```

[Linux, macOS या Windows पर Docker के बिना (EN)](docs/standalone.md)

## Home Assistant

MASHINA में API चालू करें। चुनी हुई गाड़ियों के लिए केवल पढ़ने की कुंजी बनाएँ। HACS में [इंटीग्रेशन की रिपॉज़िटरी](https://github.com/kosavan/mashina-home-assistant) को कस्टम इंटीग्रेशन के रूप में जोड़ें, इंस्टॉल करें और Home Assistant को फिर से शुरू करें। MASHINA जोड़ते समय सर्वर का HTTPS पता बिना `/api` के और कुंजी डालें।

सेटअप और हर कार के छह सेंसर के नाम Home Assistant की भाषा में दिखते हैं। अपडेट के बाद भी उनके यूनीक आईडी वही रहते हैं।

[डैशबोर्ड की YAML फ़ाइल](docs/mashina-card.yaml) · [अंग्रेज़ी में विस्तृत गाइड](docs/integrations.md#home-assistant)

## अपडेट और रीस्टोर

सभी डिवाइस सिंक करें। अटैचमेंट सहित पूरा बैकअप, निजी सेटिंग और पुरानी इमेज साथ रखें। उसी फ़ोल्डर में अपडेट करें और `/api/v1/health` में वर्शन जाँचें। रिकॉर्ड और फ़ोटो भी देखें। वापस जाने के लिए सेवा रोकें, नए रिकॉर्ड अलग सहेजें और पुरानी इमेज और सेटिंग के साथ उसका बैकअप रीस्टोर करें।

[अंग्रेज़ी में विस्तृत गाइड](docs/updating.md) · [लाइसेंस](LICENSE)
