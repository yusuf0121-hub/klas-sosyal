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
  const match = value.trim().match(/^([a-z0-9]+)\.kls$/i);
  return match ? `${match[1].toLowerCase()}.kls` : null;
}
