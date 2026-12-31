# SCORD

Arkadaş grupları için sohbet, ses ve paylaşım uygulaması. FastAPI + SQLite sunucu, derleme gerektirmeyen JavaScript arayüz.

- **Sohbet:** özel mesaj ve gruplar (çevrimdışıyken de ulaşır, görüldü bilgisi), sunucular ve kanallar, konular, yanıtlar, tepkiler, anket, sesli mesaj, dosya, çıkartma, arama
- **Ses ve görüntü:** doğrudan kişiden kişiye, kanal başına 256 kbps'e kadar, ekran paylaşımı, kamera, birlikte YouTube izleme, ses efektleri, canlı ping ve paket kaybı
- **Sosyal:** arkadaş bağlantısı, akış, 24 saatlik hikâyeler, profiller, seviye sıralaması, etkinlikler, sohbet içi oyunlar
- **Yönetim:** roller ve yetkiler, özel kanallar, zaman aşımı, atma, yasaklama, denetim kaydı, istatistik

## Çalıştırma

Windows'ta `run.bat` dosyasına çift tıklayın. Elle (Python 3.10+):

```bash
python -m pip install -r requirements.txt
```

```bash
python -m uvicorn server:app --port 8000
```

Sonra `http://localhost:8000`. Mikrofon ve kamera yalnızca `localhost` ya da **HTTPS** üzerinde çalışır; arkadaşlarınızın internetten bağlanması için HTTPS gerekir.

## Ayarlar (ortam değişkenleri)

| Değişken | Anlamı |
| --- | --- |
| `SCORD_DB`, `SCORD_UPLOADS` | Veritabanı (varsayılan `scord.db`) ve yüklenen dosyalar (`uploads/`). İkisini de yedekleyin. |
| `SCORD_TURN_URLS`, `SCORD_TURN_USERNAME`, `SCORD_TURN_CREDENTIAL` | TURN sunucusu. Bazı mobil ve kurumsal ağlarda ses için şarttır. |
| `SCORD_STUN_URLS` | Varsayılan Google STUN yerine kullanılacak adresler |
| `SCORD_GIPHY_KEY` | GIF aramasını açar; yoksa GIF sekmesi görünmez |
| `SCORD_IP_HEADER` | Giriş ve kayıt denemeleri adres başına sınırlıdır. Bir vekil sunucunun arkasındaysanız, istemci adresini **her istekte kendisi yazan** başlığın adı (nginx, Caddy: `X-Forwarded-For`, son adres alınır; Cloudflare: `CF-Connecting-IP`). Render'da kendiliğinden ayarlıdır. Vekil yoksa boş bırakın: istemci bu başlığı uydurabilir. Vekil varken boş kalırsa herkes aynı adresten görünür; sınırlar kimse kilitlenmesin diye on kat gevşer. |
| `SCORD_DATABASE_FILE` | Eski sürümün `rooms.json` dosyası |

**Render gibi servislerde kalıcı disk bağlayın** ve `SCORD_DB` ile `SCORD_UPLOADS` değerlerini o diske verin; yoksa her yeniden başlatmada hesaplar ve mesajlar silinir. Tek süreç çalıştırın (`--workers` kullanmayın).

## Eski sürümden geçiş

İlk açılışta `rooms.json` içeri aktarılır, dosyaya dokunulmaz. Eski ad ve parolanızla kayıt olursanız sunucularınız ve mesajlarınız hesabınıza bağlanır. Yalnızca bu hesaplarda parola 8 karakterden kısa olabilir; girdikten sonra değiştirin. Eski kimlikler zayıf olduğu için bunu herkese açmadan önce yapın. Tarayıcıda duran eski özel mesajlar aktarılmaz.

## Sınırlar

- Ses ve görüntü kişiden kişiye gider: gecikme düşüktür, ama yaklaşık 8 kişiden (kamerayla daha azından) sonra bağlantıyı zorlar.
- Mesajlar sunucuda şifresiz durur; sunucuyu işleten okuyabilir. Ses ve görüntü WebRTC ile şifrelidir.
- E-posta ile parola kurtarma yoktur.

## Geliştirme

Protokol [docs/API.md](docs/API.md), arayüz [docs/ARAYUZ.md](docs/ARAYUZ.md).

```bash
python -m pip install httpx && python -m unittest discover -s tests -t .
```

```bash
node tests/voice_tune.mjs
```

```bash
node tests/e2e.cjs
```

Simgeler [Lucide](https://lucide.dev) (ISC), yazı tipleri Onest ve Bricolage Grotesque (OFL).
