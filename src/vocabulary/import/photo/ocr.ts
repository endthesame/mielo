import { requireOptionalNativeModule, type NativeModule } from 'expo';

// Fractions of the upright full image, measured from its top-left corner.
export type ImageRegion = { x: number; y: number; width: number; height: number };
export type WordBox = ImageRegion & { text: string };
export type TextObservation = { words?: WordBox[]; text: string; confidence: number; bounds: ImageRegion };

declare class NativeOCR extends NativeModule {
  canTakePhoto(): Promise<boolean>;
  isSupported(): Promise<boolean>;
  canBuildPhotoPhrases?(): Promise<boolean>;
  recognize(uri: string, region: ImageRegion | null): Promise<TextObservation[]>;
}

export const koreanOCR = requireOptionalNativeModule<NativeOCR>('MieloOcr');
