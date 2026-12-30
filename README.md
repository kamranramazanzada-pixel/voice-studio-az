# Voice Studio AZ — YouTube video və canlı yayımlarını Azərbaycanca səsləndirən Chrome genişlənməsi

**Voice Studio AZ** YouTube-da ingilis dilində və ya başqa dildə olan videoları və **canlı yayımları (YouTube Live)** Azərbaycan dilində səsləndirmək (dublaj) üçün Chrome / Microsoft Edge genişlənməsidir. Əsas istifadə sahələri:

- **mühazirələr və dərslər** (universitet, elmi-populyar, təhsil kanalları),
- **sənədli və bədii filmlər**, **cizgi filmləri**,
- **talkshow və proqramlar**, müsahibələr, icmallar,
- **canlı yayımlar** — xəbər kanalları, canlı mühazirələr, konfranslar, icmalar.

Videoda altyazı varsa (əl ilə yazılmış və ya avtomatik):

1. Altyazı mətnini götürür (YouTube-un öz transkript panelindən və ya altyazı axınından),
2. Azərbaycan dilinə tərcümə edir,
3. Neyral səslə (**Banu** — qadın, **Babek** — kişi) səsləndirir,
4. Səsi video ilə sinxron oxuyur və istəsəniz Azərbaycanca altyazını videonun üzərində göstərir.

**Yenilik v1.2:**

- **Pleyerin içinə yerləşən “pill” panel**: köhnə sağ-aşağı kart əvəzinə video pleyerinin **yuxarı mərkəzində** üzən qara pill (`[status] │ ▶ ✨ CC 🔊 ⋯`). Tam ekran rejimində də görünür və YouTube-un klik/klaviatura qısayolları ilə toqquşmur.
- **Açılan idarəetmə kartı** (`⋯` və ya status sahəsinə kliklə): **Video dublajı** açarı, dil cütü (`mənbə dil › Azərbaycanca`), **Orijinal səsin həcmi** sürgüsü (0–100%), **Altyazılar** açarı və **Dil** seçimi (`Azərbaycanca (AI)` / `Video dili (YouTube CC)`).
- **Tasarım ›** alt menyusu: altyazı ölçüsü (**Kiçik / Orta / Böyük**) və arxa plan (**Şəffaf / Qaranlıq**).
- **Hazırlıq ETA-sı**: pill hazırlıq zamanı `Tərcümə olunur, ~2 dəq qaldı` kimi təxmini qalan vaxtı göstərir.
- **Pop-up pəncərədə** “Orijinal səsin həcmi” sürgüsü əlavə olundu (pleyerdəki sürgü ilə sinxrondur).

**Yenilik v1.1:**

- **Pop-up pəncərə**: genişlənmənin ikonuna basanda açılan pəncərədə **Qadın (Banu) / Kişi (Babek) / Avtomatik** seçimi, **“Videoya görə avtomatik tənzimlə”** açarı, sürət, orijinal səs rejimi, altyazı və mühərrik parametrləri.
- **Avtomatik tənzimləmə**: hər video üçün nitq sürəti videonun danışıq tempinə uyğun hesablanır; səs “Avtomatik” seçilibsə, videonun mətninə görə Banu və ya Babek seçilir.
- **Canlı yayım dəstəyi**: YouTube Live yayımlarında CC altyazıları ekranda göründükcə tərcümə olunur və səsləndirilir.
- **EXE quraşdırıcı**: `VoiceStudioAZ-Setup.exe` genişlənməni Chrome və Edge-ə avtomatik quraşdırır, ikonu panelə bərkidir və yeniləmələri özü qoşur.

> **Vacib şərt (adi videolar üçün):** videoda ən azı bir altyazı track-i olmalıdır (əl ilə yazılmış və ya YouTube-un avtomatik altyazısı). Altyazısı olmayan adi videolar üçün dublaj mümkün deyil — panel "Altyazı tapılmadı" göstərir. Canlı yayımlarda YouTube-un canlı altyazıları (CC) istifadə olunur.

