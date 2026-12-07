export type KlasServiceRouteTarget =
  | 'home'
  | 'search'
  | 'profile'
  | 'settings'
  | 'messages'
  | 'groups'
  | 'live'
  | 'assistant'
  | 'create'
  | 'moderation'
  | 'web'
  | 'services-center'
  | 'planned';

export type KlasServiceStatus = 'available' | 'planned';

export type KlasService = {
  service_key: string;
  address: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  route_target: KlasServiceRouteTarget;
  status: KlasServiceStatus;
  sort_order: number;
};

export function parseKlasServiceAddress(value: string) {
  const normalized = value.trim().toLowerCase();
  const match = normalized.match(/^([a-z0-9]+)(?:\.hizmet)?\.kls$/);
  return match ? `${match[1]}.hizmet.kls` : null;
}

export function getLegacyKlasServiceAddress(address: string) {
  return address.replace(/\.hizmet\.kls$/, '.kls');
}
