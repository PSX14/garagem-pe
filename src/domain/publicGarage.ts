import type { Amenity, Availability, Garage, VehicleType } from './types';
import { timeMinutes, validateGarage } from './validation';

/** Dados explicitamente destinados ao futuro catálogo compartilhado. */
export interface PublicGarage {
  id: string;
  name: string;
  neighborhood: string;
  pricePerHour: number;
  pricePerDay: number | null;
  capacity: number;
  amenities: Amenity[];
  vehicleTypes: VehicleType[];
  availability: Availability;
  active: boolean;
}

/** Nunca serializar o objeto Garage integral: ele contém endereço e fotos locais. */
export function toPublicGarage(garage: Garage): PublicGarage {
  return {
    id: garage.id,
    name: garage.name,
    neighborhood: garage.neighborhood,
    pricePerHour: garage.pricePerHour,
    pricePerDay: garage.pricePerDay,
    capacity: garage.capacity,
    amenities: [...garage.amenities],
    vehicleTypes: [...garage.vehicleTypes],
    availability: { days: [...garage.availability.days], opens: garage.availability.opens, closes: garage.availability.closes },
    active: garage.active,
  };
}

/** Representação de transporte prevista para o catálogo; não publica dados. */
export function toCatalogRow(garage: Garage, ownerId: string) {
  if (garage.ownerId !== 'local') throw new Error('Somente o proprietário pode preparar esta vaga para publicação.');
  const validated = validateGarage(garage);
  const listing = toPublicGarage({ ...garage, ...validated });
  const opens = timeMinutes(listing.availability.opens);
  const closes = timeMinutes(listing.availability.closes);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId)
    || !/^[a-zA-Z0-9_-]{1,128}$/.test(listing.id)
    || !Number.isInteger(opens) || !Number.isInteger(closes) || opens < 0 || opens >= 1440 || closes <= opens || closes > 1440) {
    throw new Error('Não foi possível preparar a vaga para o catálogo.');
  }
  return {
    id: listing.id,
    owner_id: ownerId,
    name: listing.name,
    neighborhood: listing.neighborhood,
    price_per_hour_cents: listing.pricePerHour,
    price_per_day_cents: listing.pricePerDay,
    capacity: listing.capacity,
    amenities: listing.amenities,
    vehicle_types: listing.vehicleTypes,
    availability_days: listing.availability.days,
    opens_minute: opens,
    closes_minute: closes,
    active: listing.active,
  };
}
