import { useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from '../i18n/use-translation';
import type { EditableWord, UpdateVocabularyItem, VocabularyItem, VocabularyRepository } from './vocabulary';
import WordEditor from './WordEditor';

type Props = {
  deck: ComponentProps<typeof WordEditor>['deck'];
  original: EditableWord;
  repository: VocabularyRepository;
  onClose: () => void;
  onSaved?: (item: VocabularyItem, changes: UpdateVocabularyItem) => void;
};

export default function EditCardSheet({ deck, original, repository, onClose, onSaved }: Props) {
  const t = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function save([input]: UpdateVocabularyItem[]) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    let item: VocabularyItem;
    try {
      item = await repository.update(original.id, input);
    } catch (reason) {
      console.error('Failed to update card:', reason);
      setError(t("Couldn’t save the word. Try again."));
      busy.current = false;
      setSaving(false);
      return;
    }
    onSaved?.(item, input);
    onClose();
  }

  return <WordEditor deck={deck} original={original} loadMaterials={repository.materials}
    saving={saving} error={error} onSave={save} onClose={onClose} />;
}