---

## Paylaşım və yükləmə linkləri

- **GitHub repo:** https://github.com/kamranramazanzada-pixel/voice-studio-az
- **Bütün buraxılışlar (Release):** https://github.com/kamranramazanzada-pixel/voice-studio-az/releases/latest
- **EXE quraşdırıcı (tövsiyə olunan):** https://github.com/kamranramazanzada-pixel/voice-studio-az/releases/latest/download/VoiceStudioAZ-Setup.exe
- **Birbaşa ZIP yükləmə (əl ilə quraşdırma üçün):** https://github.com/kamranramazanzada-pixel/voice-studio-az/releases/latest/download/Voice-Studio-AZ-v1.2.0.zip
- **GitHub arxiv ZIP:** https://github.com/kamranramazanzada-pixel/voice-studio-az/archive/refs/heads/main.zip
- **İmzalı CRX (öz-özünə yenilənən paket):** https://kamranramazanzada-pixel.github.io/voice-studio-az/voice-studio-az.crx
- **Yeniləmə manifesit:** https://kamranramazanzada-pixel.github.io/voice-studio-az/update.xml
- **git ilə:** `git clone https://github.com/kamranramazanzada-pixel/voice-studio-az.git`

Linki açan istənilən şəxs proqramı yükləyib aşağıdakı qaydada quraşdıra bilər.

---

## Quraşdırma

### A) EXE ilə avtomatik quraşdırma (tövsiyə olunan)

1. Yuxarıdakı **EXE quraşdırıcı** linkindən `VoiceStudioAZ-Setup.exe` faylını yükləyin.
2. Faylı iki dəfə klikləyin. Windows administrator icazəsi (UAC) soruşacaq → **Bəli**.
3. Proqram avtomatik olaraq Chrome və Microsoft Edge üçün rəsmi genişlənmə siyasətini yazır:
   - genişlənməni GitHub-dakı imzalı CRX-dən avtomatik quraşdırır,
   - ikonu alətlər panelinə **bərkidir** (force_pinned),
   - gələcək yeniləmələri avtomatik qoşur.
4. **Brauzerin bütün pəncərələrini tamamilə bağlayıb yenidən açın** (internet bağlı olsun). Brauzer açılanda genişlənmə avtomatik yüklənəcək və ikonu ünvan sətrinin sağında görünəcək.
5. Əvvəllər `Load unpacked` ilə yüklədiyiniz köhnə nüsxə varsa, `chrome://extensions` səhifəsindən onu silin (iki panel görünməsin).

> Proqramı silmək üçün `VoiceStudioAZ-Setup.exe`-i yenidən açıb **Sil** düyməsini basın (və ya administrator əmri ilə `VoiceStudioAZ-Setup.exe --uninstall`). Brauzeri yenidən başladıqdan sonra genişlənmə avtomatik yüklənməyəcək; artıq quraşdırılmış nüsxəni `chrome://extensions` səhifəsindən əl ilə silə bilərsiniz.

**Necə işləyir?** Windows-da Chrome və Edge yalnız 3 yolla genişlənməni avtomatik qəbul edir: rəsmi mağaza (Chrome Web Store / Edge Add-ons), `Load unpacked` (Tərtibatçı rejimi) və ya administrator siyasəti (registry `HKLM\SOFTWARE\Policies\...\ExtensionSettings`). EXE üçüncü yolu avtomatlaşdırır. Mağaza olmadığı üçün ilk quraşdırma üçün kompüterdə administrator icazəsi və internet lazımdır.

### B) Əl ilə quraşdırma (administrator olmadan)

**Yükləmə:** yuxarıdakı **Birbaşa ZIP yükləmə** linkindən `Voice-Studio-AZ-v1.2.0.zip` faylını endirin və bir qovluğa açın. İçində `Voice Studio AZ` qovluğu olacaq.

