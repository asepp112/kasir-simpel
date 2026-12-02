import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  UtensilsCrossed,
  Coffee,
  Egg,
  Package,
  X,
  Check,
  Search,
} from 'lucide-react';
import type { Product, ProductCategory } from '../types';
import {
  formatRupiah,
  isSafeMediaUrl,
  PRODUCT_CATEGORIES,
} from '../utils/posLogic';

interface MenuManagerProps {
  products: Product[];
  onCreateProduct: (payload: {
    name: string;
    price: number;
    costPrice?: number;
    category: ProductCategory;
    imageUrl?: string;
  }) => Promise<void>;
  onUpdateProduct: (
    productId: string,
    updates: {
      name?: string;
      price?: number;
      costPrice?: number;
      category?: ProductCategory;
      imageUrl?: string;
      outOfStock?: boolean;
    },
  ) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
}

const PRESET_IMAGES = [
  {
    label: 'Indomie Goreng',
    url: '/src/assets/images/indomie_goreng_1795518594992.jpg',
  },
  {
    label: 'Indomie Rebus Telur',
    url: '/src/assets/images/indomie_rebus_telur_1795518596181.jpg',
  },
  {
    label: 'Es Teh Manis',
    url: '/src/assets/images/es_teh_manis_1795518595981.jpg',
  },
  {
    label: 'Kopi Hitam',
    url: '/src/assets/images/kopi_hitam_1795518597225.jpg',
  },
  {
    label: 'Gorengan',
    url: '/src/assets/images/gorengan_platter_1795518597142.jpg',
  },
];

