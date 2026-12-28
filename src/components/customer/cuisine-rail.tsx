'use client';

import {
  Beef,
  Cake,
  Coffee,
  CookingPot,
  Croissant,
  Drumstick,
  EggFried,
  Fish,
  Flame,
  Hamburger,
  LayoutGrid,
  Leaf,
  Pizza,
  Salad,
  Sandwich,
  Soup,
  UtensilsCrossed,
  Vegan,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import type { Schemas } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { ApiImage } from '@/lib/customer/api-image';
import { nameOf } from '@/lib/customer/localized';
import { useCuisines } from '@/lib/customer/restaurants';
import { useLocale, useT } from '@/i18n/client';

/** An icon per cuisine code (unknown codes get the generic cutlery). */
const ICONS: Record<string, LucideIcon> = {
  bakery: Croissant,
  breakfast: EggFried,
  burger: Hamburger,
  chicken: Drumstick,
  chinese: Soup,
  danish: Wheat,
  dessert: Cake,
  greek: Salad,
  grill: Flame,
  indian: CookingPot,
  italian: Pizza,
  japanese: Fish,
  kebab: Beef,
  mexican: Sandwich,
  middle_eastern: Beef,
  pizza: Pizza,
  salad: Salad,
  smorrebrod: Sandwich,
  sushi: Fish,
  thai: Soup,
  turkish: Beef,
  vegan: Vegan,
  vegetarian: Leaf,
  vietnamese: Soup,
  cafe: Coffee,
};

/** Horizontal cuisine filter (C01/C02) with the image super admins chose, else a round icon. `value` undefined = all. */
export function CuisineRail({ value, onChange }: { value?: string; onChange: (code: string | undefined) => void }) {
  const t = useT();
  const locale = useLocale();
  const cuisines = useCuisines();

  const item = (code: string | undefined, label: string, Icon: LucideIcon, image?: Schemas['Image'] | null) => {
    const active = value === code;
    return (
      <button
        key={code ?? 'all'}
        type="button"
        aria-pressed={active}
        onClick={() => onChange(active ? undefined : code)}
        className="group flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        <span
          aria-hidden
          className={cn(
            'flex size-14 items-center justify-center overflow-hidden rounded-full transition-colors',
            image && active && 'ring-2 ring-ink-900 ring-offset-2 ring-offset-surface',
            active ? 'bg-ink-900 text-white' : 'bg-brand-50 text-brand-800 group-hover:bg-brand-100',
          )}
        >
          <ApiImage image={image} size="thumb" alt="" className="size-full" fallback={<Icon className="size-6" />} />
        </span>
        <span className={cn('line-clamp-2 text-center text-caption leading-tight', active ? 'font-bold text-ink-900' : 'font-semibold text-ink-800')}>
          {label}
        </span>
      </button>
    );
  };

  return (
    <div
      role="group"
      aria-label={t('customer.home.cuisines')}
      className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {item(undefined, t('customer.home.allCuisines'), LayoutGrid)}
      {(cuisines.data ?? []).map((c) => item(c.code, nameOf(locale, c), ICONS[c.code] ?? UtensilsCrossed, c.image))}
    </div>
  );
}