1. Chrome-da ünvan sətrinə `chrome://extensions` yazın və Enter basın.
2. Sağ yuxarıda **Developer mode** (Tərtibatçı rejimi) açarını yandırın.
3. Sol yuxarıda **Load unpacked** (Paketsiz genişlənməni yüklə) düyməsini basın.
4. İçində `manifest.json` olan `Voice Studio AZ` qovluğunu seçin.
5. Siyahıda **Voice Studio AZ — YouTube Azərbaycanca dublaj** görünəcək. Alətlər panelindəki 🧩 (puzzle) ikonuna basıb **Voice Studio AZ** yanındakı **pin** işarəsinə basın — ikon panelinizdə daimi görünəcək.

> Edge (Chromium) da dəstəklənir: `edge://extensions` → Developer mode → Load unpacked.
>
> Yeniləmə: `git pull` və ya yeni ZIP-i açıb faylları əvəz edin, sonra `chrome://extensions` səhifəsindəki **Reload** düyməsini basın və YouTube vərəqini yeniləyin (F5).

---

## İstifadə

1. YouTube-da istənilən videonu və ya **canlı yayımı** açın (`youtube.com/watch?v=...`).
2. Səhifə tam yüklənəndə pleyerin **yuxarı mərkəzində** üzən **pill** panel görünəcək:
   `[status ⌄] │ ▶ ✨ CC 🔊 ⋯`. Panel bir neçə saniyə ərzində "Video yoxlanılır…" → "Hazır" vəziyyətinə keçir.
3. Soldakı **▶** düyməsini (və ya açılan kartdakı **Video dublajı** açarını) basın:
   - **Adi video:** "Altyazılar hazırlanır…" → "Tərcümə olunur, ~2 dəq qaldı" → "Səsləndirmə hazırlanır…" → "İşləyir". İndi videonu oynadın — səs video ilə birlikdə gedəcək.
   - **Canlı yayım:** panel "Canlı yayım" göstərir, ▶ düyməsi **Canlı dublajı başlat** olur. Basdıqdan sonra pill "Canlı dublaj işləyir · N sətir" göstərir və YouTube-un CC altyazıları ekranda göründükcə tərcümə olunub səsləndirilir. Altyazı görünmürsə, genişlənmə YouTube-un CC düyməsini avtomatik yandırmağa çalışır.
4. Dayandırmaq üçün həmin **■** düyməsini (**Dublajı dayandır**) və ya kartdakı açarı yenidən basın. Orijinal səs və altyazı əvvəlki vəziyyətinə qayıdır.

**Pill-dəki ikonlar (soldan sağa):** **▶/■** dublajı başlat/dayandır · **✨** avtomatik tənzimləmə (`autoTune`) · **CC** altyazıları göstər/gizlət · **🔊** orijinal səsi söndür/aç (`mute` ↔ əvvəlki rejim) · **⋯** idarəetmə kartını aç/bağla. Status sahəsinə (mətn + `⌄`) klik də kartı açır; `Esc` və ya kənara klik kartı bağlayır.

**Açılan kart:**

- **Video dublajı** — açar; dublajı başladır/dayandırır (hazırlıq zamanı da söndürmək olar).
- **Dil cütü** — `mənbə dil › Azərbaycanca` (hədəf dil həmişə Azərbaycancadır).
- **Orijinal səsin həcmi: %N** — sürgü (0–100%); yalnız «Azaldılmış» rejimində tətbiq olunur (bax: aşağıdakı cədvəl).
- **Altyazılar** — açar + **Dil** seçimi: `Azərbaycanca (AI)` (genişlənmənin öz altyazısı) və ya `Video dili (YouTube CC)` (YouTube-un öz altyazısı; genişlənmə onu avtomatik yandırır).
- **Tasarım ›** — sağa açılan alt menyu: **Ölçü** (Kiçik / Orta / Böyük) və **Arxa plan** (Şəffaf / Qaranlıq).
- Alt sətirdə cari mərhələnin qısa təlimatı/xətası (`#vs-hint`) göstərilir.

