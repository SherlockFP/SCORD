# SCORD protokolü

Sunucu tek doğruluk kaynağıdır. HTTP istekleri durumu değiştirir, sonuç WebSocket ile **ilgili herkese (isteği yapan dahil)** yayınlanır.
Kimlikler zamana göre sıralı tam sayılardır (`id > last_read_id` = okunmamış). Zamanlar ms. Hata: HTTP 4xx + `{"detail": "Türkçe mesaj"}`.
Kimlik doğrulama: `scord_session` HttpOnly çerezi. JSON gövdesi en çok 1 MB. Dosyalar yalnızca `/uploads/...` adresleriyle, önce `POST /api/uploads` ile gönderilir.

## Biçimler

- **User** `{id, username, name, avatar, accent, status: online|idle|dnd|offline, custom:{emoji,text}, activity: null | {type:"voice", name, channel_id} | {type:"game"|"listen"|..., name}}` (`activity` = içinde olduğu ses kanalı ya da kullanıcının elle girdiği etkinlik)
- **Me** = User + `{banner, bio, pronouns, birthday:"MM-DD"|"", dm_policy: everyone|friends, settings:{}}` (status burada seçilen değer; `invisible` olabilir)
- **Profile** = User + `{banner,bio,pronouns,birthday,created_at,relation:kind|null,note,mutual_servers:[{id,name,icon}],mutual_friends:[User],posts:int}`
- **Role** `{id,name,color,position,perms,hoist,is_default}`
- **Channel** `{id,server_id|null,kind: text|voice|dm|group,name,icon,topic,category,position,slowmode(sn),bitrate(kbps),view_roles:[id],send_roles:[id],owner_id,last_message_id}`; özel kanallarda `members:[User]` ve `seen:{userId:last_read_id}` ("görüldü"; `settings.receipts=false` olanlar yer almaz); kişiye özel yanıtlarda `last_read_id, mentions`. Ses kanallarının da yazılı sohbeti vardır.
- **Server** `{id,name,icon,banner,description,owner_id,invite,public,welcome,welcome_channel,perms,member_count,my_roles:[id],roles:[Role],emojis:[{id,name,url}],channels:[Channel]}`
- **Member** `{user:User,nick,joined_at,xp,timeout_until,roles:[id]}`
- **Message** `{id,channel_id,author:User,content,kind,reply_to:null|{id,author,content,kind,attachments:n}|{id,deleted:true},thread_id,thread:null|{count,last_id},attachments:[{url,name,size,type,w?,h?}],meta,reactions:[{emoji,users:[id]}],edited_at,pinned,created_at}`
  - `kind=text`; `voice`: `meta={duration(sn), wave:[0..100 × ≤64]}`, tek ses eki
  - `system`: `meta={event: join|leave|pin|call|event|level|rename, ...}`, `content` hazır Türkçe metin
  - `poll`: `meta={question,options:[str],multi,closes_at|null,closed,votes:[[userId]]}`
  - `game`: `meta={game: xox|connect4|rps, players:[id|null,id|null], turn:id|null, board:[..], winner: id|"draw"|null, state: waiting|playing|done, moves?}`. Bkz. Oyunlar.
  - `roll`: `meta={type: dice|coin, sides, result}`
- Emoji tepkisi: Unicode dizgesi ya da `:ad:id:` (sunucu emojisi). Mesaj metninde sunucu emojisi `<:ad:id>`, kişi `<@id>`, rol `<@&id>`, kanal `<#id>`, `@everyone`, `@here`. Çıkartma: içeriği tam olarak `<sticker:id>` olan mesaj.
- **Post** `{id,author:User,content,media:[{url,type,name}],visibility: friends|public,likes:n,liked:bool,comments:n,edited_at,created_at}`; **Comment** `{id,post_id,author,content,created_at}`
- **Story** `{id,author:User,media:null|{url,type},text,bg,created_at,expires_at,seen:bool,views?:[{user,reaction}]}` (`views` yalnızca sahibine)
- **Event** `{id,server_id,creator:User,title,description,location,cover,starts_at,going:[id]}`
- **Notification** `{id,kind,actor:User|null,data,seen,created_at}`; kind: `mention|reply {server_id,channel_id,message_id,text,where}`, `friend_request`, `friend_accept`, `post_like|post_comment {post_id,text}`, `story_reaction {story_id,reaction}`, `wave`, `event {server_id,event_id,title,starts_at}`, `level {server_id,level}`, `game {channel_id,message_id,game,joined}`
- **VoiceState** `{user:User,muted,deaf,video,screen,force_muted}`

