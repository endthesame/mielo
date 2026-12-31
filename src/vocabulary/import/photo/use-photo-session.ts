import { useEffect, useReducer, useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from '../../../i18n/use-translation';
import { releasePickerFile } from '../../../media/picker-file';
import { koreanOCR } from './ocr';
import { photoReducer, startPhotoSession } from './photo-session';

export function usePhotoSupport(language: string, images?: boolean) {
  const [supported, setSupported] = useState(false);
  const local = process.env.EXPO_OS === 'ios' && !!koreanOCR && ['ko', 'kor'].includes(language);
  useEffect(() => {
    if (!local || !koreanOCR) return;
    let active = true;
    koreanOCR.isSupported().then(value => {
      if (active) setSupported(value);
    }).catch(() => { /* Keep file import available. */ });
    return () => { active = false; };
  }, [local]);
  return { local: local && supported, available: local && supported || process.env.EXPO_OS === 'ios' && !!images };
}

export function usePhotoSession(restored: boolean) {
  const t = useTranslation();
  const [state, dispatch] = useReducer(photoReducer, restored, startPhotoSession);
  const uri = state.photo?.uri;
  useEffect(() => () => { if (uri) releasePickerFile(uri); }, [uri]);

  function confirmReplacement(proceed: () => void, cancel?: () => void) {
    if (!state.pendingReview && !state.selection.length) return proceed();
    Alert.alert(t('Replace selection?'), t('Unconfirmed selections will be lost. Cards in your draft will stay.'), [
      { text: t('Cancel'), style: 'cancel', onPress: cancel },
      { text: t('Replace'), style: 'destructive', onPress: proceed },
    ]);
  }
  return { state, dispatch, confirmReplacement };
}

export type PhotoController = ReturnType<typeof usePhotoSession>;
