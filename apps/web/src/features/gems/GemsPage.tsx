import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { ConfirmDialog, Dialog } from '../../components/Dialog.tsx';
import { GemIcon } from '../../components/icons.tsx';
import { useToast } from '../../components/Toast.tsx';
import { findPalette } from '../appearance/palettes.ts';
import { COSMETICS, findCosmetic, type Cosmetic } from './cosmetics.ts';
import type { QuestStatus } from './earn.ts';
import { useGemsEnabled, useWallet } from './hooks.ts';
import { CHEST_PRICE, PACKS, POWER_UPS, TIER_BONUS, type Pack, type PowerUp } from './rules.ts';
import {
  buyCosmetic,
  buyPack,
  openChest,
  type BuyResult,
  type ChestPrize,
  type Wallet,
} from './wallet.ts';

interface Purchase {
  what: string;
  price: number;
  run: () => Promise<void>;
}

const card =
  'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Price({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <GemIcon size={16} />
      {value.toLocaleString()}
    </span>
  );
}

function QuestRow({ quest }: { quest: QuestStatus }) {
  const { t } = useTranslation('gems');
  const fraction = Math.min(1, quest.progress / quest.target);
  return (
    <li className={`${card} space-y-2`} data-testid={`quest-${quest.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-indigo-700 uppercase dark:text-indigo-300">
            {t(`quests.period.${quest.period}`)}
          </p>
          <p className="font-semibold">{t(`quests.names.${quest.id}`, { count: quest.target })}</p>
        </div>
        <span
          className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-sm font-semibold dark:bg-indigo-950"
          aria-label={t('quests.reward', { count: quest.reward })}
        >
          +<Price value={quest.reward} />
        </span>
      </div>
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-label={t(`quests.names.${quest.id}`, { count: quest.target })}
          aria-valuemin={0}
          aria-valuemax={quest.target}
          aria-valuenow={Math.min(quest.progress, quest.target)}
          className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
        >
          <div
            className={`h-full ${quest.done ? 'bg-emerald-500' : 'bg-indigo-500'}`}
            style={{ width: `${fraction * 100}%` }}
          />
        </div>
        <span className="text-sm font-semibold tabular-nums">
          {quest.done
            ? t('quests.done')
            : t('quests.progress', { progress: quest.progress, target: quest.target })}
        </span>
      </div>
    </li>
  );
}

function PowerUpCard({
  item,
  wallet,
  onBuy,
}: {
  item: PowerUp;
  wallet: Wallet;
  onBuy: (item: PowerUp, pack: Pack) => void;
}) {
  const { t } = useTranslation('gems');
  return (
    <li className={`${card} space-y-3`} data-testid={`power-up-${item}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{t(`powerUps.${item}.name`)}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t(`powerUps.${item}.help`)}</p>
        </div>
        <span className="shrink-0 text-sm font-semibold" data-testid={`owned-${item}`}>
          {t('powerUps.owned', { count: wallet.inventory[item] })}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {PACKS[item].map((pack) => (
          <Button
            key={pack.qty}
            size="sm"
            disabled={wallet.balance < pack.price}
            aria-label={t('powerUps.buy', {
              count: pack.price,
              qty: pack.qty,
              name: t(`powerUps.${item}.name`),
            })}
            onClick={() => onBuy(item, pack)}
          >
            ×{pack.qty} · <Price value={pack.price} />
          </Button>
        ))}
      </div>
    </li>
  );
}

function LookCard({
  cosmetic,
  owned,
  balance,
  onBuy,
}: {
  cosmetic: Cosmetic;
  owned: boolean;
  balance: number;
  onBuy: (c: Cosmetic) => void;
}) {
  const { t } = useTranslation('gems');
  const { t: ts } = useTranslation('settings');
  const palette = findPalette(cosmetic.palette);
  const [page, surface, accent] = palette.swatch;
  const name = ts(`palette.names.${cosmetic.palette}`);
  return (
    <li className={`${card} flex items-center gap-3`} data-testid={`look-${cosmetic.palette}`}>
      <span
        aria-hidden="true"
        className="relative block size-12 shrink-0 overflow-hidden rounded-lg border border-slate-300 dark:border-slate-600"
        style={{ background: page }}
      >
        <span
          className="absolute inset-x-1.5 top-1.5 bottom-4 rounded"
          style={{ background: surface }}
        />
        <span
          className="absolute inset-x-1.5 bottom-1.5 h-2 rounded-full"
          style={{ background: accent }}
        />
      </span>
      <div className="flex-1">
        <p className="font-semibold">{name}</p>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t(`looks.mode.${palette.mode}`)}
        </p>
      </div>
      {owned ? (
        <Link
          to="/settings#appearance-heading"
          className="text-sm font-semibold text-emerald-700 underline dark:text-emerald-400"
        >
          {t('looks.owned')}
        </Link>
      ) : (
        <Button
          size="sm"
          disabled={balance < cosmetic.price}
          aria-label={t('looks.buy', { count: cosmetic.price, name })}
          onClick={() => onBuy(cosmetic)}
        >
          <Price value={cosmetic.price} />
        </Button>
      )}
    </li>
  );
}

function PrizeText({ prize }: { prize: ChestPrize }) {
  const { t } = useTranslation('gems');
  const { t: ts } = useTranslation('settings');
  if (prize.kind === 'gems') return t('chest.prize.gems', { count: prize.gems });
  if (prize.kind === 'powerUp') {
    return t('chest.prize.powerUp', { qty: prize.qty, name: t(`powerUps.${prize.item}.name`) });
  }
  const cosmetic = findCosmetic(prize.id);
  return t('chest.prize.look', {
    name: cosmetic ? ts(`palette.names.${cosmetic.palette}`) : prize.id,
  });
}

