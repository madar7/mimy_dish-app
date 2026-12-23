import { useEffect, useState } from 'react';
import { Clock, MessageCircle, Minus, Plus, X } from 'lucide-react';
import { buildWhatsAppLink, formatMoney } from '../lib/api';
import { COPY, type AppLanguage } from '../lib/i18n';
import type { Product, Restaurant } from '../types';
import { FoodImage } from './FoodImage';

interface DishDetailModalProps {
  product: Product | null;
  restaurant: Restaurant | null;
  lang?: AppLanguage;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
}

export function DishDetailModal({
  product,
  restaurant,
  lang = 'so',
  onClose,
  onAddToCart,
}: DishDetailModalProps) {
  const t = COPY[lang];
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setQty(1);
  }, [product?.id]);

  if (!product) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="relative w-full max-w-lg rounded-2xl overflow-hidden bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] border border-[#E6DDD1] dark:border-[#2E2A25] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dish details"
          className="absolute right-3 top-3 z-10 p-2 rounded-full bg-white/90 dark:bg-[#141311]/90 text-[#242424] dark:text-[#F5F0E8] hover:bg-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <FoodImage src={product.imageUrl} alt={product.name} className="w-full aspect-[4/3]" />

        <div className="p-6 space-y-4">
          <div>
            <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
              {restaurant?.name || t.kitchen}
              {product.dietaryTags.length > 0 && ` · ${product.dietaryTags.join(' · ')}`}
            </p>
            <div className="mt-1 flex items-start justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold leading-tight">{product.name}</h2>
              <span className="font-mono text-lg font-semibold tabular-nums shrink-0">
                {formatMoney(product.price)}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#635C54] dark:text-[#A8A095] leading-relaxed">
              {product.description}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#635C54] dark:text-[#A8A095]">
              <p className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {t.preparedFreshIn}
                {product.prepTimeMin} {t.minLabel}
              </p>
              {restaurant?.phone && (
                <a
                  href={buildWhatsAppLink(
                    restaurant.phone,
                    `Salaam ${restaurant.name}, su'aal ku saabsan ${product.name}`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {t.whatsappLabel}
                </a>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-9 h-9 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] flex items-center justify-center hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="font-mono text-sm font-semibold tabular-nums w-6 text-center">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(20, q + 1))}
                aria-label="Increase quantity"
                className="w-9 h-9 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] flex items-center justify-center hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622]"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!product.isAvailable}
              onClick={() => {
                onAddToCart(product, qty);
                onClose();
              }}
              className="flex-1 rounded-lg bg-[#FF5722] hover:bg-[#E64A19] disabled:opacity-40 text-white text-sm font-semibold py-2.5 px-4 transition-colors"
            >
              {product.isAvailable
                ? `${t.addToBasket} ${qty} ${t.toBasket} · ${formatMoney(product.price * qty)}`
                : t.soldOut}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
