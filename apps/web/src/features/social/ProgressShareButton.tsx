import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useToast } from '../../components/Toast.tsx';
import { downloadBlob } from '../../lib/fileAccess.ts';
import { fileStamp } from '../../lib/format.ts';
import type { ProfileStats } from '../stats/stats.ts';
import { useDisplayName } from '../profile/name.ts';
import { drawProgressCard, progressCardBlob } from './progressCard.ts';

const abortError = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

export function ProgressShareButton({ stats }: { stats: ProfileStats }) {
  const { t } = useTranslation('profile');
  const toast = useToast();
  const { name } = useDisplayName();
  const [busy, setBusy] = useState(false);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      drawProgressCard(canvas, stats, {
        brand: t('share.card.brand'),
        heading: t('share.card.heading', { name }),
        streak: t('share.card.streak', { count: stats.streak }),
        best: t('share.card.best'),
        reviews: t('share.card.reviews'),
        retention: t('share.card.retention'),
        noRetention: t('share.card.noRetention'),
        footer: t('share.card.footer'),
      });
      const blob = await progressCardBlob(canvas);
      const fileName = `julia-studyfox-progress-${fileStamp(Date.now())}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      const data: ShareData = {
        files: [file],
        title: t('share.card.shareTitle'),
        text: t('share.card.shareText'),
      };
      if (navigator.share && navigator.canShare?.(data)) {
        try {
          await navigator.share(data);
          toast(t('share.shared'), 'success');
          return;
        } catch (error) {
          if (abortError(error)) return;
          throw error;
        }
      }
      downloadBlob(blob, fileName);
      toast(t('share.downloaded'), 'success');
    } catch (error) {
      toast(
        t('share.failed', { message: error instanceof Error ? error.message : String(error) }),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button disabled={busy} onClick={() => void share()}>
      {busy ? t('share.working') : t('share.open')}
    </Button>
  );
}
