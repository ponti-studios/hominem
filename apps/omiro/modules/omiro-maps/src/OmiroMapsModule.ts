import { requireNativeModule } from 'expo';

export interface AppleMapPlace {
  id: string;
  title: string;
  subtitle: string;
  address: string;
  latitude: number;
  longitude: number;
  phoneNumber?: string | null;
  websiteUri?: string | null;
  /** Apple's raw point-of-interest category, such as `MKPOICategoryFoodMarket`. */
  category?: string | null;
}

export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

type OmiroMapsModuleType = {
  search(query: string): Promise<AppleMapPlace[]>;
  searchNear(query: string, region: MapRegion): Promise<AppleMapPlace[]>;
  lookup(query: string): Promise<AppleMapPlace | null>;
  snapshot(latitude: number, longitude: number, width: number, height: number): Promise<string>;
};

export default requireNativeModule<OmiroMapsModuleType>('OmiroMaps');
