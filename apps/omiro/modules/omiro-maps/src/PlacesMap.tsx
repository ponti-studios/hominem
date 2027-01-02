import { requireNativeView } from 'expo';
import type { Ref } from 'react';
import type { ColorValue, NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';

import type { AppleMapPlace, MapRegion } from './OmiroMapsModule';

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface MapPin extends MapCoordinate {
  id: string;
  title: string;
  saved: boolean;
}

/** Where the camera should go. The map moves only when `key` changes. */
export interface MapFocus {
  key: string;
  coordinates: MapCoordinate[];
}

export interface PlacesMapRef {
  showUserLocation(): Promise<void>;
}

interface PlacesMapProps {
  ref?: Ref<PlacesMapRef>;
  bottomInset: number;
  focus: MapFocus | null;
  onRegionChange: (event: NativeSyntheticEvent<MapRegion>) => void;
  onSelectPin: (event: NativeSyntheticEvent<{ id: string }>) => void;
  onSelectPlace: (event: NativeSyntheticEvent<{ place: AppleMapPlace }>) => void;
  onUserLocation: (
    event: NativeSyntheticEvent<Partial<MapCoordinate> & { denied?: boolean }>,
  ) => void;
  pinColor: ColorValue;
  pins: MapPin[];
  selectedId: string | null;
  style?: StyleProp<ViewStyle>;
}

interface LookAroundProps {
  coordinate: MapCoordinate;
  onAvailability: (event: NativeSyntheticEvent<{ available: boolean }>) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const PlacesMap = requireNativeView<PlacesMapProps>('OmiroMaps', 'PlacesMap');
export const LookAround = requireNativeView<LookAroundProps>('OmiroMaps', 'LookAround');