Yetki bitleri (1<<n): 0 ADMIN, 1 MANAGE_SERVER, 2 MANAGE_ROLES, 3 MANAGE_CHANNELS, 4 KICK, 5 BAN, 6 MANAGE_MESSAGES, 7 TIMEOUT, 8 SEND, 9 ATTACH, 10 CONNECT, 11 SPEAK, 12 STREAM, 13 MENTION_ALL, 14 MANAGE_EVENTS, 15 INVITE, 16 MOVE.

## HTTP

Paylaşım bağlantıları: `/i/KOD` sunucu daveti, `/u/kullanici` arkadaş ekleme. Aynı `nonce` ile yinelenen gönderim ilk mesajı döndürür.

### auth.py `/api/auth`
`POST /register {username,password,name}` → Me · `POST /login {username,password}` → Me · `GET /me` → Me · `POST /logout` · `POST /password {current,new}` · `GET /sessions` · `POST /logout-all`

### servers.py `/api`
- `POST /servers {name, template: bos|arkadas|oyun|calisma|muzik|gelistirici, icon?}` → Server · `PATCH /servers/{id} {name?,icon?,banner?,description?,public?,welcome?,welcome_channel?}` (MANAGE_SERVER) · `DELETE /servers/{id}` (sahip) · `POST /servers/{id}/owner {user_id}` (sahipliği devret)
- `POST /servers/{id}/leave` · `PUT /me/servers {ids:[...]}` sıralama · `POST /servers/{id}/invite` kodu yenile → `{invite}`
- `GET /invites/{code}` → `{server:{id,name,icon,banner,description,member_count,online}, joined}` · `POST /invites/{code}` katıl → Server · `GET /discover?q=` → herkese açık sunucular `[{id,name,icon,banner,description,member_count,online,joined}]` · `POST /servers/{id}/join` (yalnızca public)
- `GET /servers/{id}/members` → [Member] · `PATCH /servers/{id}/members/{uid} {nick?,roles?:[id],timeout_minutes?}` · `DELETE /servers/{id}/members/{uid}?reason=` at · `GET/PUT/DELETE /servers/{id}/bans[/{uid}] {reason}` → `[{user,reason,by:User,created_at}]`
- `POST /servers/{id}/channels {name,kind:text|voice,category?,topic?}` → Channel · `PATCH /channels/{id} {name?,topic?,category?,slowmode?,bitrate?,view_roles?,send_roles?}` · `DELETE /channels/{id}` · `PUT /servers/{id}/channels/order {items:[{id,category}]}`
- `POST /servers/{id}/roles {name,color,perms,hoist}` → Role · `PATCH|DELETE /roles/{id}` · `PUT /servers/{id}/roles/order {ids}` (yüksekten düşüğe)
- `POST /servers/{id}/emojis {name,url}` · `DELETE /emojis/{id}` (MANAGE_SERVER; en çok 50; ad `[a-z0-9_]{2,24}`)
- `GET /servers/{id}/audit?before=` → `[{id,actor:User,action,detail,created_at}]` (MANAGE_SERVER) · `GET /servers/{id}/stats` → `{members,online,messages,messages_7d:[{day:"YYYY-MM-DD",count}],top_channels:[{id,name,count}],top_members:[{user,count}]}`

