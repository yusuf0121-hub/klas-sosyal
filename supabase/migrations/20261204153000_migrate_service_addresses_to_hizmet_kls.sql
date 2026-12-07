begin;

alter table public.klas_services
  drop constraint klas_services_address_format;

update public.klas_services
set address = regexp_replace(address, E'\\.kls$', '.hizmet.kls')
where address ~ '^[a-z0-9]+[.]kls$';

alter table public.klas_services
  add constraint klas_services_address_format
  check (address ~ '^[a-z0-9]+[.]hizmet[.]kls$');

commit;
