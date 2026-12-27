export const colors = {
  background: '#F8F6EF',
  card: '#FFFEF9',
  warmInk: '#763312',
  coverText: '#FFFEF9',
  surface: '#FFFDF8',
  text: '#222F29',
  muted: '#566459',
  primary: '#315745',
  primaryDark: '#234534',
  primarySoft: '#E0EADC',
  successCard: '#E4F3E4',
  successBorder: '#A5C9AE',
  missCard: '#FBF0E3',
  missBorder: '#E4C5A3',
  progressTrack: '#E3E6DB',
  orange: '#C85C34',
  peach: '#F7E3CF',
  border: '#D9DDD1',
  danger: '#A33829',
  success: '#216440',
  successSoft: '#D8EEDC',
  caution: '#874311',
  cautionSoft: '#F8E8D5',
  dangerSoft: '#F9E3DA',
};

export const spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, screen: 20 } as const;
export const radius = { input: 12, button: 14, card: 20, round: 999 } as const;
export const fontSize = { caption: 14, body: 16, heading: 20, title: 32, display: 36 } as const;

export const studyCard = {
  backgroundColor: colors.card,
  borderColor: colors.border,
  borderWidth: 1,
  borderRadius: radius.card,
  shadowColor: colors.text,
  shadowOpacity: 0.07,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 5 },
  elevation: 2,
} as const;
