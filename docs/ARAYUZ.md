# Arayüz yapısı

Derleme adımı yok: `static/js` içindeki ES modülleri doğrudan yüklenir. Kütüphane eklenmez.

- `store.js` tek durum `S`, `on/emit`, yetki ve görünen ad yardımcıları, tercihler (`pref/setPref/DEFAULTS`). `socket.js` sunucu olaylarını **önce** `S`'ye işler, sonra aynı adla yayınlar; görünümler `on("message", ...)` ile dinler ve yalnızca kendi DOM'unu günceller.
- `ui.js` öğe kurma `h("div.sınıf", props, ...çocuk)`, `icon`, `button`, `iconButton`, `avatar`, `modal`, `confirmBox`, `promptBox`, `menu`, `popover`, `toast`, `busy`, `oops`, form parçaları, zaman. `format.js` mesaj metni. `api.js` HTTP. `router.js` görünümler: `registerView(ad, (el, route) => temizlik)`.
- `keyed.js` `keyed(kutu)` anahtarlı liste eşitleme, `batch(fn)` olay toplama. `views/stories.js` hikâye tepsisi, izleyici (`openStory(id)`) ve oluşturucu. `innerHTML` kullanılmaz (XSS). Zamanlayıcı ve dinleyiciler temizlik fonksiyonunda kaldırılır. Metin Türkçedir, cümle düzeninde yazılır.
- Renk, köşe, hareket süresi `css/base.css` değişkenlerinden gelir; süreler `calc(.2s * var(--speed))` ile yazılır (azaltılmış hareket böyle çalışır). Temaların hepsinde (açık tema `gun` dahil) okunur olmalı.
- Dar ekran sınırı 860 px. Dokunma hedefi en az 38 px.

## Görsel yön (bağlayıcı; başka bir yerdeki tasarım tarifiyle çelişirse bu geçerlidir)

Sahibi SCORD'un önceki görünümünü şablon olarak istiyor: gece laciverti zemin, indigo vurgu, mor yuvarlak maskeli logo (`static/logo.svg`), solda ray, yanında kenar çubuğu, sağda düz sohbet alanı, 14–18 px köşeli ince kenarlıklı kartlar. Amaç onu tanınır biçimde koruyup daha temiz, tutarlı ve akıcı yapmaktır; farklı bir marka yaratmak değil. Varsayılan tema **`klasik`** (`:root` değerleri). Amber/kehribar yalnızca `gece` temasıdır. Mor-pembe geçiş (`--accent-grad`) sadece ana eylem düğmesinde kullanılır. Maskot: mor yuvarlak gövde, beyaz göz maskesi, koyu gözler. Giriş ekranı ortada tek karttır. Ekran görüntülerini `klasik` ve `gun` temasında kontrol edin.

## Modüller ve dışa verdikleri

| Dosya | Dışa verilenler |
| --- | --- |
| `art.js` | `scene(ad, boyut?)` → SVG öğesi: giris, bos-kanal, arkadas-yok, akis-bos, bildirim-yok, sunucu-yok, etkinlik-yok, arama-yok, ses-bos, davet, hata, oyun, kutlama · `STICKERS` `[{id,label}]`, `sticker(id, boyut)` · `confetti(el?)` |
| `emoji.js` | `pickEmoji(anchor, {custom=true, side})` → `Promise<string\|null>` (Unicode ya da `:ad:id:`) · `searchEmoji(q)` → `[{value,name}]` · `quickEmojis()` son kullanılanlar |
| `views/chat.js` | "channel" görünümü (ses kanalında üstte `voiceStage`); `insertMention(userId)` |
| `views/message.js` | `messageEl(m, {compact, thread})`, mesaj menüsü |
| `views/composer.js` | `composer(channel, {threadId})` → `{el, focus, insert, setReply, addFiles, destroy}` |
| `views/games.js` | `gameCard(m)` → öğe; `startGameModal(channelId, opponentId?)` |
| `views/members.js` | `membersPanel(channel)` → `{el, destroy}` |
| `views/profile.js` | `openProfile(userId, anchor?)`, `userMenu(event, userId, serverId?)` |
| `views/home.js` | "home" görünümü (karşılama, davet kodu, sunucular); hazır |
| `views/friends.js` | "friends" görünümü; `startDM(userIds)`, `newDmModal()` |
| `views/feed.js` | "feed" görünümü (akış + hikâyeler) |
| `views/inbox.js` | "inbox" görünümü |
| `views/discover.js` | "discover" ve "invite" görünümleri |
| `views/events.js`, `views/leaderboard.js` | "events", "leaderboard" görünümleri |
| `views/server-settings.js` | `openServerSettings(id, bolum?)` (`genel, roller, uyeler, emojiler, yasaklar, kayitlar, istatistik, tehlike`), `createServerFlow()`, `inviteModal(id)`, `createChannelModal(id, kategori?)`, `channelSettings(kanalId)` |
| `views/server-modals.js` | sunucu kurma, davet, kanal pencereleri (server-settings.js üzerinden dışa verilir); `enterServer(id)`, `uploadImage(file, enUzunKenar)`, `imagePick(...)`, `loadError(e, tekrar)` |
| `views/settings.js` | `openSettings(bolum?)`, `statusModal()` |
| `views/voice.js` | `V` `{channelId, muted, deaf, video, screen, stats}`, `joinVoice(id)`, `leaveVoice()`, `toggleMute/Deaf/Camera/Screen()`, `setUserVolume(userId, yüzde)`, `voiceDock()` → öğe, `voiceStage(channel)` → `{el, destroy}`, `startCall(kanalId)` |
| `voice/engine.js` | WebRTC motoru (arayüz içermez) |
| `sfx.js` | `play(ad)`: message, mention, join, leave, mute, unmute, call, success; `SOUNDBOARD` `[{id,label,icon}]`, `playSound(id)` |
| `notify.js` | masaüstü bildirimi, ses, sekme başlığındaki sayaç |
| `switcher.js` | Ctrl+K ve kısayollar; `document` üzerinde `scord:switcher` olayını dinler |
| `shell.js` | `topbar(ikon, başlık, ...sağ)`, `openServer(id)`, `serverMenu`, `toggleMuted(id)`, `subline(user)`, `openNav/closeNav` |
| `main.js` | `applyPrefs()`, `logout()` |

Yerel olaylar: `route`, `prefs` (anahtar), `offline`, `members` (sunucu id), `voice:me` (V değişti), `voice:level {userId, speaking}`, `voice:stats`, `seen` (bildirimler okundu), `dms`.
