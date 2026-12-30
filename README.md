# Voice Studio AZ — YouTube videolarını Azərbaycanca səsləndirən Chrome genişlənməsi

**Voice Studio AZ** YouTube-da ingilis dilində və ya başqa dildə olan videoları Azərbaycan dilində səsləndirmək (dublaj) üçün Chrome genişlənməsidir. Əsas istifadə sahələri:

- **mühazirələr və dərslər** (universitet, elmi-populyar, təhsil kanalları),
- **sənədli və bədii filmlər**, **cizgi filmləri**,
- **talkshow və proqramlar**, müsahibələr, icmallar və s.

Genişlənmə YouTube video səhifəsində açılan kiçik bir paneldir. Videoda altyazı varsa (əl ilə yazılmış və ya avtomatik):

1. Altyazı mətnini götürür (YouTube-un öz transkript panelindən və ya altyazı axınından),
2. Azərbaycan dilinə tərcümə edir,
3. Neyral səslə (**Banu** — qadın, **Babek** — kişi) səsləndirir,
4. Səsi video ilə sinxron oxuyur və istəsəniz Azərbaycanca altyazını videonun üzərində göstərir.

Video **oynayarkən** işləyir; fasilə verəndə, geri/irəli çəkəndə və ya başqa videoya keçəndə özünü uyğunlaşdırır. Tərcümə və səsləndirmə bir dəfə hazırlanandan sonra keşdə saxlanılır — həmin videonu təkrar açanda dublaj demək olar ki, dərhal başlayır.

> **Vacib şərt:** video-da ən azı bir altyazı track-i olmalıdır (əl ilə yazılmış və ya YouTube-un avtomatik altyazısı). Altyazısı olmayan videolar üçün dublaj hazırda mümkün deyil — panel "Altyazı tapılmadı" göstərir.

---

## Paylaşım və yükləmə linkləri

- **GitHub repo:** https://github.com/kamranramazanzada-pixel/voice-studio-az
- **Birbaşa ZIP yükləmə (ən asan):** https://github.com/kamranramazanzada-pixel/voice-studio-az/releases/latest/download/Voice-Studio-AZ-v1.0.0.zip
- **GitHub arxiv ZIP:** https://github.com/kamranramazanzada-pixel/voice-studio-az/archive/refs/heads/main.zip
- **git ilə:** `git clone https://github.com/kamranramazanzada-pixel/voice-studio-az.git`

Linki açan istənilən şəxs yuxarıdakı ZIP-i yükləyib aşağıdakı qaydada quraşdıra bilər.

---

## Quraşdırma (bir dəfə)

**A) Yükləmə:** yuxarıdakı **Birbaşa ZIP yükləmə** linkindən `Voice-Studio-AZ-v1.0.0.zip` faylını endirin və bir qovluğa açın (məsələn, Sənədlər). İçində `Voice Studio AZ` qovluğu olacaq. (`git clone` etsəniz də eyni qovluq alınır.)

**B) Chrome-a əlavə etmə:**

1. Chrome-da ünvan sətrinə `chrome://extensions` yazın və Enter basın.
2. Sağ yuxarıda **Developer mode** (Tərtibatçı rejimi) açarını yandırın.
3. Sol yuxarıda **Load unpacked** (Paketsiz genişlənməni yüklə) düyməsini basın.
4. Bu `Voice Studio AZ` qovluğunu seçin (içində `manifest.json` olan qovluq).
5. Siyahıda **Voice Studio AZ — YouTube Azərbaycanca dublaj** görünəcək. Pinned olsun deyə ulduz/pin düyməsinə basa bilərsiniz.

> Edge (Chromium) da dəstəklənir: `edge://extensions` → Developer mode → Load unpacked.

> Yeniləmə: qovluqdakı fayllar dəyişdiriləndə `chrome://extensions` səhifəsindəki **Reload** (yenilə) düyməsini basın, sonra YouTube vərəqini yeniləyin (F5).

## İstifadə

1. YouTube-da istənilən videonu açın (video səhifəsi: `youtube.com/watch?v=...`).
2. Səhifə tam yüklənəndə sağ aşağı küncdə **Voice Studio AZ** paneli görünəcək.
   Panel bir neçə saniyə ərzində "Video yoxlanılır…" → "Hazır" vəziyyətinə keçir.
3. **Dublajı başlat** düyməsini basın:
   - "Altyazılar hazırlanır…" — YouTube-un transkript pəncərəsi avtomatik açılıb-bağlanır (bu normaldır),
   - "Tərcümə olunur… 34 / 120" — mətn hissə-hissə Azərbaycancaya çevrilir,
   - "Səsləndirmə hazırlanır…" — ilk seqmentlər üçün səs yazılır,
   - "İşləyir" — indi videonu oynadın (əgər dayanıbsa, Play basın). Səs video ilə birlikdə gedəcək.