export const MenuManager: React.FC<MenuManagerProps> = ({
  products,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    'Semua' | ProductCategory
  >('Semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Makanan');
  const [imageUrl, setImageUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat =
        selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchesQuery = !q || p.name.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [products, searchQuery, selectedCategory]);

  const parsedPrice = parseInt(price.replace(/\D/g, ''), 10) || 0;
  const parsedCostPrice = parseInt(costPrice.replace(/\D/g, ''), 10) || 0;
  const unitMargin = Math.max(0, parsedPrice - parsedCostPrice);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setPrice('');
    setCostPrice('');
    setCategory('Makanan');
    setImageUrl('');
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setName(product.name);
    setPrice(String(product.price));
    setCostPrice(product.costPrice ? String(product.costPrice) : '');
    setCategory(product.category);
    setImageUrl(product.imageUrl);
    setError('');
    setModalOpen(true);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setError('Ukuran foto maksimal 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numericPrice = parseInt(price.replace(/\D/g, ''), 10);
    const numericCost = costPrice.trim()
      ? parseInt(costPrice.replace(/\D/g, ''), 10)
      : 0;
    if (!name.trim()) {
      setError('Nama barang / menu wajib diisi.');
      return;
    }
    if (!numericPrice || numericPrice <= 0) {
      setError('Harga jual harus lebih dari Rp 0.');
      return;
    }

    setSaving(true);
    try {
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, {
          name: name.trim(),
          price: numericPrice,
          costPrice: Number.isFinite(numericCost) ? numericCost : 0,
          category,
          imageUrl: imageUrl.trim(),
        });
      } else {
        await onCreateProduct({
          name: name.trim(),
          price: numericPrice,
          costPrice: Number.isFinite(numericCost) ? numericCost : 0,
          category,
          imageUrl: imageUrl.trim(),
        });
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStock = async (product: Product) => {
    setActionError('');
    setTogglingId(product.id);
    try {
      await onUpdateProduct(product.id, { outOfStock: !product.outOfStock });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal mengubah status stok.',
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (productId: string) => {
    setActionError('');
    try {
      await onDeleteProduct(productId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal menghapus barang.',
      );
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Kelola Barang &amp; Menu Jualan
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Tambah, edit harga jual, catat harga modal (HPP), dan atur status
            Stok Habis secara cepat.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[48px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Barang / Menu</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="text-xs font-bold underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Search & Category Filter */}
      {products.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Cari barang atau menu yang akan diedit"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama barang atau menu..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(['Semua', ...PRODUCT_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {products.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-base font-bold text-slate-900">
            Belum ada barang atau menu di warung ini
          </p>
          <p className="text-sm text-slate-500">
            Tambahkan menu makanan, minuman, atau barang kelontong pertama Anda.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            Tambah Barang Pertama
          </button>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          Tidak ada barang atau menu yang cocok dengan pencarian Anda.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
          {filteredProducts.map((product) => {
            const hasImage =
              Boolean(product.imageUrl) && isSafeMediaUrl(product.imageUrl);
            const isConfirming = confirmDeleteId === product.id;
            const modalPrice = product.costPrice ?? 0;
            const profitPerUnit = Math.max(0, product.price - modalPrice);

            return (
              <div
                key={product.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-16 h-12 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                    {hasImage ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-500">
                        {product.category === 'Minuman' ? (
                          <Coffee className="w-5 h-5 text-sky-700" />
                        ) : product.category === 'Topping' ? (
                          <Egg className="w-5 h-5 text-amber-700" />
                        ) : product.category === 'Rokok/Lainnya' ? (
                          <Package className="w-5 h-5 text-slate-600" />
                        ) : (
                          <UtensilsCrossed className="w-5 h-5 text-emerald-700" />
                        )}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">
                      {product.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 mt-0.5">
                      <span>{product.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        Jual {formatRupiah(product.price)}
                      </span>
                      {modalPrice > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Modal {formatRupiah(modalPrice)} (Laba{' '}
                            {formatRupiah(profitPerUnit)})
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          product.outOfStock
                            ? 'text-red-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                        }
                      >
                        {product.outOfStock ? 'Stok Habis' : 'Tersedia'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                  {/* Stok Habis Toggle Switch */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Stok Habis
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={product.outOfStock}
                      aria-label={`Tandai Stok Habis untuk ${product.name}`}
                      disabled={togglingId === product.id}
                      onClick={() => handleToggleStock(product)}
                      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-60 ${
                        product.outOfStock
                          ? 'bg-red-600 border-red-600'
                          : 'bg-slate-200 border-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                          product.outOfStock ? 'translate-x-7' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditModal(product)}
                    aria-label={`Edit ${product.name}`}
                    className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-800 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDelete(product.id)}
                        aria-label={`Konfirmasi hapus ${product.name}`}
                        className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        aria-label={`Batal hapus ${product.name}`}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(product.id)}
                      aria-label={`Hapus ${product.name}`}
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-red-200 hover:bg-red-50 text-red-700 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Menu Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2
                id="menu-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                {editingProduct
                  ? 'Edit Barang / Menu'
                  : 'Tambah Barang / Menu Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup form menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium"
                >
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="menu-name"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Nama Barang / Menu
                </label>
                <input
                  id="menu-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Indomie Goreng Spesial"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="menu-price"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Harga Jual (Rp)
                  </label>
                  <input
                    id="menu-price"
                    type="number"
                    inputMode="numeric"
                    required
                    min={1}
                    step={1}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="12000"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="menu-cost-price"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Harga Modal / HPP (Rp)
                  </label>
                  <input
                    id="menu-cost-price"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    placeholder="Opsional (misal: 6000)"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-1.5">
                  <label
                    htmlFor="menu-category"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Kategori
                  </label>
                  <select
                    id="menu-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ProductCategory)
                    }
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {parsedPrice > 0 && (
                  <div className="min-h-[46px] px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-800">
                      Estimasi Laba/Item
                    </span>
                    <span className="font-mono tabular-nums font-bold text-emerald-900">
                      {formatRupiah(unitMargin)}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="menu-image-url"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Foto Barang / Menu (Opsional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_IMAGES.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setImageUrl(preset.url)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        imageUrl === preset.url
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-700 bg-red-50 border border-red-200 cursor-pointer"
                    >
                      Hapus Foto
                    </button>
                  )}
                </div>
                <input
                  id="menu-image-url"
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Atau tempel URL foto https://..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageFile}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[46px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[46px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