Bütün bu parametrlər `chrome.storage.sync`-də saxlanılır və pop-up pəncərəsi ilə sinxron işləyir.

### Pop-up pəncərə (alətlər panelindəki ikon)

Genişlənmənin ikonuna basanda yuxarıdan açılan pəncərədə:

- **Səs**: üç böyük düymə — **Qadın (Banu)**, **Kişi (Babek)**, **Avtomatik (video üzrə)**.
- **Videoya görə avtomatik tənzimlə** (açar, default: yandırıq):
  - nitq sürətini videonun danışıq tempinə uyğun hesablayır (təxminən −15% … +25%),
  - səs "Avtomatik" seçilibsə, videonun başlığı və mətninə görə Banu və ya Babek seçir.
  - Açar söndürüldükdə aşağıdaki **Sürət** seçimi (-20% … +30%) əl ilə işləyir.
- **Orijinal səs**: azaldılmış / səssiz / ağıllı / qarışıq.
- **Orijinal səsin həcmi**: «Azaldılmış» rejimində orijinal səsin səviyyəsi (0–100%, default 12%); pleyerdəki kartın sürgüsü ilə eyni dəyəri paylaşır.
- **AZ altyazıları göstər**: videonun üzərində Azərbaycanca altyazı (altyazı ölçüsü, arxa planı və dili pleyerdəki kartdan idarə olunur).
- **Mühərrik**: pulsuz Microsoft neyral və ya Azure (öz açarınızla).
- **Canlı yayım** kartı: YouTube Live dəstəyi haqqında qısa məlumat.
- **Status** sətri: aktiv YouTube vərəqində dublajın vəziyyəti (canlı yayımda neçə sətir işləndiyi də göstərilir).
- **Keşi təmizlə**: yadda saxlanmış səsləri və tərcümələri silir.

Dəyişikliklər dərhal bütün YouTube vərəqlərinə tətbiq olunur. Dublaj işləyərkən səsi, avtomatik rejimi və ya mühərriki dəyişsəniz, dublaj avtomatik yenidən başlayır.

### Avtomatik tənzimləmə necə işləyir?

- **Sürət**: hər seqment üçün tərcümə olunmuş mətnin təxmini oxunma müddəti orijinal altyazı pəncərəsinin uzunluğu ilə müqayisə olunur; median nisbət 5%-lik addımlarla sürətə çevrilir. Səs nitqi bu sürətlə sintez olunur, əlavə olaraq pleyer çox uzun seqmentləri 1.5×-ə qədər sürətləndirə bilər.
- **Səs**: video başlığındakı və ilk seqmentlərdəki sözlərə (məs. *woman, girl, she, xanım, qadın* / *man, boy, he, kişi, oğlan*) baxılır; qadın sözləri çoxdursa **Banu**, kişi sözləri çoxdursa **Babek**, bərabərdirsə **Banu** seçilir. Bu, sadə deterministik evristikadır — süni intellekt modeli deyil; istənilən vaxt əl ilə Qadın/Kişi seçə bilərsiniz.
- **Canlı yayımda**: ilk sətirlərdən sonra səsin müddəti altyazının ekranda qalma müddəti ilə müqayisə olunur və sürət buna uyğun dəyişir (−15% … +30%).

> Qeyd: GPT, Gemini və ya Claude-un səs/danışıq bazaları ictimai deyil və onlara çıxış yoxdur; səsi **Microsoft-un `az-AZ` neyral səsləri (Banu / Babek)** yaradır. Mətnin təmiz oxunması üçün səsləndirmədən əvvəl `[Music]`, `(applause)`, ♪ kimi qeydlər silinir, `& % € $ ₼ №` kimi işarələr sözlə oxunur, təkrar durğu işarələri sadələşdirilir.

