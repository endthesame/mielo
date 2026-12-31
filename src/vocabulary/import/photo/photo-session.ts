import type { ImagePickerAsset } from 'expo-image-picker';
import type { Candidate, PhotoReview } from './candidates';
import type { ImageRegion, TextObservation } from './ocr';

type Stage = 'source' | 'replace' | 'add' | 'preview' | 'extract' | 'list' | 'compose' | 'cards';

export type PhotoSession = {
  stage: Stage;
  photo?: ImagePickerAsset;
  region: ImageRegion | null;
  lines?: TextObservation[];
  selection: number[];
  review?: PhotoReview;
  pendingReview: boolean;
  returnTo?: 'list' | 'compose';
};

type Action =
  | { type: 'photo'; photo: ImagePickerAsset }
  | { type: 'region'; region: ImageRegion | null }
  | { type: 'scan'; lines: TextObservation[] }
  | { type: 'selection'; ids: number[] }
  | { type: 'review'; review: PhotoReview }
  | { type: 'edit'; rows: Candidate[] }
  | { type: 'open'; stage: 'replace' | 'add' | 'extract' | 'compose' | 'list' | 'preview' }
  | { type: 'cards'; confirmed?: boolean }
  | { type: 'back' };

export function startPhotoSession(restored: boolean): PhotoSession {
  return { stage: restored ? 'cards' : 'source', region: null, selection: [], pendingReview: false };
}

export function previousStage(state: PhotoSession): Stage | undefined {
  switch (state.stage) {
    case 'source': return;
    case 'add': return 'cards';
    case 'cards': return state.photo ? state.returnTo ?? 'preview' : undefined;
    case 'preview': return 'source';
    default: return 'preview';
  }
}

// Only the current photo lives in memory. Confirmed rows belong to the deck draft.
export function photoReducer(state: PhotoSession, action: Action): PhotoSession {
  switch (action.type) {
    case 'photo': return { ...startPhotoSession(false), stage: 'preview', photo: action.photo };
    case 'region': return { ...startPhotoSession(false), stage: 'preview', photo: state.photo, region: action.region };
    case 'scan': return { ...state, lines: action.lines };
    case 'selection': return { ...state, selection: action.ids };
    case 'review':
      // An untouched local list can be rebuilt from the scan. Recreating AI results may incur another charge.
      return { ...state, stage: 'list', review: action.review, pendingReview: !action.review.source };
    case 'edit': return state.review ? { ...state, pendingReview: true, review: { ...state.review, rows: action.rows } } : state;
    case 'open': return { ...state, stage: action.stage };
    case 'cards': {
      const returnTo = state.stage === 'compose' || state.stage === 'list' ? state.stage : undefined;
      if (!action.confirmed || !state.review) return { ...state, stage: 'cards', returnTo };
      const rows = state.review.rows.map(row => ({ ...row, selected: false }));
      return { ...state, stage: 'cards', returnTo, review: { ...state.review, rows }, pendingReview: false };
    }
    case 'back': return { ...state, stage: previousStage(state) ?? state.stage };
  }
}
