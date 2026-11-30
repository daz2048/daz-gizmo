import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDownIcon,
  PasteIcon,
  PlusIcon,
  UploadIcon,
  VideoIcon,
} from '../../components/icons.tsx';
import { comingSoonPath } from '../comingSoon/features.ts';
import { ImportFlow } from '../importExport/ImportFlow.tsx';
import { IMPORT_ACCEPT } from '../importExport/sniffImportFile.ts';
import { PasteImportDialog } from '../importExport/PasteImportDialog.tsx';

const pill =
  'flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';

/** "What shall we study?": search your own cards, or pick a way to bring material in. */
export function StudyPrompt() {
  const { t } = useTranslation('home');
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pasting, setPasting] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    void navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  };

  return (
    <>
      <form onSubmit={submit} className="flex items-center gap-2" role="search">
        <Link
          to={comingSoonPath('add-material')}
          aria-label={t('studyPrompt.addMaterial')}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <PlusIcon size={18} />
        </Link>
        <label htmlFor="home-study-input" className="sr-only">
          {t('studyPrompt.searchLabel')}
        </label>
        <input
          id="home-study-input"
          type="search"
          data-search-target
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('studyPrompt.placeholder')}
          className="h-11 min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-5 text-[0.95rem] text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </form>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button type="button" className={pill} onClick={() => picker.current?.click()}>
          <UploadIcon size={20} />
          {t('studyPrompt.file')}
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          accept={IMPORT_ACCEPT}
          data-testid="home-import-input"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
        <button type="button" className={pill} onClick={() => setPasting(true)}>
          <PasteIcon size={20} />
          {t('studyPrompt.paste')}
        </button>
        <Link to={comingSoonPath('youtube')} className={pill}>
          <VideoIcon size={20} />
          {t('studyPrompt.youtube')}
        </Link>
        <Link to={comingSoonPath('more')} className={pill}>
          <ChevronDownIcon size={18} />
          {t('studyPrompt.more')}
        </Link>
      </div>
      {file && <ImportFlow file={file} onClose={() => setFile(null)} />}
      {pasting && <PasteImportDialog onClose={() => setPasting(false)} />}
    </>
  );
}
