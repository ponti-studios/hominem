import { requireNativeModule } from 'expo';

export interface AppleMapPlace {
  id: string;
  title: string;
  subtitle: string;
  address: string;
  latitude: number;
  longitude: number;
}

type OmiroMapsModuleType = {
  search(query: string): Promise<AppleMapPlace[]>;
  lookup(query: string): Promise<AppleMapPlace | null>;
  snapshot(latitude: number, longitude: number, width: number, height: number): Promise<string>;
};

export default requireNativeModule<OmiroMapsModuleType>('OmiroMaps');