export function GemsPage() {
  const { t } = useTranslation('gems');
  const { t: ts } = useTranslation('settings');
  const db = useDb();
  const toast = useToast();
  const enabled = useGemsEnabled();
  const wallet = useWallet();
  const [pending, setPending] = useState<Purchase | null>(null);
  const [prize, setPrize] = useState<ChestPrize | null>(null);

  if (enabled === false) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p>
          {t('off')}{' '}
          <Link to="/settings#study-heading" className="font-semibold underline">
            {t('offLink')}
          </Link>
        </p>
      </div>
    );
  }
  if (!wallet) return null;

  const confirm = async () => {
    if (!pending) return;
    setPending(null);
    try {
      await pending.run();
    } catch {
      toast(t('toast.failed'), 'error');
    }
  };

  const report = (result: BuyResult, what: string) => {
    if (result === 'ok') toast(t('toast.bought', { what }), 'success');
    else if (result === 'short') toast(t('toast.short'), 'error');
    else toast(t('toast.failed'), 'error');
  };

  const buyPowerUp = (item: PowerUp, pack: Pack) => {
    const what = `×${pack.qty} ${t(`powerUps.${item}.name`)}`;
    setPending({
      what,
      price: pack.price,
      run: async () => report(await buyPack(db, item, pack, Date.now()), what),
    });
  };

  const buyLook = (cosmetic: Cosmetic) => {
    const what = ts(`palette.names.${cosmetic.palette}`);
    setPending({
      what,
      price: cosmetic.price,
      run: async () => report(await buyCosmetic(db, cosmetic.id, Date.now()), what),
    });
  };

  const openChestNow = async () => {
    const result = await openChest(db, Date.now());
    if (result === 'short') toast(t('toast.short'), 'error');
    else setPrize(result);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p
          className="flex items-center gap-2 text-4xl font-extrabold tabular-nums"
          data-testid="gem-balance"
          aria-label={t('balance', { count: wallet.balance })}
        >
          <GemIcon size={36} />
          {wallet.balance.toLocaleString()}
        </p>
        <p className="text-slate-600 dark:text-slate-400">{t('intro')}</p>
      </header>

      <Section id="quests-heading" title={t('quests.title')}>
        <ul className="grid gap-3 sm:grid-cols-2">
          {wallet.quests.map((quest) => (
            <QuestRow key={quest.id} quest={quest} />
          ))}
        </ul>
      </Section>

      <Section id="power-ups-heading" title={t('powerUps.title')}>
        <ul className="grid gap-3">
          {POWER_UPS.map((item) => (
            <PowerUpCard key={item} item={item} wallet={wallet} onBuy={buyPowerUp} />
          ))}
        </ul>
      </Section>

      <Section id="chest-heading" title={t('chest.title')}>
        <div className={`${card} flex flex-wrap items-center gap-4`}>
          <span aria-hidden="true" className="text-5xl">
            🎁
          </span>
          <p className="flex-1 text-sm text-slate-600 dark:text-slate-400">{t('chest.help')}</p>
          <Button
            variant="primary"
            disabled={wallet.balance < CHEST_PRICE}
            aria-label={t('chest.open', { count: CHEST_PRICE })}
            onClick={() =>
              setPending({
                what: t('chest.title'),
                price: CHEST_PRICE,
                run: openChestNow,
              })
            }
            data-testid="open-chest"
          >
            <Price value={CHEST_PRICE} />
          </Button>
        </div>
      </Section>

      <Section id="looks-heading" title={t('looks.title')}>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('looks.help')}</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {COSMETICS.map((cosmetic) => (
            <LookCard
              key={cosmetic.id}
              cosmetic={cosmetic}
              owned={wallet.owned.has(cosmetic.id)}
              balance={wallet.balance}
              onBuy={buyLook}
            />
          ))}
        </ul>
      </Section>

      <Section id="earn-heading" title={t('earn.title')}>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>{t('earn.answer')}</li>
          <li>
            {t('earn.tiers', {
              topaz: TIER_BONUS.topaz,
              sapphire: TIER_BONUS.sapphire,
              amethyst: TIER_BONUS.amethyst,
              pearl: TIER_BONUS.pearl,
            })}
          </li>
          <li>{t('earn.quests')}</li>
        </ul>
        <p className="text-sm text-slate-600 dark:text-slate-400" data-testid="gems-earned">
          {t('earn.summary', {
            answers: wallet.earned.answers,
            tiers: wallet.earned.tierBonus,
            quests: wallet.earned.quests,
          })}
        </p>
      </Section>

      {pending && (
        <ConfirmDialog
          title={t('confirm.title')}
          confirmLabel={t('confirm.ok')}
          onClose={() => setPending(null)}
          onConfirm={confirm}
        >
          {t('confirm.body', { count: pending.price, what: pending.what })}
        </ConfirmDialog>
      )}
      {prize && (
        <Dialog
          title={t('chest.won')}
          onClose={() => setPrize(null)}
          footer={
            <Button variant="primary" onClick={() => setPrize(null)} data-autofocus>
              {t('chest.close')}
            </Button>
          }
        >
          <p className="text-center text-lg font-semibold" data-testid="chest-prize">
            <PrizeText prize={prize} />
          </p>
        </Dialog>
      )}
    </div>
  );
}
