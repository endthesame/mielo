export const colors = {
  background: '#F4F6F9',
  card: '#FFFEFB',
  warmInk: '#763312',
  coverText: '#EFF0FF',
  coverLine: '#919AFF',
  coverShade: '#5660EC',
  coverAccent: '#FFAD78',
  surface: '#FFFFFF',
  text: '#0F172A',
  muted: '#475569',
  primary: '#2B44FF',
  primaryDark: '#1D32C6',
  softBlue: '#E0E7FF',
  successCard: '#F4FBF7',
  successBorder: '#BDDDCF',
  missCard: '#FFF8F0',
  missBorder: '#E7CDB0',
  progressTrack: '#E1E5F1',
  orange: '#FF6B35',
  peach: '#FFEDD5',
  border: '#D9E0EB',
  danger: '#B42318',
  success: '#16724B',
  successSoft: '#E4F4EB',
  caution: '#8F480B',
  cautionSoft: '#FFF1DB',
  dangerSoft: '#FCEBE8',
};

export const spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, screen: 24 } as const;
export const radius = { input: 14, button: 14, card: 23, round: 999 } as const;
export const fontSize = { caption: 14, body: 16, heading: 20, title: 32, display: 36 } as const;

export const studyCard = {
  backgroundColor: colors.card,
  borderColor: colors.border,
  borderWidth: 1,
  borderRadius: radius.card,
  shadowColor: colors.text,
  shadowOpacity: 0.10,
  shadowRadius: 9,
  shadowOffset: { width: 0, height: 5 },
  elevation: 2,
} as const;
