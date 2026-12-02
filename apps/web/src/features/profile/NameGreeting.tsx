import { Trans, useTranslation } from 'react-i18next';
import { useDisplayName } from './name.ts';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** The name, letter by letter, so it can wave hello and then float gently with the mascot. */
function WavingName({ name }: { name: string }) {
  const letters = Array.from(segmenter.segment(name), (s) => s.segment);
  return (
    <span className="home-name" data-testid="home-name">
      <span className="sr-only">{name}</span>
      <span aria-hidden="true">
        {letters.map((letter, i) => (
          <span key={i} className="home-name-letter" style={{ ['--i' as string]: i }}>
            {letter === ' ' ? '\u00a0' : letter}
          </span>
        ))}
      </span>
    </span>
  );
}

/** "Hi, Anna!" on Home, once a name is set. */
export function NameGreeting() {
  const { t } = useTranslation('home');
  const { short, custom } = useDisplayName();
  if (!custom) return null;
  return (
    <span
      className="mb-1 block text-lg font-bold text-indigo-700 dark:text-indigo-300"
      data-testid="greeting"
    >
      <Trans t={t} i18nKey="greeting" components={{ name: <WavingName name={short} /> }} />
    </span>
  );
}
