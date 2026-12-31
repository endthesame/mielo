import { Redirect } from 'expo-router';
import SpeechScreen from '../../speech/SpeechScreen';

export default function SpeechRoute() {
  return __DEV__ ? <SpeechScreen /> : <Redirect href="/" />;
}