### Canlı yayım (YouTube Live) necə işləyir?

- Canlı yayım avtomatik tanınır (YouTube Live nişanı, pleyerin `ytp-live` vəziyyəti və ya `video.duration === Infinity`).
- Canlı yayımda tam transkript əvvəlcədən olmur; genişlənmə YouTube pleyerində göstərilən **CC altyazı pəncərələrini** hər 250 ms-dən bir oxuyur.
- Hər tamamlanmış altyazı sətri dərhal tərcümə olunur və neyral səslə növbə ilə oxunur; yeni sətir gələndə köhnə səs kəsilmir, növbə gözlənilir. Yayımda geriyə sarma/irəli çəkmə zamanı köhnə növbə təmizlənir.
- Canlı autoatlyazılarda təkrarlanan sözlər (sürüşən pəncərə) ağıllı şəkildə çıxarılır — eyni cümlə iki dəfə oxunmur.
- **Tələb:** yayımda YouTube-un canlı altyazıları (CC) mövcud olmalıdır. Genişlənmə CC-ni avtomatik yandırmağa çalışır; əgər yayımda ümumiyyətlə altyazı yoxdursa, dublaj mümkün deyil (panel "canlı altyazı gözlənilir…" göstərir).
- Canlı yayımda səsin gecikməsi bir neçə saniyə ola bilər (YouTube altyazısı + tərcümə + səs sintezi) — bu normaldır. Orijinal səs "Azaldılmış" rejimində ~12%-ə qədər azaldılır.

### Orijinal səs rejimləri

| Rejim | Nə edir |
|---|---|
| **Azaldılmış (tövsiyə)** | Orijinal səsi **Orijinal səsin həcmi** sürgüsündə göstərilən faizə qədər azaldır (default 12%), dublaj onun üstündə aydın eşidilir. |
| **Səssiz** | Orijinal səsi tamamilə söndürür. |
| **Ağıllı** | Orijinal səs yalnız danışıq seqmentləri (və ya canlı səs) zamanı söndürülür, aralarda normal qalır. |
| **Qarışıq** | Orijinal səsə toxunmur (ikisi birlikdə eşidilir). |

> "Azaldılmış" rejimində sürgünü **0%**-ə çəksəniz orijinal səs tamamilə susur (rejimi dəyişmədən), **100%**-də isə tam səviyyədə qalır. Sürgü yalnız bu rejimdə işləyir; «Səssiz», «Ağıllı» və «Qarışıq» rejimlərində pop-up-dakı sürgü söndürülür. Panel işləyərkən YouTube-un öz səs sürgüsü ilə həcmi dəyişsəniz belə, genişlənmə əsas səviyyəni düzgün hesablayır; 0% zamanı əsas səviyyə dəyişmir.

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

- **Altyazı (adi video)**: YouTube-un transkript paneli (`/youtubei/v1/get_panel`) şəbəkə cavabından oxunur — genişlənmə YouTube-un öz düyməsini "klikləyir", cavabı tutur və paneli bağlayır. Alternativ olaraq pleyerin altyazı axını (`/api/timedtext`) da tutulur. Transkript cəmi ~1 saniyə dəqiqliklə vaxt damğaları verir; uzun cümlələr hissələrə bölünür və vaxt pəncərəsi mətn uzunluğuna görə paylanır.
- **Altyazı (canlı yayım)**: pleyerdə göstərilən CC altyazı pəncərələri (`.ytp-caption-segment`) DOM-dan oxunur.
- **Tərcümə**: əvvəlcə Google Translate (`translate.googleapis.com`, `gtx` axını, sətirlər toplu şəkildə, 3 paralel sorğu), alınmasa Microsoft Translator (`api.cognitive.microsofttranslator.com`, imzalı). Hər ikisi pulsuz, açarsız xidmətlərdir.
- Musiqi/`[Music]`/♪ kimi nitq olmayan seqmentlər atlanır.