### messages.py `/api`
- `GET /channels/{id}/messages?before=&after=&around=&limit=50&thread=` → `{messages:[artan sırada], more_before, more_after}` (thread verilmezse konu içi mesajlar gelmez)
- `POST /channels/{id}/messages {content,reply_to?,thread_id?,attachments?:[{url,w?,h?}],nonce?,voice?:{duration,wave}}` → Message
- `PATCH /messages/{id} {content}` · `DELETE /messages/{id}` · `GET /messages/{id}/edits` → `[{content,at}]` · `PUT|DELETE /messages/{id}/reactions/{emoji}` (emoji URL-encoded) · `PUT|DELETE /messages/{id}/pin` · `GET /channels/{id}/pins`
- `POST /channels/{id}/read {message_id}` · `POST /servers/{id}/read` (tümü) · `GET /search?q=&server_id=&channel_id=&from=&has=image|file|link|voice&before=` → `{messages,more}`
- `POST /channels/{id}/polls {question,options,multi,hours?}` → Message · `PUT /messages/{id}/vote {options:[i]}` (boş=geri çek) · `POST /messages/{id}/close-poll`
- `POST /channels/{id}/roll {type:dice|coin,sides?}` → Message

### dms.py `/api`
`POST /dms {user_ids:[..]}` → Channel (1 kişi = dm, bulur ya da açar; 2–9 = group) · `PATCH /dms/{id} {name?,icon?}` (group) · `POST /dms/{id}/members {user_ids}` · `DELETE /dms/{id}` (dm: listeden gizle, group: ayrıl)

### social.py `/api`
- `PATCH /me {name?,avatar?,banner?,accent?,bio?,pronouns?,birthday?,status?,custom?:{emoji,text},activity?:{type,name}|null,dm_policy?,settings?}` → Me (`settings` alanı üst düzey anahtarlarla birleştirilir) · `DELETE /me {password}`
- `GET /users/{id}` → Profile · `GET /users/find?q=` → [User] (kullanıcı adı öneki) · `PUT /users/{id}/note {text}` · `POST /users/{id}/wave`
- `POST /friends {username}` ya da `{user_id}` · `PUT /friends/{uid}` kabul · `DELETE /friends/{uid}` reddet/iptal/çıkar · `PUT|DELETE /blocks/{uid}` · `GET /friends/suggestions` → `[{user,mutual_friends:n,mutual_servers:n}]`
- `GET /feed?before=&user=&scope=friends|explore` → `{posts,more}` · `POST /posts {content,media:[url],visibility}` → Post · `GET /posts/{id}` · `PATCH|DELETE /posts/{id}` · `PUT|DELETE /posts/{id}/like` · `GET|POST /posts/{id}/comments {content}` · `DELETE /comments/{id}`
- `GET /stories` → [Story] (kendin + arkadaşlar, 24 saat) · `POST /stories {media?,text,bg}` · `PUT /stories/{id}/view {reaction?}` · `DELETE /stories/{id}`
- `GET /notifications?before=` → `{items,more}` · `POST /notifications/seen` · `DELETE /notifications`
- `GET /birthdays` → arkadaşların yaklaşan (30 gün) doğum günleri `[{user,date:"MM-DD",days:n}]`

### community.py `/api`
- `GET /servers/{id}/events` · `POST /servers/{id}/events {title,description,location,cover?,starts_at}` (MANAGE_EVENTS) · `PATCH|DELETE /events/{id}` · `PUT|DELETE /events/{id}/rsvp`
- `GET /servers/{id}/leaderboard` → `[{user,xp,level,rank}]` ilk 50 + kendin. Seviye: `floor(sqrt(xp/50))`; dakikada en çok bir mesaj 15–25 XP.
- `GET /gifs?q=` → `[{url,preview,title}]`; `GET /config` → `{ice:[RTCIceServer], turn:bool, gifs:bool, max_upload:bayt}`

### games.py `/api`
`POST /channels/{id}/games {game, opponent?:userId}` → Message · `POST /messages/{id}/join` · `POST /messages/{id}/move {move}` · `POST /messages/{id}/rematch` → yeni Message
- xox: board 9 hücre `null|0|1` (players dizini), move 0–8. connect4: 42 hücre (6 satır × 7 sütun, satır satır yukarıdan), move sütun 0–6. İkisinde de bitince `line:[hücre]`.
- rps: move `tas|kagit|makas`; iki taraf seçene dek `meta.chosen=[bool,bool]`, sonra `meta.moves=[a,b]`. 3'e ulaşan kazanır: `score:[n,n]`, `rounds:[[a,b]]`.