4. Dayandırmaq üçün həmin düyməyə (**Dublajı dayandır**) yenidən basın. Orijinal səs və altyazı əvvəlki vəziyyətinə qayıdır.

Panelin başlığındakı **–** düyməsi paneli yığcamlaşdırır. Panelin içində səs (Banu/Babek), orijinal səsin rejimi və AZ altyazı açarı da var.

### Orijinal səs rejimləri

| Rejim | Nə edir |
|---|---|
| **Azaldılmış (tövsiyə)** | Orijinal səsi ~12%-ə qədər azaldır, dublaj onun üstündə aydın eşidilir. |
| **Səssiz** | Orijinal səsi tamamilə söndürür. |
| **Ağıllı** | Orijinal səs yalnız danışıq seqmentləri zamanı söndürülür, aralarda normal qalır. |
| **Qarışıq** | Orijinal səsə toxunmur (ikisi birlikdə eşidilir). |

> "Azaldılmış" rejimində panel işləyərkən YouTube-un öz səs sürgüsü ilə həcmi dəyişmək mümkün olmaya bilər — əvvəlcə dublajı dayandırın və ya başqa rejim seçin.

## Genişlənmə pəncərəsi (alətlər panelindəki işarə)

YouTube nişanının üzərinə basanda açılan pəncərədə:

- **Səs**: Banu (qadın) / Babek (kişi)
- **Orijinal səs**: yuxarıdakı 4 rejim
- **Sürət**: -20% … +30% (TTS nitq sürəti)
- **AZ altyazıları göstər**: videonun üzərində Azərbaycanca altyazı
- **Mühərrik**:
  - **Pulsuz Microsoft neyral** (default) — açar tələb etmir,
  - **Azure (öz açarınızla)** — öz Azure Speech açarınız və regionunuz (məs. `westeurope`).
- **Status** sətri: aktiv YouTube vərəqində dublajın vəziyyəti.
- **Keşi təmizlə**: yadda saxlanmış səsləri və tərcümələri silir.

Dəyişikliklər dərhal bütün YouTube vərəqlərinə tətbiq olunur. Dublaj işləyərkən səsi və ya mühərriki dəyişsəniz, dublaj avtomatik yenidən başlayır.

## Səsləndirmə mühərrikləri

### 1) Pulsuz Microsoft neyral (default)

Microsoft Translator-ın mobil tətbiqinin istifadə etdiyi axın təqlid olunur: qısaömürlü endpoint tokeni alınır və həmin tokenlə Azure Speech neyral səsləri (`az-AZ-BanuNeural`, `az-AZ-BabekNeural`) çağırılır. **Açar və qeydiyyat tələb olunmur.**

- ⚠️ Bu **rəsmi, dəstəklənən API deyil**. Microsoft bu mobil axını dəyişsə və ya bağlasa, pulsuz mühərrik işləməyə bilər.
- Belə halda panel xəta göstərəcək; o zaman pəncərədən **Azure** mühərrikini seçib öz açarınızı daxil edin.
- Token `chrome.storage.session`-da ~1 saat keşlənir, vaxtı bitəndə avtomatik yenilənir.

### 2) Azure (öz açarınızla, rəsmi)

