# Fornost GRC — güncel arayüz sözleşmesi

6 Aralık 2026. Bu belge kaynak sürümün kompakt tasarımını tanımlar; canlı revizyon ayrıca doğrulanır. Önceki teslim/araştırma belgelerindeki ölçekler tarihsel kayıttır; yeni ekranlar bu sözleşmeyi kullanır.

## Tipografi ve yoğunluk

Tek font ailesi `var(--font-sans)`; kod/hash için `var(--font-mono)`. Font dış bir CDN'e bağımlı değildir. `html` %100 kalır; boyutlar `rem` ile kullanıcı yazı ölçeğini izler. Aşağıdaki piksel karşılıkları varsayılan 16px kök içindir.

| Rol | Boyut / ağırlık | Satır yüksekliği |
| --- | --- | --- |
| Gövde, tablo hücresi, alan, sekme, buton | 12px / 400–500 | 1.35 |
| Ana sayfa / modal başlığı | 15px / 600 | 1.3 |
| Kart / bölüm başlığı | 13px / 600 | 1.35 |
| KPI değeri | 17px / 600, tabular numerals | 1.2 |
| Yardım / alt açıklama | 11px | 1.35 |
| Tablo alt kodu / navigasyon grubu | 10.5px; grup 700 | 1.35 |
| Breadcrumb / tablo başlığı / rozet | 10px | 1.35 |

- Tek satırlı input/select 32px; sıradan aksiyon en az 28px. Uzun aksiyon metni satıra geçer ve yüksekliği büyür.
- Tablo hücreleri 6px × 10px, KPI iç boşluğu 12px, navigasyon öğeleri dikey 6px.
- Çok satırlı alanlar, dosya seçiciler, checkbox/radio/range ve resize tutamaçları ve diyagram kartları kendi geometrisini korur; bağlantı çizgileri kartın hesaplanan sınırlarıyla hizalanır.
- Ekranlar, portallar, modallar ve çekmeceler aynı sözleşmeye tabidir. PDF/HTML rapor çıktısı kendi sayfa geometrisini ve gömülü Unicode fontunu kullanır.

## Kaynak sahipliği

| Kaynak | Sorumluluk |
| --- | --- |
| `app/globals.css` | Font stack, temel reset ve ortak yapısal stiller |
| `app/compact-typography.css` | Semantik font boyutu, ağırlık ve satır yüksekliği |
| `app/compact-density.css` | Ortak kontrol, tablo, form, navigasyon ve KPI boşlukları |
| `app/workspace-system.css` | Shell, açık/koyu ana palet ve `--ws-*` token'ları |
| `app/personal-appearance.css` | Kullanıcı paleti seçenekleri |
| Modül CSS dosyaları | Modüle özel yerleşim, durum ve responsive davranış |

`globals.css`, tipografi/yoğunluğu ilk cascade layer olarak yükler. Ortak `!important` sözleşmesi native kontrolleri ve portalled içerikleri de kapsar. Modüllere yerel `font`, `font-family`, `font-size`, `font-weight`, `line-height` veya inline karşılıkları eklemeyin; semantik HTML ve mevcut rol seçicilerini kullanın. Pseudo öğelerdeki ikon boyutu ayrı bir görsel ölçüdür. Yeni rol gerekiyorsa tek sözleşmeyi ve tarayıcı ölçümünü birlikte değiştirin.

Tema renkleri için `--ws-bg`, `--ws-surface`, `--ws-surface-2`, `--ws-ink`, `--ws-muted`, `--ws-line`, `--ws-brand` ve semantik durum token'ları kullanılır. Yeni bir ekran için alternatif shell veya ayrı font yığını eklenmez.

## Form ve erişilebilirlik

Görünür etiket, yerelleştirilmiş erişilebilir ad, klavye odağı, Escape ile kapanma ve hatada taslağın korunması gereklidir. Kayıt seçimi mevcut `EntityCombobox` / kanıt sürümü seçicileriyle yapılır. Başarı, boş sonuç, yükleniyor, hata, kısmi veri ve yetki reddi birbirinden ayrılır. Renk tek başına anlam taşımaz.

Tablo yatay kayabilir; sayfanın tamamı taşmamalıdır. Uzun TR/EN başlık ve kayıt adları için container daraltılmalı veya metin kaydırılmalıdır; global yazı boyutu küçültülerek gizlenmemelidir. Bağımsız doğrulama, kaynak kodları ve yetkiler tasarımla değiştirilemez.

## Doğrulama

`npm run check:design` kaynakta ortak tipografi sözleşmesini korur. `scripts/compact-typography-qa.mjs`, 30 navigasyon hedefini TR/EN, açık/koyu, 1440×900 ve 390×844 görünümlerde ölçer; gerçek form/çekmece, dış portal sunum fixture'ları ve %125 kullanıcı metin ölçeğini kapsar. Portal yetkilendirmesi ayrı iş akışı testlerindedir. `scripts/sidebar-theme-qa.mjs` navigasyon hiyerarşisini doğrular. Sonuçlar commit'e bağlı CI artifact'larıdır; bu belge kendi başına test geçtiği iddiası değildir.

Eski ekran/tema denemeleri Git geçmişinde tutulur. Veritabanı migration'ları, kayıt kodu uyumluluğu ve tarihli karar/QA belgeleri tasarım temizliğinde silinmez.

## Enterprise yüzey ve detay anatomisi

| Token | Light | Dark |
| --- | --- | --- |
| Tuval | `#eeeae3` | `#0f1516` |
| Ana yüzey | `#f4f1eb` | `#172021` |
| İkincil yüzey | `#ebe7df` | `#1d292a` |
| Kenarlık | `#dad5cb` | `#2b3a3b` |
| Birincil | `#087169` | `#59d0c5` |
| Birincil üstü metin | `#ffffff` | `#0f1516` |

Ana panel gölgesi Light: `0 1px 2px rgba(19,33,45,.04), 0 12px 32px rgba(19,33,45,.055)`; Dark: `0 1px 2px rgba(0,0,0,.3), 0 18px 44px rgba(0,0,0,.18)`. Dark kicker `#e8782f`.

`RecordDossier` ana içerik + 290px özellikler rayı kullanır. Dar kapsayıcıda içerik önce, özellikler sonra gelir. İştirak etiketi mevcut yetkili kayıt sorgusundan alınır. Yönetim formları en fazla 780px genişler. KPI değerleri 17px, etiketleri 11px, bağlamsal birimleri 10.5px; dolgu 12px, semantik alt çizgi 2px'tir. Renk sinyalleri kayıt durumunu değiştirmez. Bilinmeyen ölçüm başarı olarak sunulmaz.

`enterprise-surface-contract.css` ortak geometriyi, `theme-integrity.css` semantik kontrastı tamamlar; font sahipliği iki compact katmanında kalır. Standalone portallar aynı token katmanlarını yükler. `scripts/enterprise-surface-qa.mjs` gerçek bileşenleri TR/EN, Light/Dark ve 1440×900 / 390×844 kombinasyonlarında ölçer; sentetik belge yanıtları yalnız test tarayıcısındadır. [Teslim ve doğrulama notu](roadmap/enterprise-surface-dossiers.md).