### media.py
`POST /api/uploads` ham gövde, başlıklar `Content-Type`, `X-Filename` (encodeURIComponent) → `{url,name,size,type}` (en çok 25 MB) · `GET /uploads/{id}` (Range destekli; görsel/ses/video dışındakiler indirme olarak)

## WebSocket `/ws`: `{"t":ad,"d":veri}`

Bağlanınca `ready {me,servers:[Server],dms:[Channel],relations:[{kind:friend|in|out|blocked,since,user}],unseen:n (arkadaşlık istekleri hariç),voice:{channelId:[VoiceState]}}`. Kapanış kodları: 4001 = oturum yok ya da kapatıldı, 1009 = ileti 128 bin karakteri aştı, 1013 = istemci yetişemedi ya da 20'den fazla bağlantısı var. `rtc` dışındaki istemci olayları en çok 4096 karakterdir.

### Sunucudan
- `message {message,nonce,server_id}` · `message_update Message` · `message_delete {id,channel_id,thread_id,last_message_id}` · `reaction {message_id,channel_id,reactions}` · `typing {channel_id,thread_id,user}` · `read {channel_id,last_read_id,mentions}` (kendi cihazlarına) · `dm_read {channel_id,user_id,last_read_id}` (özel sohbette karşı taraf okudu) · `mention {channel_id,mentions}` (yeni okunmamış bahsetme sayısı)
- `user_update User` · `me_update Me` · `relation {user,kind|null,since}` · `notification Notification` · `seen null` (bildirimler başka sekmede okundu)
- `server_add Server` · `server_update {id, ...değişen alanlar}` · `server_remove {id,reason: left|kicked|banned|deleted}` · `server_refresh Server` (rol/yetki/kanal görünürlüğü değişince kişiye özel tam hal)
- `channel_create Channel` · `channel_update Channel` · `channel_delete {id,server_id}` (özel sohbetler için de; oluşturma kişiye özel haldedir) · `channels_order {server_id,items:[{id,category,position}]}`
- `member_add {server_id,member}` · `member_update {server_id,member}` · `member_remove {server_id,user_id}` · `emojis {server_id,emojis}`
- `event_update {server_id,event}` · `event_delete {server_id,id}` · `story Story` · `story_delete {id}` · `post Post` (arkadaşlara; akışta "yeni gönderi" için) · `post_update {id,likes,comments}` · `post_delete {id}`
- Ses: `voice {channel_id,states:[VoiceState]}` · `voice_joined {channel_id,peers:[userId],session}` (yalnızca katılana) · `voice_kicked {reason: moved|elsewhere|removed, channel_id}` · `rtc {from,channel_id,data}` · `sound {channel_id,user_id,sound}` · `call {channel_id,from:User}` (özel sohbette arama başladı) · `call_end {channel_id}` · `watch {channel_id,state|null,now}` · `voice_emoji {channel_id,user_id,emoji}`
- `pong d` · `error {message,for}`

### İstemciden
- `ping any` · `idle bool` · `typing {channel_id,thread_id?}`
- `voice_join {channel_id,muted,deaf,session?}` (`session`: kopunca geri dönerken önceki `voice_joined` değeri; bu arada başka cihazdan katılındıysa `voice_kicked elsewhere` gelir) · `voice_leave` · `voice_state {muted?,deaf?,video?,screen?}` · `voice_mod {user_id,action:mute|unmute|kick|move,channel_id?}` · `rtc {to,data}` (yalnızca aynı ses kanalındakiler) · `sound {sound}` · `voice_emoji {emoji}` · `call_decline {channel_id}`
- `watch {action: add|play|pause|seek|skip|remove|stop, url?,title?,pos?,index?}`. `state={queue:[{id,title,by:User}],index,playing,pos(sn),at(ms)}`; geçerli konum = playing ? pos + (sunucu_şimdi-at)/1000 : pos. Sunucu saati farkı `now` alanından bulunur.

Bir kullanıcı aynı anda tek ses kanalındadır ve tek bağlantıdan konuşur; ikinci sekmeden katılırsa ilki `voice_kicked elsewhere` alır.