1. [portal.azure.com](https://portal.azure.com) → **Speech xidməti** yaradın (pulsuz F0 planı ayda 0.5 mln simvol verir).
2. Xidmətin **Keys and Endpoint** bölməsindən açarı və regionu (məs. `westeurope`) götürün.
3. Genişlənmə pəncərəsində mühərriki **Azure** seçin, region və açarı yazın.

Qiymətlər və kvotalar üçün Azure-un öz səhifəsinə baxın. Açar yalnız `chrome.storage.sync`-də (brauzerinizin öz hesabı ilə sinxronlana bilər) saxlanılır və yalnız `tts.speech.microsoft.com` ünvanına göndərilir.

## Altyazı və tərcümə mənbələri

- **Altyazı**: YouTube-un transkript paneli (`/youtubei/v1/get_panel`) şəbəkə cavabından oxunur — genişlənmə YouTube-un öz düyməsini "klikləyir", cavabı tutur və paneli bağlayır. Alternativ olaraq pleyerin altyazı axını (`/api/timedtext`) da tutulur. Transkript cəmi ~1 saniyə dəqiqliklə vaxt damğaları verir; uzun cümlələr hissələrə bölünür və vaxt pəncərəsi mətn uzunluğuna görə paylanır.
- **Tərcümə**: əvvəlcə Google Translate (`translate.googleapis.com`, `gtx` axını, sətirlər toplu şəkildə, 3 paralel sorğu), alınmasa Microsoft Translator (`api.cognitive.microsofttranslator.com`, imzalı). Hər ikisi pulsuz, açarsız xidmətlərdir.
- Musiqi/`[Music]`/♪ kimi nitq olmayan seqmentlər atlanır.

## Keş

- Tərcümə olunmuş plan hər video üçün `IndexedDB`-də (`voice-studio-db` → `plans`) saxlanılır — eyni videonu ikinci dəfə açanda tərcümə təkrar edilmir.
- Səsləndirilmiş audio parçaları mətn + səs + sürət + mühərrikə görə (`audio` anbarı) saxlanılır — təkrar səsləndirmə ani olur.
- Servis işçisində əlavə kiçik yaddaş keşi var.
- Genişlənmə pəncərəsindən **Keşi təmizlə** ilə hər şeyi silə bilərsiniz.

## Problemlərin həlli

| Əlamət | Səbəb / həll |
|---|---|
| Panel görünmür | Genişlənməni yüklədikdən sonra YouTube vərəqini yeniləyin (F5). Yalnız `youtube.com/watch` səhifələrində görünür. |
| "Altyazı tapılmadı" / "Bu videoda altyazı yoxdur" | Videonun nə əl ilə, nə də avtomatik altyazısı var. Başqa video yoxlayın. Bəzən səhifə hələ tam yüklənmədiyi üçün panel bir neçə saniyə "Video yoxlanılır…" göstərir. |
| "Altyazı paneli cavab vermədi" | YouTube transkript pəncərəsi açılmadı (şəbəkə ləngliyi, reklam və ya YouTube dəyişikliyi). Yenidən cəhd edin və ya səhifəni yeniləyin. |
| "Səsləndirmə xidməti cavab vermədi" / Microsoft xətası | Pulsuz mühərrikin mobil axını dəyişmiş ola bilər. Pəncərədən **Azure** mühərrikini seçin və açarınızı daxil edin. |
| Səs gəlmir, amma status "İşləyir" | Chrome səhifədə ilk klikədək səsi bloklaya bilər — panel xəbərdarlıq göstərir; videonun üzərinə bir dəfə klikləyin. Həmçinin vərəqin səsi susdurulmadığına əmin olun. |
| Səs videodan qabaq/qayığı gedir | Nitq pəncərəyə nisbətən uzundursa, audio sürəti avtomatik 1.5×-ə qədər artırılır. Çox danışıq olan hissələrdə tam sinxron mümkün olmaya bilər. |
| Altyazı dili videonun dilindən fərqlidir | YouTube transkripti hesabın/brauzerin **altyazı dili** seçiminə uyğun track-i qaytarır (məs. türkcə avtomatik tərcümə altyazısı). Nəticə yenə Azərbaycancaya tərcümə olunur, lakin dəqiqlik üçün YouTube-da videonun orijinal dilində altyazını seçmək daha yaxşıdır. |
| Dublaj "Hazırlanır…" vəziyyətində qalır | Uzun videolarda ilk seqmentlərin səsləndirilməsi 10–20 saniyə çəkə bilər; status sətrində irəliləyiş görünür. |
| Azure xətası | Regionun düzgün yazıldığını (`westeurope`, `eastus` və s.) və açarın Speech xidmətinə aid olduğunu yoxlayın. |

## Məxfilik

Altyazı mətni tərcümə üçün Google Translate-ə və səsləndirmə üçün Microsoft xidmətlərinə göndərilir. Başqa məlumat toplanmır, heç nə bizim serverimizə getmir (belə bir server yoxdur). Hər şey brauzerinizin içində işləyir.

## Texniki quruluş

| Fayl | Vəzifə |
|---|---|
| `manifest.json` | Manifest V3, icazələr (`storage`), host icazələri, content script-lər |
| `injected.js` | Səhifənin MAIN dünyasında (`document_start`): `fetch`/XHR müşahidəsi, transkript cavabının parsingi, transkript düyməsinin idarəsi, metadata |
| `content.js` | İzolə edilmiş dünyada: panel UI, plan qurucusu, tərcümə/səsləndirmə axını, IndexedDB keşi, sinxron pleyer, orijinal səs idarəsi, altyazı qatı, SPA naviqasiyası |
| `panel.css` | Panel və altyazı üslubları (`#vs-panel-root`, `.vs-subtitle`) |
| `background.js` | Servis işçisi: tərcümə (Google → MS fallback), MS mobil imzası + endpoint tokeni, pulsuz/Azure TTS |
| `popup.html/js/css` | Genişlənmə pəncərəsi: parametrlər, status, keşi təmizləmə |
| `icons/` | 16/48/128 px nişanlar |

### Yandex haqqında

Yandex-in oxşar səsləndirmə funksiyası əsasən rus dili üçün nəzərdə tutulub və Azərbaycan dili üçün açıq şəkildə istifadə edilə bilən dublaj təklif etmir; buna görə Voice Studio Azərbaycan dili üçün Microsoft-un `az-AZ` neyral səsləri (Banu/Babek) əsasında qurulub.
