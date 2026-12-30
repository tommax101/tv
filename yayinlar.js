// Kanal listesi. Adresler kanalların kendi sitelerinde yayımladığı canlı yayın adresleridir.
// tur: 'ses' doğrudan ses yayını, 'hls' .m3u8 listesi, 'youtube' gömülü oynatıcı.
window.YAYINLAR = [
  {
    ad: 'Kral FM', logo: 'logolar/kral-fm.png', zemin: '#1c1c22',
    // Kaynak: kralmuzik.com.tr/radyo/kral-fm
    adresler: [{ tur: 'hls', url: 'https://dygedge2.radyotvonline.net/kralfm/playlist.m3u8' }]
  },
  {
    ad: 'TRT FM', logo: 'logolar/trt-fm.png',
    // Kaynak: trtdinle.com
    adresler: [
      { tur: 'ses', url: 'https://trt.radyotvonline.net/trt_fm.aac' },
      { tur: 'ses', url: 'https://trt.radyotvonline.net/trtfm' }
    ]
  },
  {
    ad: 'Alem FM', logo: 'logolar/alem-fm.png',
    // Kaynak: alemfm.com
    adresler: [{ tur: 'ses', url: 'https://alemfm.radyotvonline.net/alemfmaac' }]
  },
  {
    ad: 'Gelişim FM', logo: 'logolar/gelisim-fm.png',
    // Ardeşen'deki Gelişim Radyo. Kaynak: gelisimtv.com.tr'nin radyo oynatıcısı
    adresler: [
      { tur: 'ses', url: 'https://radyo.yayindakiler.com:4008/stream' },
      { tur: 'ses', url: 'https://radyo.yayindakiler.com/4008/stream' }
    ]
  },
  {
    ad: 'Kâbe canlı', logo: 'logolar/kabe.svg', goruntulu: true,
    // Suudi Kur'an kanalının resmî YouTube yayını: önce kanalın canlı yayın listesi, olmazsa 30.12.2026'daki yayının kendisi
    adresler: [
      { tur: 'youtube', url: 'https://www.youtube.com/embed/videoseries?list=UULVos52azQNBgW63_9uDJoPDA' },
      { tur: 'youtube', url: 'https://www.youtube.com/embed/IsJTAdC3-Jw' }
    ]
  }
];
window.HLS_KITAPLIGI = 'hls/hls.light.min.js?v=1.7.5';