## Keş

- Tərcümə olunmuş plan hər video üçün `IndexedDB`-də (`voice-studio-db` → `plans`) saxlanılır — eyni videonu ikinci dəfə açanda tərcümə təkrar edilmir.
- Səsləndirilmiş audio parçaları mətn + səs + sürət + mühərrikə görə (`audio` anbarı) saxlanılır — təkrar səsləndirmə ani olur. Canlı yayım sətirləri IndexedDB-yə yazılmır (yalnız yaddaşda saxlanılır).
- Servis işçisində əlavə kiçik yaddaş keşi var.
- Genişlənmə pəncərəsindən **Keşi təmizlə** ilə hər şeyi silə bilərsiniz.

## Problemlərin həlli

| Əlamət | Səbəb / həll |
|---|---|
| Panel (pill) görünmür | Genişlənməni yüklədikdən sonra YouTube vərəqini yeniləyin (F5). Pleyerin yuxarı mərkəzində görünür; yalnız `youtube.com/watch` səhifələrində işləyir. Mini-pleyer pəncərəsində mətn qısalır. |
| Açılan kartda `Tasarım ›` alt menyusu ekrandan çıxır | Alt menyu yer varsa sağa, yer olmadıqda avtomatik sola və ya kartın içinə açılır. |
| Altyazı `Video dili (YouTube CC)` seçilib, amma görünmür | YouTube-un öz CC düyməsini yandırın; genişlənmə onu avtomatik yandırmağa çalışır. Canlı yayımda bu seçim yalnız bizim Azərbaycanca altyazı qatını gizlədir. |
| `popup.html`-i iki dəfə klikləyəndə adi səhifə kimi açılır | Bu, genişlənmənin pop-up pəncərəsidir; onu fayl kimi deyil, alətlər panelindəki **Voice Studio AZ** ikonuna basaraq açmaq lazımdır. |
| EXE-dən sonra genişlənmə görünmür | Brauzerin **bütün** pəncərələrini bağlayıb yenidən açın və internetin olduğuna əmin olun. `chrome://policy` səhifəsində `ExtensionSettings` siyasətinin göründüyünü yoxlaya bilərsiniz. |
| İki dənə Voice Studio paneli görünür | Köhnə `Load unpacked` nüsxəsini `chrome://extensions` səhifəsindən silin (EXE ilə quraşdırılan nüsxə qalmalıdır). |
| "Altyazı tapılmadı" / "Bu videoda altyazı yoxdur" | Adi videonun nə əl ilə, nə də avtomatik altyazısı var. Başqa video yoxlayın. Bəzən səhifə hələ tam yüklənmədiyi üçün panel bir neçə saniyə "Video yoxlanılır…" göstərir. |
| "Altyazı paneli cavab vermədi" | YouTube transkript pəncərəsi açılmadı (şəbəkə ləngliyi, reklam və ya YouTube dəyişikliyi). Yenidən cəhd edin və ya səhifəni yeniləyin. |
| Canlı yayımda "canlı altyazı gözlənilir…" qalır | Yayımda YouTube CC altyazıları yoxdur və ya söndürülüb. Pleyerdəki **CC (Subtitles)** düyməsini yandırın; əgər yayımda ümumiyyətlə altyazı yoxdursa, dublaj mümkün deyil. |
| Canlı yayımda səs bir neçə saniyə gecikir | Bu normaldır: YouTube altyazısı + tərcümə + səs sintezi vaxt tələb edir. Səs növbə ilə oxunur ki, cümlələr kəsilməsin. |
| "Səsləndirmə xidməti cavab vermədi" / Microsoft xətası | Pulsuz mühərrikin mobil axını dəyişmiş ola bilər. Pəncərədən **Azure** mühərrikini seçin və açarınızı daxil edin. |
| Səs gəlmir, amma status "İşləyir" | Chrome səhifədə ilk klikədək səsi bloklaya bilər — panel xəbərdarlıq göstərir; videonun üzərinə bir dəfə klikləyin. Həmçinin vərəqin səsi susdurulmadığına əmin olun. |
| Səs videodan qabaq/qayığı gedir | Avtomatik tənzimləmə sürəti uyğunlaşdırır; əlavə olaraq pleyer seqmenti 1.5×-ə qədər sürətləndirə bilər. Çox danışıq olan hissələrdə tam sinxron mümkün olmaya bilər. |
| Altyazı dili videonun dilindən fərqlidir | YouTube transkripti hesabın/brauzerin **altyazı dili** seçiminə uyğun track-i qaytarır (məs. türkcə avtomatik tərcümə altyazısı). Nəticə yenə Azərbaycancaya tərcümə olunur, lakin dəqiqlik üçün YouTube-da videonun orijinal dilində altyazını seçmək daha yaxşıdır. |
| Dublaj "Hazırlanır…" vəziyyətində qalır | Uzun videolarda ilk seqmentlərin səsləndirilməsi 10–20 saniyə çəkə bilər; status sətrində irəliləyiş görünür. |
| Azure xətası | Regionun düzgün yazıldığını (`westeurope`, `eastus` və s.) və açarın Speech xidmətinə aid olduğunu yoxlayın. |

