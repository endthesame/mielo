import { useTranslation } from '../i18n/use-translation';
import ModeMenu from '../practice/mode-menu';
import type { QuizMode } from './quiz';
import { quizModes as directions } from './quiz-preferences';

type Props = {
  value: QuizMode;
  onChange: (mode: QuizMode) => void;
  disabled?: boolean;
  allowsMode?: (mode: QuizMode) => boolean;
  inline?: boolean;
};

export default function QuizDirectionMenu({ value, onChange, disabled, allowsMode, inline }: Props) {
  const t = useTranslation();
  return <ModeMenu title={t("Direction")} options={directions.map(mode => ({ ...mode, label: t(mode.label) }))}
    value={value} onChange={onChange} disabled={disabled} allowsMode={allowsMode} inline={inline} />;
}
