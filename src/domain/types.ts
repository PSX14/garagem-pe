export type Role = 'driver' | 'owner';
export type Amenity = 'covered' | 'camera' | 'accessible' | 'electric' | 'gate' | 'lighting' | 'attendant';
export type VehicleType = 'car' | 'motorcycle';
export type BookingStatus = 'confirmed' | 'active' | 'completed' | 'cancelled';
export type PaymentMethod = 'pix' | 'card' | 'cash';
export type BillingMode = 'hour' | 'day';
export interface Profile { name: string; email: string; phone: string; plate: string; vehicle: string }
export interface Vehicle { id: string; label: string; plate: string; type: VehicleType }
export interface Availability { days: number[]; opens: string; closes: string }
/** Ponto exato confirmado pelo proprietário; nunca usado no mapa público. */
export interface PrivateLocation { latitude: number; longitude: number; provider: 'google' | 'openstreetmap'; placeId?: string }
/** Cópia remota confirmada; as fotos locais podem ser editadas depois sem apagá-la. */
export interface PhotoBackup { accountId: string; paths: string[]; localUris: string[]; savedAt: string }
export interface Garage {
  id: string; ownerId: string; ownerName: string; name: string; neighborhood: string; address: string;
  approximateAddress: string; complement: string; landmark: string; description: string;
  pricePerHour: number; pricePerDay: number | null; capacity: number; amenities: Amenity[];
  active: boolean; latitude: number; longitude: number; rating: number; reviews: number;
  theme: 'mint' | 'sand' | 'blue'; photos: string[]; spaceType: 'garage' | 'driveway' | 'private_lot';
  width: number; length: number; vehicleTypes: VehicleType[]; availability: Availability;
  rules: string; accessInstructions: string; authorized: boolean; privateLocation?: PrivateLocation; photoBackup?: PhotoBackup; photoBackupHistory?: PhotoBackup[];
}
export interface Booking {
  id: string; garageId: string; garageName: string; address: string; accessInstructions: string;
  driverId: string; driverName: string; plate: string; vehicle: string; vehicleType: VehicleType;
  startAt: string; endAt: string; total: number; commission: number; net: number;
  pricePerHour: number; pricePerDay: number | null; billingMode: BillingMode; paymentMethod: PaymentMethod;
  status: BookingStatus; code: string; createdAt: string;
  agreement?: { version: string; acceptedAt: string };
}
export interface Review { id: string; bookingId: string; authorRole: Role; score: number; comment: string }
export interface SearchFilters {
  query: string; maxPrice: number | null; maxDistanceKm: number | null; covered: boolean; gate: boolean;
  vehicleType: VehicleType | 'all'; immediate: boolean; today?: boolean; billingMode: BillingMode | 'all';
  minRating: number; sort: 'rating' | 'price' | 'distance';
}
export interface Preferences { view: 'list' | 'map'; location: { latitude: number; longitude: number; label: string } }
export interface AppState {
  version: 2; onboarded: boolean; role: Role; profile: Profile; ownerProfile: Profile;
  garages: Garage[]; bookings: Booking[]; favorites: string[]; vehicles: Vehicle[]; reviews: Review[];
  filters: SearchFilters; preferences: Preferences;
}
export interface BookingInput { garageId: string; startAt: string; hours: number; endAt?: string; plate: string; vehicle: string; vehicleType?: VehicleType; billingMode?: BillingMode; paymentMethod?: PaymentMethod; agreementVersion?: string }
export type GarageInput = Omit<Garage, 'id' | 'ownerId' | 'ownerName' | 'active' | 'rating' | 'reviews' | 'theme' | 'photoBackup' | 'photoBackupHistory'>;
export type Action =
  | { type: 'onboard'; name: string; role: Role }
  | { type: 'role'; role: Role }
  | { type: 'profile'; profile: Profile }
  | { type: 'accountProfile'; name: string; email: string }
  | { type: 'favorite'; garageId: string }
  | { type: 'book'; input: BookingInput; now: string; id: string }
  | { type: 'bookingStatus'; id: string; status: BookingStatus; now: string }
  | { type: 'saveGarage'; input: GarageInput; id: string }
  | { type: 'backupGaragePhotos'; garageId: string; accountId: string; paths: string[]; localUris: string[]; savedAt: string }
  | { type: 'restoreGaragePhotos'; garageId: string; accountId: string; expectedPaths: string[]; expectedLocalUris: string[]; restoredUris: string[] }
  | { type: 'toggleGarage'; id: string }
  | { type: 'filters'; filters: SearchFilters }
  | { type: 'preferences'; preferences: Preferences }
  | { type: 'saveVehicle'; vehicle: Vehicle }
  | { type: 'deleteVehicle'; id: string }
  | { type: 'review'; review: Review }
  | { type: 'reset' };