## Məxfilik

Altyazı mətni tərcümə üçün Google Translate-ə və səsləndirmə üçün Microsoft xidmətlərinə göndərilir. Başqa məlumat toplanmır, heç nə bizim serverimizə getmir (belə bir server yoxdur). Hər şey brauzerinizin içində işləyir. Quraşdırıcı yalnız Chrome/Edge siyasət açarını yazır; başqa sistem dəyişikliyi etmir.

## Texniki quruluş

| Fayl | Vəzifə |
|---|---|
| `manifest.json` | Manifest V3, icazələr (`storage`), host icazələri, content script-lər |
| `injected.js` | Səhifənin MAIN dünyasında (`document_start`): `fetch`/XHR müşahidəsi, transkript cavabının parsingi, transkript düyməsinin idarəsi, metadata, canlı yayım aşkarlanması, CC yandırılması |
| `content.js` | İzolə edilmiş dünyada: panel UI, plan qurucusu, avtomatik tənzimləmə, tərcümə/səsləndirmə axını, IndexedDB keşi, sinxron pleyer, canlı altyazı dublajı, orijinal səs idarəsi, altyazı qatı, SPA naviqasiyası |
| `panel.css` | Pleyerdəki “pill” panel, açılan kart, `Tasarım` alt menyusu və altyazı üslubları (`#vs-panel-root`, `.vs-subtitle`, `.vs-size-s/m/l`, `.vs-bg-clear`) |
| `background.js` | Servis işçisi: tərcümə (Google → MS fallback), MS mobil imzası + endpoint tokeni, pulsuz/Azure TTS |
| `popup.html/js/css` | Genişlənmə pop-up pəncərəsi: Qadın/Kişi/Avtomatik səs, avtomatik tənzimləmə, sürət, orijinal səs rejimi və həcmi, mühərrik, status, keşi təmizləmə |
| `icons/` | 16/48/128 px nişanlar |
| `installer/` | `VoiceStudioSetup.cs`, `build_setup.ps1` (EXE quraşdırıcı), `build_crx.ps1` (CRX3 + update.xml), `app.manifest` |
| `docs/` | GitHub Pages üçün `update.xml`, imzalı `voice-studio-az.crx` və `.nojekyll` |

### Yandex haqqında

Yandex-in oxşar səsləndirmə funksiyası əsasən rus dili üçün nəzərdə tutulub və Azərbaycan dili üçün açıq şəkildə istifadə edilə bilən dublaj təklif etmir; buna görə Voice Studio Azərbaycan dili üçün Microsoft-un `az-AZ` neyral səsləri (Banu/Babek) əsasında qurulub.
