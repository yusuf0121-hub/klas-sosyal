begin;
update public.klas_services
set category = case category
  when 'Yönetim ve ana platform' then 'Ana platform ve hesap yönetimi'
  when 'Klas Web ve alan adları' then 'Klas Web ve alan adı hizmetleri'
  when 'Premium ve ödeme' then 'Klas Premium ve ödeme'
  when 'Yardım ve destek' then 'Yardım ve destek'
  when 'Sosyal özellikler' then 'Sosyal medya özellikleri'
  when 'Yapay zekâ' then 'Klas AI ve yapay zekâ araçları'
  when 'Geliştirici merkezi' then 'Geliştirici araçları ve API'
  when 'Haber ve duyurular' then 'Haberler ve duyurular'
  when 'Güvenlik ve topluluk yönetimi' then 'Güvenlik ve moderasyon'
  when 'Özel hizmetler' then 'Diğer Klas hizmetleri'
  else category
end
where category in (
  'Yönetim ve ana platform',
  'Klas Web ve alan adları',
  'Premium ve ödeme',
  'Yardım ve destek',
  'Sosyal özellikler',
  'Yapay zekâ',
  'Geliştirici merkezi',
  'Haber ve duyurular',
  'Güvenlik ve topluluk yönetimi',
  'Özel hizmetler'
);
commit;
