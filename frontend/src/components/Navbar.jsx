import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShoppingCart, User, LogOut, X, Search, Home as HomeIcon, ShoppingBag } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { Button } from './ui/button';
import settingsService from '../services/settings.service';
import apiClient from '../services/core/apiClient';
import api, { formatImageUrl, FALLBACK_FOIL_IMAGE } from '../utils/api';
import { getProductPricing } from '../utils/productPricing';

const Navbar = () => {
  const { user, logout, isAdmin, isSuperAdmin } = useAuth();
  const { cartItemCount } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [hoveredPath, setHoveredPath] = React.useState(null);
  const [themeMode, setThemeMode] = React.useState(() => localStorage.getItem('themeMode') || 'dark');

  React.useEffect(() => {
    const handleThemeToggle = (e) => {
      setThemeMode(e.detail);
    };
    window.addEventListener('theme-toggle', handleThemeToggle);
    return () => window.removeEventListener('theme-toggle', handleThemeToggle);
  }, []);
  const [isSearchOpen, setIsSearchOpen] = React.useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchResults, setSearchResults] = React.useState([]);
  const [allProducts, setAllProducts] = React.useState([]);
  const [isSearching, setIsSearching] = React.useState(false);
  const [showDropdown, setShowDropdown] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const searchRef = React.useRef(null);
  const mobileSearchRef = React.useRef(null);
  const debounceRef = React.useRef(null);
  // FIX BUG-18: Use startsWith so /dashboard/orders, /dashboard/wallet etc.
  // are all correctly identified as dashboard pages, not just /dashboard exactly.
  const isDashboard = location.pathname.startsWith('/dashboard');

  // Sync search query from URL params
  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get('search') || '';
    setSearchQuery(q);
    if (q) {
      setIsSearchOpen(true);
    }
  }, [location.search]);

  // Fetch products for live search
  React.useEffect(() => {
    const loadProducts = async () => {
      try {
        // First try to get from cache
        const cachedResponse = apiClient.getCachedDataSync('/products');
        if (cachedResponse?.data?.items?.length) {
          setAllProducts(cachedResponse.data.items);
          return;
        }
        // Otherwise fetch
        const response = await api.getProducts();
        if (response?.data?.items) {
          setAllProducts(response.data.items);
        }
      } catch (err) {
        console.error('Failed to load products for search:', err);
      }
    };
    loadProducts();
  }, []);

  // Live search with debounce
  React.useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!searchQuery.trim()) {
      setSearchResults([]);
      setShowDropdown(false);
      setActiveIndex(-1);
      return;
    }

    setIsSearching(true);
    debounceRef.current = setTimeout(() => {
      const q = searchQuery.toLowerCase().trim();
      const results = allProducts.filter(p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      ).slice(0, 6);

      setSearchResults(results);
      setShowDropdown(true);
      setActiveIndex(-1);
      setIsSearching(false);
    }, 200);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchQuery, allProducts]);

  // Close dropdown on click outside
  React.useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        searchRef.current && !searchRef.current.contains(e.target) &&
        mobileSearchRef.current && !mobileSearchRef.current.contains(e.target)
      ) {
        setShowDropdown(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        // Don't close desktop search if mobile is the target
        if (!mobileSearchRef.current || !mobileSearchRef.current.contains(e.target)) {
          setShowDropdown(false);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdown when navigating away
  React.useEffect(() => {
    setShowDropdown(false);
    setIsSearchOpen(false);
    setIsMobileSearchOpen(false);
    setIsMenuOpen(false);
  }, [location.pathname]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/shop?search=${encodeURIComponent(searchQuery.trim())}`);
      setShowDropdown(false);
      setIsMobileSearchOpen(false);
      setIsSearchOpen(false);
    }
  };

  const handleProductClick = (productId) => {
    setShowDropdown(false);
    setSearchQuery('');
    setIsSearchOpen(false);
    setIsMobileSearchOpen(false);
    navigate(`/product/${productId}`);
  };

  const handleKeyDown = (e) => {
    if (!showDropdown || searchResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => (prev < searchResults.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => (prev > 0 ? prev - 1 : searchResults.length - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleProductClick(searchResults[activeIndex].id);
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
      setIsSearchOpen(false);
    }
  };

  const closeSearch = () => {
    setIsSearchOpen(false);
    setShowDropdown(false);
    setSearchQuery('');
    setSearchResults([]);
  };

  // Search results dropdown component
  const SearchDropdown = ({ results, isSearching: searching, query, isMobile }) => {
    if (!query.trim()) return null;
    if (!showDropdown) return null;

    return (
      <div
        className={`absolute left-0 right-0 bg-[#0a0f0c] border border-white/10 rounded-xl shadow-2xl overflow-hidden z-[100] ${
          isMobile ? 'top-full mt-1' : 'top-full mt-2'
        }`}
        style={{ maxHeight: '380px', overflowY: 'auto' }}
      >
        {searching ? (
          <div className="px-4 py-6 text-center">
            <div className="inline-block w-5 h-5 border-2 border-[#25d958]/30 border-t-[#25d958] rounded-full animate-spin"></div>
            <p className="text-white/50 text-xs mt-2">Searching...</p>
          </div>
        ) : results.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <Search className="w-6 h-6 text-white/20 mx-auto mb-2" />
            <p className="text-white/50 text-xs">No products found for "{query}"</p>
            <button
              onClick={handleSearchSubmit}
              className="mt-3 text-[#25d958] text-xs font-semibold hover:underline"
            >
              Search in Shop →
            </button>
          </div>
        ) : (
          <>
            {results.map((product, index) => {
              const { displayPrice, basePrice, hasOffer } = getProductPricing(product);
              return (
                <button
                  key={product.id}
                  onClick={() => handleProductClick(product.id)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all border-b border-white/5 last:border-0 ${
                    activeIndex === index
                      ? 'bg-[#25d958]/10'
                      : 'hover:bg-white/5'
                  }`}
                >
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-white/5 flex-shrink-0 border border-white/10">
                    <img
                      src={formatImageUrl(product.image_url)}
                      alt={product.name}
                      className="w-full h-full object-cover"
                      onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_FOIL_IMAGE; }}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{product.name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[#25d958] text-xs font-bold">₹{displayPrice}</span>
                      {hasOffer && (
                        <span className="text-white/30 text-[10px] line-through">₹{basePrice}</span>
                      )}
                      {product.category && (
                        <span className="text-white/30 text-[10px] font-medium">• {product.category}</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            <button
              onClick={handleSearchSubmit}
              className="w-full px-4 py-3 text-center text-[#25d958] text-xs font-bold hover:bg-[#25d958]/10 transition-all border-t border-white/10"
            >
              View all results for "{query}" →
            </button>
          </>
        )}
      </div>
    );
  };

  // Banner dynamic config state
  const [bannerConfig, setBannerConfig] = React.useState({
    text1: 'Durga Shakti Foils: Premium Packing Solutions',
    text2: '',
    timer_enabled: false,
    timer_target: ''
  });
  const [timerText, setTimerText] = React.useState('');

  React.useEffect(() => {
    let active = true;
    const fetchBanner = async () => {
      try {
        const data = await settingsService.getPublicSettings();
        if (data && data.scrolling_banner && active) {
          setBannerConfig(data.scrolling_banner);
        }
      } catch (err) {
        console.error("Failed to load banner settings in Navbar:", err);
      }
    };
    fetchBanner();
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    if (!bannerConfig.timer_enabled || !bannerConfig.timer_target) {
      setTimerText('');
      return;
    }

    const updateTimer = () => {
      const difference = +new Date(bannerConfig.timer_target) - +new Date();
      if (difference <= 0) {
        setTimerText('Ended');
        return;
      }

      const days = Math.floor(difference / (1000 * 60 * 60 * 24));
      const hours = Math.floor((difference / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((difference / 1000 / 60) % 60);
      const seconds = Math.floor((difference / 1000) % 60);

      const parts = [];
      if (days > 0) parts.push(`${days}d`);
      if (hours > 0 || days > 0) parts.push(`${hours}hr`);
      if (minutes > 0 || hours > 0 || days > 0) parts.push(`${minutes}mins`);
      parts.push(`${seconds}secs`);
      setTimerText(parts.join(' '));
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [bannerConfig.timer_enabled, bannerConfig.timer_target]);

  const hasEdgeEmoji = (str) => {
    if (!str) return false;
    try {
      const regexStart = /^[\s\p{Emoji_Presentation}\p{Extended_Pictographic}✨🌟🕉️🛡️🍃👑💎🎉⏳🔥⚡🎁🚀💰🎊]/u;
      const regexEnd = /[\p{Emoji_Presentation}\p{Extended_Pictographic}✨🌟🕉️🛡️🍃👑💎🎉⏳🔥⚡🎁🚀💰🎊]\s*$/u;
      return regexStart.test(str) || regexEnd.test(str);
    } catch {
      const fallbackStart = /^[\s\uD800-\uDBFF\uDC00-\uDFFF✨🌟🕉️🛡️🍃👑💎🎉⏳🔥⚡🎁🚀💰🎊]/;
      const fallbackEnd = /[\uD800-\uDBFF\uDC00-\uDFFF✨🌟🕉️🛡️🍃👑💎🎉⏳🔥⚡🎁🚀💰🎊]\s*$/;
      return fallbackStart.test(str) || fallbackEnd.test(str);
    }
  };

  const getDisplayTexts = () => {
    const t1 = bannerConfig.text1 || "Durga Shakti Foils: Premium Packing Solutions";
    let t2 = bannerConfig.text2 || "";

    if (t2.includes("{timer}")) {
      t2 = t2.replace("{timer}", timerText || "...");
    } else if (timerText && bannerConfig.timer_enabled) {
      t2 = `${t2} ${timerText}`;
    }

    return { t1, t2 };
  };

  const { t1, t2 } = getDisplayTexts();
  const bannerItems = React.useMemo(() => {
    const list = [];
    for (let i = 0; i < 8; i++) {
      list.push({ text: t1, id: `t1-${i}`, hasEmoji: hasEdgeEmoji(t1) });
      if (t2) {
        list.push({ text: t2, id: `t2-${i}`, hasEmoji: hasEdgeEmoji(t2) });
      }
    }
    return list;
  }, [t1, t2]);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <>
      <nav aria-label="Main navigation" className="sticky top-0 z-50 border-b border-white/10 bg-[#030504] text-white shadow-[0_16px_40px_rgba(0,0,0,0.22)]">
        <div className="w-full bg-[#030504] text-white overflow-hidden py-2 relative border-b border-white/10">
          <div className="flex whitespace-nowrap animate-marquee">
            <div className="flex">
              {bannerItems.map((item, _index) => {
                const showFavicon = bannerConfig.use_favicon !== false;
                return (
                  <span key={item.id} className="text-[10px] font-black uppercase tracking-[0.2em] px-16 border-r border-white/10 flex items-center gap-3">
                    {showFavicon && (
                       <img src="/favicon.webp" alt="Durga Maa" className="w-4 h-4 object-contain drop-shadow-sm brightness-0 invert" onError={(e) => { e.target.style.display = 'none'; }} />
                    )}
                    {item.text}
                  </span>
                );
              })}
            </div>
            <div className="flex">
              {bannerItems.map((item, _index) => {
                const showFavicon = bannerConfig.use_favicon !== false;
                return (
                  <span key={`dup-${item.id}`} className="text-[10px] font-black uppercase tracking-[0.2em] px-16 border-r border-white/10 flex items-center gap-3">
                    {showFavicon && (
                       <img src="/favicon.webp" alt="Durga Maa" className="w-4 h-4 object-contain drop-shadow-sm brightness-0 invert" onError={(e) => { e.target.style.display = 'none'; }} />
                    )}
                    {item.text}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
        
        <div className="w-full px-4 md:px-8 lg:px-12">
          <div className="flex items-center justify-between h-16">
            {/* Left Group: Logo */}
            <div className="flex items-center gap-2">
              <Link to="/" className="flex items-center gap-2 py-2 h-14 no-underline" data-testid="navbar-logo">
                <img
                  src="/favicon.webp"
                  alt="Durga Maa"
                  className="h-9 w-9 object-contain shrink-0"
                />
                <span className="flex flex-col leading-none gap-[2px]">
                  <span className="font-serif font-bold text-white tracking-tight" style={{ fontSize: '15px', letterSpacing: '-0.01em' }}>Durga Shakti Foils</span>
                  <span className="italic font-inter" style={{ fontSize: '9.5px', letterSpacing: '0.02em', color: themeMode === 'light' ? '#006e1b' : 'rgba(37, 217, 88, 0.8)' }}>Wrap Purity, Seal Freshness</span>
                </span>
              </Link>
            </div>

            {/* Right Group: Nav Links (Towards Left of Search) + Search, Cart, Account */}
            <div className="hidden md:flex items-center gap-5 lg:gap-7 font-inter">
              {/* 21st.dev Text-Only Animated Hover-Sliding Underline Navigation */}
              <div 
                className="flex items-center gap-1 font-sans relative mr-2"
                onMouseLeave={() => setHoveredPath(null)}
              >
                {[
                  { name: 'Shop', path: '/shop', testId: 'navbar-shop-link' },
                  { name: 'About Us', path: '/about' },
                  { name: 'Contact Us', path: '/contact' }
                ].map((link) => {
                  const isActive = location.pathname === link.path || (link.path !== '/' && location.pathname.startsWith(link.path));
                  const isHovered = hoveredPath === link.path;
                  const isTargeted = hoveredPath ? isHovered : isActive;

                  return (
                    <Link
                      key={link.path}
                      to={link.path}
                      onMouseEnter={() => setHoveredPath(link.path)}
                      data-testid={link.testId}
                      className={`relative px-4 py-2 text-sm font-semibold transition-colors duration-200 ${
                        isTargeted 
                          ? (themeMode === 'light' ? 'text-[#006e1b] font-bold' : 'text-[#25d958] font-bold') 
                          : (themeMode === 'light' ? 'text-slate-700 hover:text-[#006e1b]' : 'text-slate-200 hover:text-[#25d958]')
                      }`}
                    >
                      <span className="relative z-10">{link.name}</span>
                      {isTargeted && (
                        <motion.div
                          layoutId="desktopNavHoverUnderline"
                          className={`absolute bottom-0 left-3 right-3 h-0.5 rounded-full ${
                            themeMode === 'light' 
                              ? 'bg-[#006e1b] shadow-[0_0_8px_rgba(0,110,27,0.4)]' 
                              : 'bg-[#25d958] shadow-[0_0_12px_rgba(37,217,88,0.6)]'
                          }`}
                          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            {/* Search Input / Toggle */}
            <div className="relative" ref={searchRef}>
              {isSearchOpen ? (
                <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                  <div className="absolute left-2.5 flex items-center pointer-events-none">
                    <Search className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <input
                    type="text"
                    aria-label="Search products"
                    placeholder="Search products..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onFocus={() => { if (searchQuery.trim()) setShowDropdown(true); }}
                    className="w-48 lg:w-56 h-9 bg-[#131B17] text-white placeholder-slate-500 text-xs pl-8 pr-7 rounded-lg border border-[#26322B] focus:outline-none focus:border-[#25d958] focus:ring-1 focus:ring-[#25d958]/20 transition-all font-semibold"
                    autoFocus
                  />
                  <button type="button" onClick={closeSearch} aria-label="Close search" className="absolute right-2 p-1 text-slate-450 hover:text-slate-700 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>

                  {/* Live Search Dropdown */}
                  <SearchDropdown
                    results={searchResults}
                    isSearching={isSearching}
                    query={searchQuery}
                    isMobile={false}
                  />
                </form>
              ) : (
                <button
                  aria-label="Search products"
                  onClick={() => setIsSearchOpen(true)}
                  className="p-2 text-white transition-all hover:text-[#25d958] hover:bg-white/5 rounded-lg"
                >
                  <Search className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Unconditional Cart Link */}
            <Link
              to="/cart"
              aria-label={cartItemCount > 0 ? `Shopping cart, ${cartItemCount} item${cartItemCount === 1 ? '' : 's'}` : 'Shopping cart'}
              className="relative text-white hover:text-[#25d958] transition-colors"
              data-testid="navbar-cart-link"
            >
              <ShoppingCart className="w-5 h-5" aria-hidden="true" />
              {cartItemCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-2 -right-2 bg-[#25d958] text-black text-[9px] font-black rounded-full w-4 h-4 flex items-center justify-center"
                  data-testid="cart-item-count"
                >
                  {cartItemCount}
                </span>
              )}
            </Link>

            {/* Unconditional Dashboard/Login Link */}
            <Link
              to={user ? (isAdmin ? (isSuperAdmin ? "/superadmin/dashboard" : "/admin/dashboard") : "/dashboard") : "/login"}
              aria-label={user ? (isAdmin ? (isSuperAdmin ? "Super Admin Panel" : "Admin Panel") : "Customer Dashboard") : "Login / Register"}
              className="text-white hover:text-[#25d958] transition-colors"
              data-testid="navbar-dashboard-link"
            >
              <User className="w-5 h-5" aria-hidden="true" />
            </Link>

            {/* Logout/Login Button */}
            {user ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className="h-10 px-4 rounded-lg text-white hover:bg-white/10 hover:text-[#25d958]"
                data-testid="navbar-logout-button"
              >
                <LogOut className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                onClick={() => navigate('/login')}
                className="bg-[#39c653] text-white hover:bg-[#48d862] h-10 px-6 rounded-lg font-semibold"
                data-testid="navbar-login-button"
              >
                Login
              </Button>
            )}
          </div>

          {/* Mobile Actions and Toggle - Removed on client/customer view as they are present in the bottom navigation */}
          {isDashboard ? (
            <div className="md:hidden w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-primary font-black text-xs">
              {user?.full_name?.charAt(0) || 'U'}
            </div>
          ) : null}
        </div>

        {/* Mobile Search Dropdown */}
        {isMobileSearchOpen && (
          <div className="md:hidden py-3 border-t border-white/10 relative" ref={mobileSearchRef}>
            <form onSubmit={handleSearchSubmit} className="relative flex items-center w-full">
              <div className="absolute left-3.5 flex items-center pointer-events-none">
                <Search className="w-4 h-4 text-slate-400" />
              </div>
              <input
                type="text"
                aria-label="Search products"
                placeholder="Search products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => { if (searchQuery.trim()) setShowDropdown(true); }}
                className="w-full h-10 bg-[#131B17] text-white placeholder-slate-500 text-sm pl-10 pr-9 rounded-lg border border-[#26322B] focus:outline-none focus:border-[#25d958]"
                autoFocus
              />
              <button type="button" onClick={closeSearch} aria-label="Close search" className="absolute right-2.5 p-1 text-slate-450 hover:text-slate-700 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </form>

            {/* Mobile Live Search Dropdown */}
            <SearchDropdown
              results={searchResults}
              isSearching={isSearching}
              query={searchQuery}
              isMobile={true}
            />
          </div>
        )}

        {/* Mobile Menu */}
        {isMenuOpen && (
          <div className="md:hidden py-6 border-t border-white/10 flex flex-col gap-6 animate-in slide-in-from-top duration-300 font-inter">
            <Link to="/shop" onClick={() => setIsMenuOpen(false)} className="text-lg font-bold text-white px-2">Shop</Link>
            <Link to="/about" onClick={() => setIsMenuOpen(false)} className="text-lg font-bold text-white px-2">About Us</Link>
            <Link to="/contact" onClick={() => setIsMenuOpen(false)} className="text-lg font-bold text-white px-2">Contact Us</Link>

            {user ? (
              <>
                <Link to="/cart" onClick={() => setIsMenuOpen(false)} className="text-lg font-bold text-white px-2 flex items-center gap-2">
                  Cart ({cartItemCount})
                </Link>
                <Link to={isAdmin ? (isSuperAdmin ? "/superadmin/dashboard" : "/admin/dashboard") : "/dashboard"} onClick={() => setIsMenuOpen(false)} className="text-lg font-bold text-white px-2">
                  Dashboard
                </Link>
                <button 
                  onClick={() => { handleLogout(); setIsMenuOpen(false); }}
                  className="text-lg font-bold text-rose-600 px-2 text-left"
                >
                  Logout
                </button>
              </>
            ) : (
              <Button
                onClick={() => { navigate('/login'); setIsMenuOpen(false); }}
                className="bg-[#39c653] text-white w-full py-4 text-base font-bold rounded-lg"
              >
                Login / Register
              </Button>
            )}
          </div>
        )}
      </div>
    </nav>

    {/* 21st.dev Mobile Nav Dock Pill (Pinned at Bottom Base with Sliding Indicator) */}
    <nav aria-label="Mobile navigation" className="fixed bottom-0 inset-x-0 z-50 md:hidden">
      <div className={`border-t backdrop-blur-xl px-3 py-2 flex items-center justify-around shadow-[0_-8px_30px_rgba(0,0,0,0.5)] transition-all duration-300 ${
        themeMode === 'light'
          ? 'bg-white/95 border-slate-200 text-slate-800'
          : 'bg-[#07130e]/95 border-white/15 text-white'
      }`}>
        {[
          { name: 'Home', path: '/', icon: HomeIcon, type: 'link' },
          { name: 'Shop', path: '/shop', icon: ShoppingBag, type: 'link' },
          { name: 'Search', icon: Search, type: 'search' },
          { name: 'Cart', path: '/cart', icon: ShoppingCart, type: 'cart' },
          {
            name: user ? 'Account' : 'Login',
            path: user ? (isAdmin ? (isSuperAdmin ? "/superadmin/dashboard" : "/admin/dashboard") : "/dashboard") : "/login",
            icon: User,
            type: 'link'
          }
        ].map((item, idx) => {
          const Icon = item.icon;
          const isActive = item.type === 'search'
            ? isMobileSearchOpen
            : location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));

          if (item.type === 'search') {
            return (
              <button
                key="mobile-search-dock"
                aria-label={isMobileSearchOpen ? 'Close search' : 'Search products'}
                aria-expanded={isMobileSearchOpen}
                onClick={() => {
                  if (isMobileSearchOpen) {
                    closeSearch();
                  } else {
                    setIsMobileSearchOpen(true);
                    setIsMenuOpen(false);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                className={`relative flex-1 flex flex-col items-center justify-center py-2 px-2 rounded-full text-[10px] font-bold transition-all duration-200 ${
                  isActive ? 'text-primary' : (themeMode === 'light' ? 'text-slate-600 hover:text-slate-900' : 'text-slate-300 hover:text-white')
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="mobileActiveDockPill"
                    className="absolute inset-0 rounded-full bg-primary/20 border border-primary/40"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  />
                )}
                <Icon className="w-5 h-5 relative z-10" />
                <span className="relative z-10 mt-0.5">{isMobileSearchOpen ? 'Close' : 'Search'}</span>
              </button>
            );
          }

          return (
            <Link
              key={item.path || idx}
              to={item.path}
              aria-label={item.type === 'cart' && cartItemCount > 0 ? `${item.name}, ${cartItemCount} item${cartItemCount === 1 ? '' : 's'}` : item.name}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex-1 flex flex-col items-center justify-center py-2 px-2 rounded-full text-[10px] font-bold transition-all duration-200 ${
                isActive ? 'text-primary' : (themeMode === 'light' ? 'text-slate-600 hover:text-slate-900' : 'text-slate-300 hover:text-white')
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="mobileActiveDockPill"
                  className="absolute inset-0 rounded-full bg-primary/20 border border-primary/40"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              <div className="relative z-10">
                <Icon className="w-5 h-5" aria-hidden="true" />
                {item.type === 'cart' && cartItemCount > 0 && (
                  <span aria-hidden="true" className="absolute -top-1 -right-2 bg-primary text-black text-[9px] font-black rounded-full w-4 h-4 flex items-center justify-center shadow-md">
                    {cartItemCount}
                  </span>
                )}
              </div>
              <span className="relative z-10 mt-0.5" aria-hidden="true">{item.name}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  </>
);
};

export default Navbar;
