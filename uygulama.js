// Eski TV tarayıcısı için yalnızca ES5 kullanıldı.
(function () {
  'use strict';

  var ARA_MS = 2 * 60 * 1000;          // Namaz vakti girince yayının duracağı süre
  var TR_FARK = 3 * 60 * 60 * 1000;    // Türkiye saati her zaman UTC+3
  var TAKILMA_MS = 20000;              // Yayın bu kadar ilerlemezse yeniden bağlan
  var VAKIT_ADLARI = ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'];
  // İmsakla sabah namazının vakti girer; güneş doğuşu namaz vakti değildir.
  var NAMAZ_ADLARI = ['Sabah', null, 'Öğle', 'İkindi', 'Akşam', 'Yatsı'];
  var YONELME = ['İmsağa', 'Güneşin doğuşuna', 'Öğleye', 'İkindiye', 'Akşama', 'Yatsıya'];
  var AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  var GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  var TUS = { SOL: 37, YUKARI: 38, SAG: 39, ASAGI: 40, TAMAM: 13, DUR: 413 };
  var GERI = [8, 27, 461, 10009];      // Markaya göre değişen Geri tuşu kodları

  function el(id) { return document.getElementById(id); }
  function yaz(oge, metin) { if (oge.textContent !== metin) { oge.textContent = metin; } }
  function iki(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- Saat ---------- */

  var saatFarki = 0;   // TV'nin saati yanlışsa sunucu saatine göre düzeltilir

  function simdi() { return new Date().getTime() + saatFarki; }

  // Denemek için: ?saat=2026-12-30T12:34:50 (Türkiye saati)
  var denemeSaati = /[?&]saat=([^&]+)/.exec(location.search);
  if (denemeSaati) {
    var denemeMs = Date.parse(decodeURIComponent(denemeSaati[1]) + 'Z');
    if (!isNaN(denemeMs)) { saatFarki = denemeMs - TR_FARK - new Date().getTime(); }
    else { denemeSaati = null; }
  }

  function saatiDuzelt() {
    if (denemeSaati) { return; }
    var istek = new XMLHttpRequest();
    var basla = new Date().getTime();
    istek.open('HEAD', 'index.html?t=' + basla, true);
    istek.onload = function () {
      var sunucu = Date.parse(istek.getResponseHeader('Date'));
      var bitis = new Date().getTime();
      if (!isNaN(sunucu) && bitis - basla < 5000) {
        var fark = sunucu + 500 - (basla + bitis) / 2;
        saatFarki = Math.abs(fark) > 2000 ? fark : 0;
      }
    };
    istek.send();
  }

  /* ---------- Namaz vakitleri ---------- */

  function trGun(ms) { return new Date(ms + TR_FARK); }
  function gunAnahtari(ms) {
    var d = trGun(ms);
    return d.getUTCFullYear() + '-' + iki(d.getUTCMonth() + 1) + '-' + iki(d.getUTCDate());
  }

  function gununVakitleri(ms) {
    var satir = window.VAKITLER[gunAnahtari(ms)];
    if (!satir) { return []; }
    var d = trGun(ms);
    var geceYarisi = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TR_FARK;
    return satir.map(function (hhmm, i) {
      var p = hhmm.split(':');
      return { sira: i, yazi: hhmm, ms: geceYarisi + (Number(p[0]) * 60 + Number(p[1])) * 60000 };
    });
  }

  // Dün, bugün ve yarının vakitlerinden şu anki durumu çıkarır.
  function vakitDurumu(ms) {
    var GUN = 24 * 60 * 60 * 1000;
    var hepsi = gununVakitleri(ms - GUN).concat(gununVakitleri(ms), gununVakitleri(ms + GUN));
    var sonuc = { onceki: null, sonraki: null, ara: null };
    hepsi.forEach(function (v) {
      if (v.ms <= ms) {
        sonuc.onceki = v;
        if (NAMAZ_ADLARI[v.sira] && ms < v.ms + ARA_MS) { sonuc.ara = v; }
      } else if (!sonuc.sonraki) {
        sonuc.sonraki = v;
      }
    });
    return sonuc;
  }

  function sureYazisi(ms) {
    var dk = Math.ceil(ms / 60000);
    var saat = Math.floor(dk / 60);
    dk = dk % 60;
    if (!saat) { return dk + ' dakika'; }
    return saat + ' saat' + (dk ? ' ' + dk + ' dakika' : '');
  }

  /* ---------- Yayın ---------- */

  var yayinlar = window.YAYINLAR;
  var sahne = el('sahne');
  var secili = 0;
  var calan = -1;
  var adresNo = 0;
  var durum = 'bos';        // bos, baglaniyor, oynuyor, sorun
  var arada = false;
  var tamEkran = false;
  var vakitNo = 5;          // Gökyüzünün rengi: 0 imsak ... 5 yatsı
  var oynatici = null;      // audio, video ya da iframe
  var hls = null;
  var hlsKitaplikla = false;
  var ytCevap = false;      // YouTube oynatıcısından ses çıktı mı
  var bekleyen = null;      // yeniden bağlanma zamanlayıcısı
  var sonKonum = -1, sonIlerleme = 0, denemeSayisi = 0;

  function oynaticiyiKaldir() {
    clearTimeout(bekleyen);
    bekleyen = null;
    if (hls) { hls.destroy(); hls = null; }
    if (oynatici) {
      if (oynatici.pause) {
        oynatici.pause();
        oynatici.removeAttribute('src');
        oynatici.load();
      }
      oynatici.parentNode.removeChild(oynatici);
      oynatici = null;
    }
  }

  function baglan() {
    oynaticiyiKaldir();
    var yayin = yayinlar[calan];
    var adres = yayin.adresler[adresNo % yayin.adresler.length];
    durum = 'baglaniyor';
    sonKonum = -1;
    sonIlerleme = new Date().getTime();

    if (adres.tur === 'youtube') { youtubeAc(adres.url); ciz(); return; }

    var bu = document.createElement(yayin.goruntulu ? 'video' : 'audio');
    oynatici = bu;
    bu.autoplay = true;
    bu.addEventListener('error', function () {
      if (oynatici !== bu) { return; }
      // TV .m3u8 açabildiğini söyleyip açamadıysa sonraki denemede kitaplık kullanılır.
      if (adres.tur === 'hls' && !hls && !hlsKitaplikla) { hlsKitaplikla = true; baglan(); return; }
      yenidenBaglan();
    }, false);
    bu.addEventListener('ended', function () { if (oynatici === bu) { yenidenBaglan(); } }, false);
    el('ekran').appendChild(bu);

    if (adres.tur === 'hls' && (hlsKitaplikla || !bu.canPlayType('application/vnd.apple.mpegurl'))) {
      hlsIleOynat(bu, adres.url);
    } else {
      bu.src = adres.url;
      oynat(bu);
    }
    ciz();
  }

  function youtubeAc(url) {
    var cerceve = document.createElement('iframe');
    oynatici = cerceve;
    ytCevap = false;
    cerceve.setAttribute('allow', 'autoplay; encrypted-media');
    cerceve.src = url + (url.indexOf('?') < 0 ? '?' : '&') +
      'autoplay=1&controls=0&playsinline=1&rel=0&enablejsapi=1&origin=' + encodeURIComponent(location.origin);
    el('ekran').appendChild(cerceve);
  }

  function ytGonder(cerceve, mesaj) {
    if (cerceve.contentWindow) { cerceve.contentWindow.postMessage(JSON.stringify(mesaj), 'https://www.youtube.com'); }
  }

  window.addEventListener('message', function (e) {
    if (e.origin !== 'https://www.youtube.com' || !oynatici || e.source !== oynatici.contentWindow) { return; }
    var m;
    try { m = JSON.parse(e.data); } catch (hata) { return; }
    ytCevap = true;
    if (m.event === 'onError') { yenidenBaglan(); }
    else if (m.info && m.info.playerState === 1 && durum !== 'oynuyor') { durum = 'oynuyor'; denemeSayisi = 0; ciz(); }
    else if (m.info && m.info.playerState === 0) { yenidenBaglan(); }
  }, false);

  function oynat(oge) {
    var soz = oge.play();
    if (soz && soz['catch']) { soz['catch'](function () { /* hata olayı ya da takılma denetimi ilgilenir */ }); }
  }

  function hlsIleOynat(oge, url) {
    hlsYukle(function (Hls) {
      if (oynatici !== oge) { return; }
      if (!Hls || !Hls.isSupported()) { yenidenBaglan(); return; }
      hls = new Hls({ capLevelToPlayerSize: true });
      hls.on(Hls.Events.ERROR, function (olay, veri) { if (veri.fatal && oynatici === oge) { yenidenBaglan(); } });
      hls.loadSource(url);
      hls.attachMedia(oge);
      oynat(oge);
    });
  }

  // HLS'yi kendisi açamayan tarayıcılar için kitaplık yalnızca gerekince yüklenir.
  function hlsYukle(tamam) {
    if (window.Hls) { tamam(window.Hls); return; }
    var s = document.createElement('script');
    s.src = window.HLS_KITAPLIGI;
    s.onload = function () { tamam(window.Hls); };
    s.onerror = function () { tamam(null); };
    document.body.appendChild(s);
  }

  function yenidenBaglan() {
    if (calan < 0 || arada || bekleyen) { return; }
    denemeSayisi++;
    adresNo++;
    durum = denemeSayisi >= yayinlar[calan].adresler.length ? 'sorun' : 'baglaniyor';
    var beklenecek = Math.min(3000 * denemeSayisi, 15000);
    oynaticiyiKaldir();
    bekleyen = setTimeout(function () { bekleyen = null; baglan(); }, beklenecek);
    ciz();
  }

  function ac(i) {
    secili = i;
    calan = i;
    adresNo = 0;
    denemeSayisi = 0;
    tamEkran = !!yayinlar[i].goruntulu;   // Görüntülü yayın doğrudan tam ekran açılır
    baglan();
  }

  function durdur() {
    oynaticiyiKaldir();
    calan = -1;
    durum = 'bos';
    tamEkran = false;
    ciz();
  }

  // Yayın gerçekten ilerliyor mu? İlerlemiyorsa yeniden bağlanır.
  function yayiniDenetle() {
    if (calan < 0 || arada || !oynatici) { return; }
    var an = new Date().getTime();
    if (!oynatici.pause) {
      // Oynatıcı hazır olana kadar durumunu bildirmesini iste.
      if (!ytCevap) {
        ytGonder(oynatici, { event: 'listening', id: 1 });
        ytGonder(oynatici, { event: 'command', func: 'addEventListener', args: ['onError'] });
        if (an - sonIlerleme > 2 * TAKILMA_MS) { yenidenBaglan(); }
      }
      return;
    }
    if (oynatici.currentTime !== sonKonum) {
      if (sonKonum >= 0 && durum !== 'oynuyor') { durum = 'oynuyor'; denemeSayisi = 0; }
      sonKonum = oynatici.currentTime;
      sonIlerleme = an;
    } else if (an - sonIlerleme > TAKILMA_MS) {
      yenidenBaglan();
    }
  }

  /* ---------- Ekran ---------- */

  // Logosu olmayan kanalda logo yerine adı yazılır.
  function logoOgesi(yayin) {
    var d = document.createElement('div');
    d.className = 'logo';
    if (yayin.logo) { d.style.backgroundImage = 'url(' + yayin.logo + ')'; }
    else { d.className += ' yazili'; d.textContent = yayin.kisaAd || yayin.ad; }
    return d;
  }

  var kutular = yayinlar.map(function (yayin, i) {
    var li = document.createElement('li');
    var isim = document.createElement('div');
    isim.className = 'isim';
    isim.innerHTML = '<span class="cubuklar"><i></i><i></i><i></i><i></i></span>';
    isim.appendChild(document.createTextNode(yayin.ad));
    if (yayin.zemin) { li.style.background = yayin.zemin; }
    li.appendChild(logoOgesi(yayin));
    li.appendChild(isim);
    li.addEventListener('click', function () { secili = i; tamam(); }, false);
    el('liste').appendChild(li);
    return li;
  });

  var hucreler = VAKIT_ADLARI.map(function (ad) {
    var li = document.createElement('li');
    var b = document.createElement('b');
    li.appendChild(document.createTextNode(ad));
    li.appendChild(b);
    el('vakitler').appendChild(li);
    return { li: li, b: b };
  });

  function durumYazisi() {
    var yayin = yayinlar[calan];
    if (!yayin) { return 'Sağ ve sol tuşlarıyla seçin, OK ile açın.'; }
    if (durum === 'baglaniyor') { return 'Bağlanıyor'; }
    if (durum === 'sorun') { return 'Yayına ulaşılamıyor. Yeniden deneniyor.'; }
    return yayin.goruntulu ? 'Tam ekran için OK tuşuna basın.' : 'Çalıyor. Durdurmak için OK tuşuna basın.';
  }

  var logodaki = -1;

  function ciz() {
    var yayin = yayinlar[calan];
    kutular.forEach(function (li, i) {
      li.className = (i === secili ? 'secili ' : '') + (i === calan ? 'calan' : '');
    });
    sahne.className = 'v' + vakitNo + ' ' + (yayin ? 'acikVar ' : '') + (yayin && yayin.goruntulu ? 'goruntulu ' : '') +
      (durum === 'oynuyor' ? 'oynuyor ' : '') +
      (tamEkran ? 'tamEkran ' : '') +
      (arada ? 'arada' : '');
    yaz(el('ad'), yayin ? yayin.ad : 'Bir yayın seçin');
    yaz(el('durumYazi'), durumYazisi());
    if (logodaki !== calan) {
      logodaki = calan;
      el('logo').innerHTML = '';
      el('logo').style.background = yayin && yayin.zemin || '';
      if (yayin) { el('logo').appendChild(logoOgesi(yayin)); }
    }
  }

  function saniyede() {
    var ms = simdi();
    var d = trGun(ms);
    var v = vakitDurumu(ms);
    var bugun = gununVakitleri(ms);

    yaz(el('saat'), iki(d.getUTCHours()) + ':' + iki(d.getUTCMinutes()));
    yaz(el('tarih'), 'Ardeşen, ' + d.getUTCDate() + ' ' + AYLAR[d.getUTCMonth()] + ' ' + GUNLER[d.getUTCDay()]);
    yaz(el('kalan'), v.sonraki ? YONELME[v.sonraki.sira] + ' ' + sureYazisi(v.sonraki.ms - ms) + ' var' :
      'Bu tarihin namaz vakitleri programda yok. Programın güncellenmesi gerekiyor.');

    // Gece yarısından imsağa kadar şerit boştur; gün imsakla başlar.
    var dolu = 0;
    if (v.onceki && v.sonraki && bugun.length && v.onceki.ms >= bugun[0].ms) {
      dolu = (v.onceki.sira + (ms - v.onceki.ms) / (v.sonraki.ms - v.onceki.ms)) / 6;
    }
    el('gecen').style.width = (dolu * 100).toFixed(2) + '%';
    hucreler.forEach(function (h, i) {
      yaz(h.b, bugun[i] ? bugun[i].yazi : '');
      h.li.className = v.onceki && v.onceki.sira === i ? 'simdi' : '';
    });

    vakitNo = v.onceki ? v.onceki.sira : 5;
    gunesiYerlestir(bugun, ms);

    if (v.ara) {
      var sn = Math.ceil((v.ara.ms + ARA_MS - ms) / 1000);
      yaz(el('araAd'), NAMAZ_ADLARI[v.ara.sira] + ' namazı vakti');
      yaz(el('araSure'), Math.floor(sn / 60) + ':' + iki(sn % 60));
      yaz(el('araNot'), calan >= 0 ? 'Yayın bu süre sonunda kendiliğinden devam eder.' : '');
    }
    if (!!v.ara !== arada) {
      arada = !!v.ara;
      if (arada) { oynaticiyiKaldir(); }
      else if (calan >= 0) { adresNo = 0; denemeSayisi = 0; baglan(); }
    }
    yayiniDenetle();
    ciz();
  }

  // Güneş doğuştan akşama kadar dağların üstünde soldan sağa ilerler.
  function gunesiYerlestir(bugun, ms) {
    if (!bugun.length) { return; }
    var oran = (ms - bugun[1].ms) / (bugun[4].ms - bugun[1].ms);
    if (oran < 0 || oran > 1) { return; }
    el('gunes').style.left = Math.round(500 + 520 * oran) + 'px';
    el('gunes').style.top = Math.round(210 - 150 * Math.sin(Math.PI * oran)) + 'px';
  }

  function sigdir() {
    var oran = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    sahne.style.transform = 'translate(' + Math.round((window.innerWidth - 1280 * oran) / 2) + 'px,' +
      Math.round((window.innerHeight - 720 * oran) / 2) + 'px) scale(' + oran + ')';
  }

  /* ---------- Kumanda ---------- */

  function tamam() {
    if (arada) { return; }
    if (secili !== calan) { ac(secili); return; }
    if (yayinlar[calan].goruntulu) { tamEkran = !tamEkran; ciz(); }
    else { durdur(); }
  }

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode || e.which;
    var geri = GERI.indexOf(k) >= 0;
    var rakam = k >= 96 && k <= 105 ? k - 96 : k - 48;
    var isledi = true;

    if (geri) {
      // Tam ekrandayken Geri yalnızca küçültür; diğer durumda TV'ye bırakılır.
      if (tamEkran) { tamEkran = false; } else { isledi = false; }
    } else if (arada) {
      isledi = k === TUS.TAMAM || (k >= TUS.SOL && k <= TUS.ASAGI);
    } else if (k === TUS.TAMAM) {
      tamam();
    } else if (k === TUS.SOL || k === TUS.SAG) {
      if (!tamEkran) { secili = (secili + (k === TUS.SAG ? 1 : yayinlar.length - 1)) % yayinlar.length; }
    } else if (k === TUS.DUR) {
      if (calan >= 0) { durdur(); }
    } else if (rakam >= 1 && rakam <= yayinlar.length) {
      if (rakam - 1 !== calan) { ac(rakam - 1); } else { secili = calan; }
    } else {
      isledi = k === TUS.YUKARI || k === TUS.ASAGI;
    }
    if (isledi) { e.preventDefault(); ciz(); }
  }, false);

  window.addEventListener('resize', sigdir, false);
  sigdir();
  saniyede();
  setInterval(saniyede, 1000);
  saatiDuzelt();
  setInterval(saatiDuzelt, 60 * 60 * 1000);
})();
