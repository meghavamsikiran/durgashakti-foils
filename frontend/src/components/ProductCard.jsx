import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ShoppingCart, Heart, Trash2, Plus, Minus, Bell, X, Ticket, Star } from 'lucide-react';
import { Button } from './ui/button';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'sonner';
import api, { getProductImage, FALLBACK_FOIL_IMAGE } from '../utils/api';
import { getProductPricing } from '../utils/productPricing';
import { getProductBadge } from '../utils/productBadges';

const ProductCard = ({ product }) => {
  const navigate = useNavigate();
  const { cart, addToCart, updateCartItem, removeFromCart } = useCart();
  const { user, refreshUser } = useAuth();
  const [_loading, _setLoading] = React.useState(false);
  const [_wishlisting, _setWishlisting] = React.useState(false);
  
  // Custom states
  const [showRemoveModal, setShowRemoveModal] = React.useState(false);
  const { basePrice, displayPrice, hasOffer, discountPercent } = getProductPricing(product);
  const isUnavailable = Number(product.stock_quantity) <= 0 || product.in_stock === false;
  const primaryCoupon = Array.isArray(product.applicable_coupons) ? product.applicable_coupons[0] : null;
  
  const cartItem = cart?.items?.find(item => String(item.product_id) === String(product.id));
  const currentQty = cartItem ? cartItem.quantity : 0;
  
  // Synchronous local state for zero-latency clicks
  const [qty, setQty] = React.useState(0);

  React.useEffect(() => {
    setQty(currentQty);
  }, [currentQty]);

  const triggerUpdatedBanner = () => {
    toast.success('Quantity updated', {
      id: `qty-update-${product.id}`,
      action: {
        label: 'Go to cart',
        onClick: () => navigate('/cart')
      }
    });
  };

  const activeTag = getProductBadge(product, discountPercent);
  const actualWishlisted = user?.wishlist?.some(item => item.product_id === product.id);
  const [optimisticWishlist, setOptimisticWishlist] = React.useState(null);

  const formatCouponValue = (coupon) => {
    if (coupon.discount_type === 'percentage') return `${Number(coupon.discount_value || 0)}% OFF`;
    if (coupon.discount_type === 'flat') return `SAVE Rs ${Number(coupon.discount_value || 0)}`;
    return 'FREE SHIPPING';
  };

  React.useEffect(() => {
    setOptimisticWishlist(actualWishlisted);
  }, [actualWishlisted]);

  const isWishlisted = optimisticWishlist !== null ? optimisticWishlist : actualWishlisted;

  const handleToggleWishlist = async (e) => {
    e.stopPropagation();
    if (!user) {
      toast.error('Please login to use wishlist');
      navigate('/login');
      return;
    }

    const previousState = isWishlisted;
    setOptimisticWishlist(!previousState); // Instant visual update
    
    // Show toast notification instantly
    toast.success(previousState ? 'Removed from wishlist' : 'Added to wishlist', {
      id: `wishlist-toast-${product.id}`
    });
    
    try {
      await api.toggleWishlist(product.id);
      refreshUser().catch(() => {});
    } catch {
      setOptimisticWishlist(previousState); // Rollback on failure
      toast.error('Failed to update wishlist', {
        id: `wishlist-toast-${product.id}`
      });
    }
  };

  const handleAddToCart = async (e) => {
    e.stopPropagation();
    
    if (!user) {
      toast.error('Please login to add items to cart');
      navigate('/login');
      return;
    }

    setQty(1); // Synchronous optimistic update
    triggerUpdatedBanner();
    
    try {
      await addToCart(product.id, 1, product);
    } catch (error) {
      setQty(0); // Rollback
      const message = error.response?.data?.detail || 'Failed to add to cart';
      toast.error(message);
    }
  };

  const handleDecrement = async (e) => {
    e.stopPropagation();
    if (qty === 1) {
      setShowRemoveModal(true);
      return;
    }
    
    const nextQty = qty - 1;
    setQty(nextQty); // Synchronous optimistic update
    triggerUpdatedBanner();
    
    try {
      await updateCartItem(product.id, nextQty);
    } catch {
      setQty(qty); // Rollback
      toast.error('Failed to update cart');
    }
  };

  const handleIncrement = async (e) => {
    e.stopPropagation();
    const nextQty = qty + 1;
    if (nextQty > product.stock_quantity) {
      toast.error(`Only ${product.stock_quantity} units available in stock`);
      return;
    }
    
    setQty(nextQty); // Synchronous optimistic update
    triggerUpdatedBanner();
    
    try {
      await updateCartItem(product.id, nextQty);
    } catch {
      setQty(qty); // Rollback
      toast.error('Failed to update cart');
    }
  };

  const handleConfirmRemove = async () => {
    setShowRemoveModal(false);
    setQty(0); // Synchronous optimistic update
    triggerUpdatedBanner();
    
    try {
      await removeFromCart(product.id);
      toast.success('Removed from cart');
    } catch {
      setQty(qty); // Rollback
      toast.error('Failed to remove item');
    }
  };


  const getCustomBadgeStyle = (tag) => {
    const t = String(tag).toUpperCase();
    if (t.includes('TRENDING')) return 'bg-[#F97316] text-white';
    if (t.includes('HOT DEAL') || t.includes('HOT')) return 'bg-[#EF4444] text-white';
    if (t.includes('FEATURED')) return 'bg-[#A855F7] text-white';
    if (t.includes('EXTRA STRENGTH') || t.includes('STRENGTH')) return 'bg-[#1E293B] text-white';
    return 'bg-[#0F5C2E] text-white';
  };

  return (
    <>
      <motion.div
        whileHover={{ y: -4 }}
        transition={{ duration: 0.2 }}
        className="group relative overflow-hidden bg-white dark:bg-[#070b09] border border-slate-200/80 dark:border-[#1f2e26] rounded-2xl hover:shadow-md hover:border-slate-300 dark:hover:border-[#26d968]/40 transition-all duration-300 cursor-pointer flex flex-col h-full"
        role="link"
        tabIndex={0}
        aria-label={`View ${product.name}`}
        onClick={(e) => {
          // Ctrl/Cmd/middle-click opens the product in a new tab, like a normal link.
          if (e.metaKey || e.ctrlKey) { window.open(`/product/${product.id}`, '_blank', 'noopener'); return; }
          navigate(`/product/${product.id}`);
        }}
        onAuxClick={(e) => { if (e.button === 1) window.open(`/product/${product.id}`, '_blank', 'noopener'); }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            navigate(`/product/${product.id}`);
          }
        }}
        data-testid={`product-card-${product.id}`}
      >
        <div className="aspect-square overflow-hidden bg-slate-50 dark:bg-[#0c1310] relative">
          <img
            src={getProductImage(product)}
            alt={product.name}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = FALLBACK_FOIL_IMAGE;
            }}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-103"
            data-testid="product-image"
          />
          
          {/* Wishlist Button */}
          <button
            onClick={handleToggleWishlist}
            aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            aria-pressed={isWishlisted}
            className="absolute top-3 right-3 p-2 rounded-full bg-white/90 dark:bg-[#131B17]/90 border border-slate-200 dark:border-[#26322B] transition-all duration-200 shadow-sm z-10 hover:scale-110 flex items-center justify-center backdrop-blur-sm"
            data-testid="wishlist-toggle"
          >
            <Heart aria-hidden="true" className={`w-4 h-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : 'text-slate-700 dark:text-slate-300'}`} />
          </button>

          {/* Active Tag */}
          {activeTag && (
            <div className={`absolute top-3 left-3 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded z-10 shadow-sm ${getCustomBadgeStyle(activeTag)}`}>
              {activeTag}
            </div>
          )}

          {primaryCoupon && (
            <div
              className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-500/40 bg-white/95 dark:bg-[#0c1310]/95 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 shadow-sm backdrop-blur-sm hover:bg-emerald-50/95 dark:hover:bg-[#131B17]/95 transition-all select-none"
              data-testid="product-coupon-badge"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Ticket className="w-3.5 h-3.5 text-emerald-600 dark:text-[#25D958] shrink-0" />
                <span className="min-w-0 truncate">Coupon <span className="font-mono text-emerald-600 dark:text-[#25D958] font-extrabold">{primaryCoupon.code}</span></span>
              </div>
              <span className="shrink-0 rounded bg-emerald-600 dark:bg-[#25D958] px-2 py-0.5 text-[9px] font-extrabold text-white dark:text-black shadow-sm tracking-wide">
                {formatCouponValue(primaryCoupon)}
              </span>
            </div>
          )}

          {isUnavailable && (
            <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-10 backdrop-blur-[1px]">
              <span className="bg-destructive text-white px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg shadow-md">Out of Stock</span>
            </div>
          )}
        </div>

        <div className="p-5 flex flex-col justify-between flex-1">
          <div>
            <div className="mb-3 flex flex-wrap gap-2 items-center">
              {(product.size || product.thickness) && (
                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#131B17] border border-transparent dark:border-[#26322B] px-2.5 py-1 rounded">
                  {[product.size, product.thickness].filter(Boolean).join('  |  ')}
                </span>
              )}
              {hasOffer && (
                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-transparent dark:border-rose-900/40 px-2 py-1 rounded">
                  -{discountPercent}%
                </span>
              )}
            </div>
            
            <h3 className="font-bold text-sm md:text-base font-manrope text-slate-900 dark:text-white mb-1.5 line-clamp-2 hover:text-[#0F5C2E] dark:hover:text-[#26d968] transition-colors" data-testid="product-name">
              {product.name}
            </h3>

            <div className="flex items-center gap-1 mb-2">
              <div className="flex items-center">
                {[...Array(5)].map((_, i) => (
                  <Star 
                    key={i} 
                    className={`w-3.5 h-3.5 ${i < Math.round(Number(product.review_count || 0) === 0 ? 0 : Number(product.rating_average || 0)) 
                      ? 'text-amber-400 fill-amber-400' 
                      : 'text-slate-300 dark:text-slate-700'}`} 
                  />
                ))}
              </div>
              <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 font-mono">({product.review_count || 0})</span>
            </div>
            
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2 font-inter mb-4">
              {product.description}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mt-auto">
              <div className="flex flex-col gap-0.5 min-w-0">
                {hasOffer ? (
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white font-manrope leading-none" data-testid="product-price">
                      ₹{displayPrice}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 line-through font-semibold">
                      ₹{basePrice}
                    </span>
                  </div>
                ) : (
                  <span className="text-lg font-extrabold text-slate-900 dark:text-white font-manrope leading-none" data-testid="product-price">
                    ₹{displayPrice}
                  </span>
                )}
              </div>
            </div>
            <div className="pt-4" onClick={(e) => e.stopPropagation()}>
              {isUnavailable ? (
                <Button
                  onClick={(e) => { e.stopPropagation(); toast.success('🔔 We will email you once this item is back in stock!'); }}
                  className="w-full border border-slate-200 dark:border-[#26322B] bg-white dark:bg-[#131B17] hover:bg-slate-50 dark:hover:bg-[#19231F] text-slate-700 dark:text-slate-300 h-10 rounded-lg font-bold transition-all shadow-sm text-[10px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bell className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                  NOTIFY ME
                </Button>
              ) : qty > 0 ? (
                <div className="flex items-center justify-between border border-slate-200 dark:border-[#26322B] bg-white dark:bg-[#131B17] rounded-lg h-10 w-full px-3.5 shadow-sm hover:border-[#0F5C2E]/50 dark:hover:border-[#26d968]/50 transition-all select-none" role="group" aria-label={`Quantity for ${product.name}`}>
                  <button
                    onClick={handleDecrement}
                    aria-label={qty === 1 ? `Remove ${product.name} from cart` : `Decrease quantity of ${product.name}`}
                    className="h-full flex items-center justify-center text-slate-400 dark:text-slate-400 hover:text-rose-600 transition-colors focus:outline-none cursor-pointer"
                    data-testid={`decrease-quantity-${product.id}`}
                  >
                    {qty === 1 ? (
                      <Trash2 aria-hidden="true" className="w-4 h-4 text-slate-400 hover:text-rose-600 transition-colors" />
                    ) : (
                      <Minus aria-hidden="true" className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                  <span className="font-bold text-slate-800 dark:text-slate-100 text-xs font-mono tracking-wider" aria-live="polite" aria-atomic="true">
                    {qty} IN CART
                  </span>
                  <button
                    onClick={handleIncrement}
                    aria-label={`Increase quantity of ${product.name}`}
                    className="h-full flex items-center justify-center text-slate-400 hover:text-[#0F5C2E] dark:hover:text-[#26d968] transition-colors focus:outline-none cursor-pointer"
                    data-testid={`increase-quantity-${product.id}`}
                  >
                    <Plus aria-hidden="true" className="w-4 h-4 text-slate-400" />
                  </button>
                </div>
              ) : (
                <Button
                  onClick={handleAddToCart}
                  className="w-full bg-[#0F5C2E] dark:bg-[#006e1b] hover:bg-[#0c4a24] dark:hover:bg-[#005a14] text-white h-10 rounded-lg font-bold transition-all flex items-center justify-center gap-2 shadow-sm text-xs cursor-pointer active:scale-95"
                  data-testid="add-to-cart-button"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  ADD TO CART
                </Button>
              )}
            </div>
          </div>
        </div>

      </motion.div>

      {/* Remove Item Confirmation Modal */}
      <AnimatePresence>
        {showRemoveModal && (
          <div role="dialog" aria-modal="true" aria-labelledby="pc-remove-modal-title" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in font-sans" onClick={() => setShowRemoveModal(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-card text-card-foreground border border-border max-w-sm w-full p-6 rounded-2xl shadow-2xl relative"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setShowRemoveModal(false)}
                aria-label="Close dialog"
                className="absolute top-4 right-4 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <X aria-hidden="true" className="w-5 h-5" />
              </button>

              <h3 id="pc-remove-modal-title" className="text-foreground font-bold text-xl tracking-wide mb-2 font-sans">
                REMOVE ITEM?
              </h3>

              <p className="text-muted-foreground text-sm mb-6 font-medium">
                Are you sure you want to remove this item from your cart?
              </p>

              <div className="flex flex-col gap-2">
                <button
                  onClick={() => setShowRemoveModal(false)}
                  autoFocus
                  className="w-full bg-secondary text-secondary-foreground hover:opacity-90 font-bold py-3 rounded-xl text-center transition-all tracking-wide text-sm cursor-pointer"
                >
                  GO BACK
                </button>
                <button
                  onClick={handleConfirmRemove}
                  className="w-full bg-destructive text-destructive-foreground hover:opacity-90 font-bold py-3 rounded-xl text-center transition-all tracking-wide text-sm cursor-pointer"
                >
                  REMOVE ITEM
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ProductCard;
