import { Image as ImageIcon, Pencil } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { Category, ProductImage } from '../../../shared/repository/entities.ts';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  FormField,
  Header,
  Modal,
  type NavItem,
  SelectInput,
  TextArea,
  TextInput,
} from '../../../shared/ui/index.ts';
import type { AccountApiClient } from '../../account/services/accountApi.ts';
import { SessionExpiredError } from '../../account/services/accountApi.ts';
import type { StoredSession } from '../../account/services/sessionStore.ts';
import type { ProductStatus, ProductWithDetails } from '../../catalogue/schema/product.schema.ts';
import type { SellerOverview } from '../../sellers/service/seller.service.ts';
import type { PackingSlipView, SellerDashboardView } from '../schema/dashboard.schema.ts';
import {
  type PendingProductImage,
  ProductImageUploader,
} from './ProductImageUploader.tsx';
import {
  SellerDashboardView as SellerDashboardPanel,
  type SellerDashboardTab,
} from './SellerDashboardPage.tsx';

export type SellerWorkspaceSection = 'dashboard' | 'shop' | 'upload' | 'profile';

export interface SellerWorkspaceProps {
  api: AccountApiClient;
  session: StoredSession;
  navItems: NavItem[];
  section: SellerWorkspaceSection;
  onNavigate: (id: string) => void;
  onLogout: () => void;
}

function sortImages(images: ProductImage[]): ProductImage[] {
  return [...images].sort((a, b) => a.position - b.position || a.id - b.id);
}

function createPendingImage(file: File): PendingProductImage {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const previewUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : '';
  return { id, file, previewUrl };
}

function revokePreviewUrl(url: string): void {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

export function SellerWorkspace({
  api,
  session,
  navItems,
  section,
  onNavigate,
  onLogout,
}: SellerWorkspaceProps) {
  const [dashboard, setDashboard] = useState<SellerDashboardView | null>(null);
  const [overview, setOverview] = useState<SellerOverview | null>(null);
  const [products, setProducts] = useState<ProductWithDetails[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeTab, setActiveTab] = useState<SellerDashboardTab>('overview');
  const [packingSlip, setPackingSlip] = useState<PackingSlipView | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Shop form
  const [shopName, setShopName] = useState('');
  const [shopCity, setShopCity] = useState('Gokak');
  const [shopAddress, setShopAddress] = useState('');

  // Onboarding form
  const [legalName, setLegalName] = useState(session.user.name);
  const [onboardShopName, setOnboardShopName] = useState('');
  const [onboardCity, setOnboardCity] = useState('Gokak');
  const [onboardAddress, setOnboardAddress] = useState('');
  const [gstin, setGstin] = useState('');

  // Upload product form
  const [prodTitle, setProdTitle] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodMrp, setProdMrp] = useState('');
  const [prodSize, setProdSize] = useState('M');
  const [prodColour, setProdColour] = useState('Wine');
  const [prodSku, setProdSku] = useState('MSC-101');
  const [prodStock, setProdStock] = useState('5');
  const [prodCategoryId, setProdCategoryId] = useState<string>('');
  const [prodShopId, setProdShopId] = useState<string>('');
  const [prodStatus, setProdStatus] = useState<ProductStatus>('active');
  const [prodStitching, setProdStitching] = useState(false);
  const [pendingImages, setPendingImages] = useState<PendingProductImage[]>([]);
  const [addImageError, setAddImageError] = useState<string | null>(null);
  const [addUploadProgress, setAddUploadProgress] = useState<number | null>(null);
  const [addUploadLabel, setAddUploadLabel] = useState<string | null>(null);

  // Edit product modal state
  const [editingProduct, setEditingProduct] = useState<ProductWithDetails | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editMrp, setEditMrp] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editStatus, setEditStatus] = useState<ProductStatus>('active');
  const [editStitching, setEditStitching] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editImageError, setEditImageError] = useState<string | null>(null);
  const [editUploadProgress, setEditUploadProgress] = useState<number | null>(null);
  const [editUploadLabel, setEditUploadLabel] = useState<string | null>(null);
  const [editImageBusy, setEditImageBusy] = useState(false);

  const pendingImagesRef = useRef<PendingProductImage[]>([]);
  pendingImagesRef.current = pendingImages;

  useEffect(() => {
    return () => {
      for (const item of pendingImagesRef.current) {
        revokePreviewUrl(item.previewUrl);
      }
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [dashRes, overviewRes, productRes, catRes] = await Promise.all([
        api.getSellerDashboard(session).catch(() => null),
        api.getSellerOverview(session).catch(() => null),
        api.listSellerProducts(session).catch(() => []),
        api.listFlatCategories().catch(() => []),
      ]);
      setDashboard(dashRes);
      setOverview(overviewRes);
      setProducts(
        productRes.map((p) => ({
          ...p,
          images: sortImages(p.images ?? []),
        })),
      );
      setCategories(catRes);
      if (catRes.length > 0 && !prodCategoryId) {
        setProdCategoryId(String(catRes[0].id));
      }
      if (overviewRes?.shops?.length && !prodShopId) {
        setProdShopId(String(overviewRes.shops[0].id));
      }
      if (overviewRes?.seller?.legal_name) {
        setLegalName(overviewRes.seller.legal_name);
        setGstin(overviewRes.seller.gstin ?? '');
      }
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load seller workspace.');
    } finally {
      setLoading(false);
    }
  }, [api, prodCategoryId, prodShopId, session]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const syncProductImagesState = (productId: number, nextImages: ProductImage[]) => {
    const sorted = sortImages(nextImages);
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, images: sorted } : p)),
    );
    setEditingProduct((prev) =>
      prev && prev.id === productId ? { ...prev, images: sorted } : prev,
    );
  };

  // Pending image handlers (Add Product)
  const handleAddPendingFiles = (files: File[]) => {
    setPendingImages((prev) => [...prev, ...files.map(createPendingImage)]);
  };

  const handleRemovePendingImage = (pendingId: string) => {
    setPendingImages((prev) => {
      const target = prev.find((item) => item.id === pendingId);
      if (target) {
        revokePreviewUrl(target.previewUrl);
      }
      return prev.filter((item) => item.id !== pendingId);
    });
    setAddImageError(null);
  };

  const handleReplacePendingImage = (pendingId: string, file: File) => {
    setPendingImages((prev) =>
      prev.map((item) => {
        if (item.id !== pendingId) return item;
        revokePreviewUrl(item.previewUrl);
        return createPendingImage(file);
      }),
    );
    setAddImageError(null);
  };

  const handleSetPrimaryPendingImage = (pendingId: string) => {
    setPendingImages((prev) => {
      const target = prev.find((item) => item.id === pendingId);
      if (!target) return prev;
      return [target, ...prev.filter((item) => item.id !== pendingId)];
    });
  };

  const clearPendingImages = () => {
    setPendingImages((prev) => {
      for (const item of prev) {
        revokePreviewUrl(item.previewUrl);
      }
      return [];
    });
  };

  // Edit product modal handlers
  const openEditModal = (product: ProductWithDetails) => {
    setEditingProduct({ ...product, images: sortImages(product.images ?? []) });
    setEditTitle(product.title);
    setEditDesc(product.description);
    setEditPrice(String(Math.round(product.price_paise / 100)));
    setEditMrp(String(Math.round(product.mrp_paise / 100)));
    setEditCategoryId(String(product.category_id));
    setEditStatus(product.status);
    setEditStitching(product.stitching_available);
    setEditError(null);
    setEditImageError(null);
    setEditUploadProgress(null);
    setEditUploadLabel(null);
  };

  const closeEditModal = () => {
    if (editSaving || editImageBusy) return;
    setEditingProduct(null);
    setEditError(null);
    setEditImageError(null);
    setEditUploadProgress(null);
    setEditUploadLabel(null);
  };

  const handleSaveProductEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const priceNum = Number(editPrice);
    const mrpNum = Number(editMrp || editPrice);
    if (!editTitle.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
      setEditError('Enter a valid product title and price.');
      return;
    }
    setEditSaving(true);
    setEditError(null);
    setStatusMessage(null);
    try {
      const updated = await api.updateSellerProduct(session, editingProduct.id, {
        category_id: Number(editCategoryId) || editingProduct.category_id,
        title: editTitle.trim(),
        description: editDesc.trim() || editTitle.trim(),
        price_paise: Math.round(priceNum * 100),
        mrp_paise: Math.round(Math.max(mrpNum, priceNum) * 100),
        stitching_available: editStitching,
        status: editStatus,
      });
      const normalized = { ...updated, images: sortImages(updated.images ?? editingProduct.images) };
      setProducts((prev) =>
        prev.map((p) => (p.id === normalized.id ? normalized : p)),
      );
      setEditingProduct(normalized);
      setStatusMessage(`"${normalized.title}" updated.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setEditError(err instanceof Error ? err.message : 'Unable to save product changes.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleUploadExistingImages = async (files: File[]) => {
    if (!editingProduct || files.length === 0) return;
    setEditImageBusy(true);
    setEditImageError(null);
    let currentImages = sortImages(editingProduct.images ?? []);
    const failedNames: string[] = [];

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setEditUploadLabel(`Uploading image ${i + 1} of ${files.length}...`);
        setEditUploadProgress(Math.round((i / files.length) * 100));
        try {
          const uploaded = await api.uploadSellerProductImageFile(
            session,
            editingProduct.id,
            file,
            (filePct) => {
              const overall = Math.round(((i + filePct / 100) / files.length) * 100);
              setEditUploadProgress(overall);
            },
          );
          currentImages = sortImages([...currentImages, uploaded]);
          syncProductImagesState(editingProduct.id, currentImages);
        } catch (err: unknown) {
          if (err instanceof SessionExpiredError) return;
          failedNames.push(file.name);
          setEditImageError(
            err instanceof Error
              ? err.message
              : `Unable to upload "${file.name}".`,
          );
        }
      }
      if (failedNames.length === 0) {
        setStatusMessage(
          `Uploaded ${files.length} image${files.length === 1 ? '' : 's'} to "${editingProduct.title}".`,
        );
      }
    } finally {
      setEditImageBusy(false);
      setEditUploadProgress(null);
      setEditUploadLabel(null);
    }
  };

  const handleReplaceExistingImage = async (imageId: number, file: File) => {
    if (!editingProduct) return;
    setEditImageBusy(true);
    setEditImageError(null);
    setEditUploadLabel('Replacing image...');
    setEditUploadProgress(0);
    try {
      const updatedImage = await api.replaceSellerProductImageFile(
        session,
        editingProduct.id,
        imageId,
        file,
        (pct) => setEditUploadProgress(pct),
      );
      const nextImages = (editingProduct.images ?? []).map((img) =>
        img.id === imageId ? updatedImage : img,
      );
      syncProductImagesState(editingProduct.id, nextImages);
      setStatusMessage('Product image replaced.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setEditImageError(err instanceof Error ? err.message : 'Unable to replace product image.');
    } finally {
      setEditImageBusy(false);
      setEditUploadProgress(null);
      setEditUploadLabel(null);
    }
  };

  const handleSetPrimaryExistingImage = async (imageId: number) => {
    if (!editingProduct) return;
    const sorted = sortImages(editingProduct.images ?? []);
    const orderedIds = [
      imageId,
      ...sorted.filter((img) => img.id !== imageId).map((img) => img.id),
    ];
    setEditImageBusy(true);
    setEditImageError(null);
    try {
      const reordered = await api.reorderSellerProductImages(
        session,
        editingProduct.id,
        orderedIds,
      );
      syncProductImagesState(editingProduct.id, reordered);
      setStatusMessage('Primary product image updated.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setEditImageError(err instanceof Error ? err.message : 'Unable to update primary image.');
    } finally {
      setEditImageBusy(false);
    }
  };

  const handleRemoveExistingImage = async (imageId: number) => {
    if (!editingProduct) return;
    setEditImageBusy(true);
    setEditImageError(null);
    try {
      const remaining = await api.deleteSellerProductImage(
        session,
        editingProduct.id,
        imageId,
      );
      syncProductImagesState(editingProduct.id, remaining);
      setStatusMessage('Product image deleted.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setEditImageError(err instanceof Error ? err.message : 'Unable to delete product image.');
    } finally {
      setEditImageBusy(false);
    }
  };

  const handleGeneratePayout = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.generateSellerPayout(session);
      setStatusMessage('Payout statement generated.');
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to generate payout statement.');
    }
  };

  const handleOpenPackingSlip = async (orderId: number) => {
    try {
      const slip = await api.getSellerPackingSlip(session, orderId);
      setPackingSlip(slip);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load packing slip.');
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: number,
    status: 'CONFIRMED' | 'PACKED' | 'SHIPPED',
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.updateOrderStatus(session, orderId, status);
      setStatusMessage(`Order #${orderId} updated to ${status}.`);
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update order status.');
    }
  };

  const handleCreateShop = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || shopAddress.trim().length < 5) {
      setErrorMessage('Enter a shop name and street address (at least 5 characters).');
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.createShop(session, {
        name: shopName.trim(),
        city: shopCity.trim(),
        address: shopAddress.trim(),
      });
      setShopName('');
      setShopAddress('');
      setStatusMessage('Shop created successfully.');
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create shop.');
    } finally {
      setSaving(false);
    }
  };

  const handleOnboard = async (e: FormEvent) => {
    e.preventDefault();
    if (
      legalName.trim().length < 2 ||
      onboardShopName.trim().length < 2 ||
      onboardAddress.trim().length < 5
    ) {
      setErrorMessage('Enter legal name, shop name, and address (at least 5 characters).');
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.onboardSeller(session, {
        legal_name: legalName.trim(),
        shop_name: onboardShopName.trim(),
        city: onboardCity.trim() || 'Gokak',
        address: onboardAddress.trim(),
        ...(gstin.trim() ? { gstin: gstin.trim() } : {}),
      });
      setStatusMessage('Seller profile saved. Approval status is tracked by admin.');
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save seller profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    const priceNum = Number(prodPrice);
    const mrpNum = Number(prodMrp || prodPrice);
    const stockNum = Math.max(0, Math.floor(Number(prodStock) || 0));
    if (!prodShopId || !prodCategoryId) {
      setErrorMessage('Create a shop and select a category before uploading a product.');
      return;
    }
    if (!prodTitle.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
      setErrorMessage('Enter a valid product title and price.');
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setAddImageError(null);
    const staged = [...pendingImages];

    try {
      const created = await api.createSellerProduct(session, {
        shop_id: Number(prodShopId),
        category_id: Number(prodCategoryId),
        title: prodTitle.trim(),
        description: prodDesc.trim() || prodTitle.trim(),
        price_paise: Math.round(priceNum * 100),
        mrp_paise: Math.round(Math.max(mrpNum, priceNum) * 100),
        stitching_available: prodStitching,
        status: prodStatus,
        variants: [
          {
            size: prodSize.trim() || 'M',
            colour: prodColour.trim() || 'Wine',
            sku: prodSku.trim().toUpperCase() || `MSC-${Date.now().toString().slice(-5)}`,
            stock: stockNum,
          },
        ],
      });

      const failedImages: string[] = [];
      let uploadedCount = 0;

      if (staged.length > 0) {
        for (let i = 0; i < staged.length; i += 1) {
          const item = staged[i];
          setAddUploadLabel(`Uploading image ${i + 1} of ${staged.length}...`);
          setAddUploadProgress(Math.round((i / staged.length) * 100));
          try {
            await api.uploadSellerProductImageFile(
              session,
              created.id,
              item.file,
              (filePct) => {
                const overall = Math.round(((i + filePct / 100) / staged.length) * 100);
                setAddUploadProgress(overall);
              },
            );
            uploadedCount += 1;
          } catch (err: unknown) {
            if (err instanceof SessionExpiredError) return;
            failedImages.push(item.file.name);
            setAddImageError(
              err instanceof Error
                ? err.message
                : `Unable to upload "${item.file.name}".`,
            );
          }
        }
        setAddUploadProgress(100);
      }

      setProdTitle('');
      setProdDesc('');
      setProdPrice('');
      setProdMrp('');
      setProdStitching(false);
      clearPendingImages();

      if (failedImages.length > 0) {
        setStatusMessage(
          `Product "${created.title}" created with ${uploadedCount} image${uploadedCount === 1 ? '' : 's'}. Open Edit on the product to retry: ${failedImages.join(', ')}.`,
        );
      } else if (uploadedCount > 0) {
        setStatusMessage(
          `Product "${created.title}" uploaded with ${uploadedCount} image${uploadedCount === 1 ? '' : 's'}.`,
        );
      } else {
        setStatusMessage(`Product "${created.title}" uploaded to your shop.`);
      }
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to upload product.');
    } finally {
      setSaving(false);
      setAddUploadProgress(null);
      setAddUploadLabel(null);
    }
  };

  if (section === 'dashboard') {
    return (
      <SellerDashboardPanel
        navItems={navItems}
        activeTab={activeTab}
        dashboard={dashboard}
        packingSlip={packingSlip}
        loading={loading}
        errorMessage={errorMessage}
        statusMessage={statusMessage}
        onNavigate={onNavigate}
        onTabChange={setActiveTab}
        onRefresh={() => void loadAll()}
        onOpenPackingSlip={(orderId) => void handleOpenPackingSlip(orderId)}
        onClosePackingSlip={() => setPackingSlip(null)}
        onGeneratePayout={() => void handleGeneratePayout()}
        onUpdateOrderStatus={(orderId, status) => void handleUpdateOrderStatus(orderId, status)}
        onOpenAccount={() => onLogout()}
      />
    );
  }

  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId={
          section === 'shop'
            ? 'seller-shop'
            : section === 'upload'
              ? 'seller-upload'
              : 'seller-profile'
        }
        onNavigate={onNavigate}
        actionLabel="Logout"
        actionVariant="outline"
        userName={session.user.name}
        onAction={onLogout}
      />

      <main id="main-content" tabIndex={-1} className="msc-page">
        <Container className="py-8 md:py-[42px]">
          <div className="border-b border-line pb-5">
            <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
              Seller Workspace
            </p>
            <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
              {section === 'shop'
                ? 'Manage Shop'
                : section === 'upload'
                  ? 'Upload Products'
                  : 'Seller Profile'}
            </h1>
          </div>

          {statusMessage ? (
            <div
              role="status"
              className="msc-toast mt-4 rounded-[3px] border border-sage-ink/20 bg-sage-light px-4 py-2.5 text-xs font-medium text-deep"
            >
              {statusMessage}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="msc-toast mt-4 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-2.5 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {section === 'shop' ? (
            <div key="shop" className="msc-reveal mt-6 space-y-6">
              <div className="msc-panel">
                <h2 className="font-display text-2xl font-semibold text-wine">Your shops</h2>
                {overview?.shops && overview.shops.length > 0 ? (
                  <div className="msc-tablewrap mt-4">
                    <table className="msc-table">
                      <thead>
                        <tr>
                          <th>Shop name</th>
                          <th>City</th>
                          <th>Address</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.shops.map((shop) => (
                          <tr key={shop.id}>
                            <td className="font-semibold text-deep">{shop.name}</td>
                            <td>{shop.city}</td>
                            <td>{shop.address}</td>
                            <td>
                              <span
                                className={[
                                  'msc-pill',
                                  overview.seller?.status === 'approved' ? '' : 'msc-pill-pending',
                                ].join(' ')}
                              >
                                {overview.seller?.status ?? 'pending'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-muted">
                    No shops yet. Create your boutique storefront below.
                  </p>
                )}
              </div>

              <form onSubmit={handleCreateShop} className="msc-panel space-y-4">
                <h2 className="font-display text-2xl font-semibold text-wine">Create a new shop</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Shop name" htmlFor="seller-shop-name" required>
                    <TextInput
                      id="seller-shop-name"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g. Meera Thread Studio"
                    />
                  </FormField>
                  <FormField label="City" htmlFor="seller-shop-city" required>
                    <TextInput
                      id="seller-shop-city"
                      value={shopCity}
                      onChange={(e) => setShopCity(e.target.value)}
                    />
                  </FormField>
                </div>
                <FormField label="Street address" htmlFor="seller-shop-address" required>
                  <TextArea
                    id="seller-shop-address"
                    value={shopAddress}
                    onChange={(e) => setShopAddress(e.target.value)}
                    placeholder="House/shop no., street, landmark"
                  />
                </FormField>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving...' : 'Create shop'}
                </Button>
              </form>
            </div>
          ) : section === 'upload' ? (
            <div className="mt-6 space-y-6">
              <form onSubmit={handleCreateProduct} className="msc-panel space-y-4">
                <h2 className="font-display text-2xl font-semibold text-wine">
                  Add a new product listing
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Shop" htmlFor="prod-shop" required>
                    <SelectInput
                      id="prod-shop"
                      value={prodShopId}
                      onChange={(e) => setProdShopId(e.target.value)}
                    >
                      <option value="">Select shop</option>
                      {(overview?.shops ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                  <FormField label="Category" htmlFor="prod-category" required>
                    <SelectInput
                      id="prod-category"
                      value={prodCategoryId}
                      onChange={(e) => setProdCategoryId(e.target.value)}
                    >
                      <option value="">Select category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                  <FormField label="Product title" htmlFor="prod-title" required>
                    <TextInput
                      id="prod-title"
                      value={prodTitle}
                      onChange={(e) => setProdTitle(e.target.value)}
                      placeholder="e.g. Ivory Garden Anarkali"
                    />
                  </FormField>
                  <FormField label="Listing status" htmlFor="prod-status">
                    <SelectInput
                      id="prod-status"
                      value={prodStatus}
                      onChange={(e) => setProdStatus(e.target.value as ProductStatus)}
                    >
                      <option value="active">Active (visible in storefront)</option>
                      <option value="draft">Draft (hidden until published)</option>
                      <option value="hidden">Hidden</option>
                    </SelectInput>
                  </FormField>
                  <FormField label="Selling price (₹)" htmlFor="prod-price" required>
                    <TextInput
                      id="prod-price"
                      type="number"
                      min="1"
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      placeholder="2490"
                    />
                  </FormField>
                  <FormField label="MRP (₹)" htmlFor="prod-mrp">
                    <TextInput
                      id="prod-mrp"
                      type="number"
                      min="1"
                      value={prodMrp}
                      onChange={(e) => setProdMrp(e.target.value)}
                      placeholder="2990"
                    />
                  </FormField>
                  <FormField label="Size" htmlFor="prod-size" required>
                    <TextInput
                      id="prod-size"
                      value={prodSize}
                      onChange={(e) => setProdSize(e.target.value)}
                      placeholder="M"
                    />
                  </FormField>
                  <FormField label="Colour" htmlFor="prod-colour" required>
                    <TextInput
                      id="prod-colour"
                      value={prodColour}
                      onChange={(e) => setProdColour(e.target.value)}
                      placeholder="Wine"
                    />
                  </FormField>
                  <FormField label="SKU" htmlFor="prod-sku" required>
                    <TextInput
                      id="prod-sku"
                      value={prodSku}
                      onChange={(e) => setProdSku(e.target.value)}
                      placeholder="MSC-101"
                    />
                  </FormField>
                  <FormField label="Opening stock" htmlFor="prod-stock" required>
                    <TextInput
                      id="prod-stock"
                      type="number"
                      min="0"
                      value={prodStock}
                      onChange={(e) => setProdStock(e.target.value)}
                    />
                  </FormField>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={prodStitching}
                    onChange={(e) => setProdStitching(e.target.checked)}
                    className="h-4 w-4 accent-[#722f37]"
                  />
                  <span>Custom stitching available</span>
                </label>

                <FormField label="Description" htmlFor="prod-desc">
                  <TextArea
                    id="prod-desc"
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    placeholder="Fabric details, fit, and care notes..."
                  />
                </FormField>

                <ProductImageUploader
                  idPrefix="add-product"
                  pendingImages={pendingImages}
                  disabled={saving}
                  uploadProgress={addUploadProgress}
                  uploadLabel={addUploadLabel}
                  errorMessage={addImageError}
                  onAddFiles={handleAddPendingFiles}
                  onValidationError={setAddImageError}
                  onSetPrimaryPending={handleSetPrimaryPendingImage}
                  onReplacePending={handleReplacePendingImage}
                  onRemovePending={handleRemovePendingImage}
                />

                <Button type="submit" disabled={saving}>
                  {saving ? 'Uploading...' : 'Upload product'}
                </Button>
              </form>

              <div className="msc-panel">
                <h2 className="font-display text-2xl font-semibold text-wine">
                  Your products ({products.length})
                </h2>
                {products.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">No products uploaded yet.</p>
                ) : (
                  <div className="msc-tablewrap mt-4">
                    <table className="msc-table">
                      <thead>
                        <tr>
                          <th>Image</th>
                          <th>Title</th>
                          <th>Price</th>
                          <th>MRP</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map((p) => {
                          const sorted = sortImages(p.images ?? []);
                          const primaryUrl = sorted[0]?.url ?? null;
                          return (
                            <tr key={p.id}>
                              <td>
                                <div className="flex items-center gap-2">
                                  {primaryUrl ? (
                                    <img
                                      src={primaryUrl}
                                      alt={p.title}
                                      className="h-12 w-10 rounded-[4px] border border-line object-cover"
                                    />
                                  ) : (
                                    <span
                                      aria-label="No product image"
                                      className="grid h-12 w-10 place-items-center rounded-[4px] border border-dashed border-line bg-cream text-muted"
                                    >
                                      <ImageIcon size={16} aria-hidden="true" />
                                    </span>
                                  )}
                                  <span className="text-[11px] tabular-nums text-muted">
                                    {sorted.length}{' '}
                                    {sorted.length === 1 ? 'photo' : 'photos'}
                                  </span>
                                </div>
                              </td>
                              <td className="font-semibold text-deep">{p.title}</td>
                              <td className="tabular-nums">{formatPaise(p.price_paise)}</td>
                              <td className="tabular-nums">{formatPaise(p.mrp_paise)}</td>
                              <td>
                                <span
                                  className={[
                                    'msc-pill',
                                    p.status === 'active' ? '' : 'msc-pill-pending',
                                  ].join(' ')}
                                >
                                  {p.status}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  className="inline-flex items-center gap-1 rounded-[3px] border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-deep transition hover:border-wine hover:text-wine"
                                >
                                  <Pencil size={12} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-6 max-w-2xl">
              <form onSubmit={handleOnboard} className="msc-panel space-y-4">
                <h2 className="font-display text-2xl font-semibold text-wine">
                  Seller profile &amp; KYC
                </h2>
                <p className="text-xs text-muted">
                  Account status:{' '}
                  <strong className="capitalize text-deep">
                    {overview?.seller?.status ?? 'pending onboarding'}
                  </strong>
                  {' · '}Email: {session.user.email}
                </p>
                <FormField label="Legal / business name" htmlFor="seller-legal-name" required>
                  <TextInput
                    id="seller-legal-name"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                  />
                </FormField>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Primary shop name" htmlFor="seller-onboard-shop" required>
                    <TextInput
                      id="seller-onboard-shop"
                      value={onboardShopName}
                      onChange={(e) => setOnboardShopName(e.target.value)}
                      placeholder="e.g. Meera Thread Studio"
                    />
                  </FormField>
                  <FormField label="City" htmlFor="seller-onboard-city" required>
                    <TextInput
                      id="seller-onboard-city"
                      value={onboardCity}
                      onChange={(e) => setOnboardCity(e.target.value)}
                    />
                  </FormField>
                </div>
                <FormField label="Shop address" htmlFor="seller-onboard-address" required>
                  <TextArea
                    id="seller-onboard-address"
                    value={onboardAddress}
                    onChange={(e) => setOnboardAddress(e.target.value)}
                    placeholder="Street address, area, landmark"
                  />
                </FormField>
                <FormField label="GSTIN (optional)" htmlFor="seller-gstin">
                  <TextInput
                    id="seller-gstin"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="29ABCDE1234F1Z5"
                  />
                </FormField>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving...' : 'Save seller profile'}
                </Button>
              </form>
            </div>
          )}
        </Container>
      </main>

      <Modal
        open={editingProduct !== null}
        title={editingProduct ? `Edit Product — ${editingProduct.title}` : 'Edit Product'}
        onClose={closeEditModal}
        footer={
          <Button variant="soft" type="button" onClick={closeEditModal} disabled={editSaving || editImageBusy}>
            Close
          </Button>
        }
      >
        {editingProduct ? (
          <div className="space-y-5">
            {editError ? (
              <div
                role="alert"
                className="rounded-[3px] border border-danger/30 bg-[#fae8e7] px-3 py-2 text-xs font-medium text-danger"
              >
                {editError}
              </div>
            ) : null}

            <ProductImageUploader
              idPrefix="edit-product"
              existingImages={editingProduct.images}
              disabled={editImageBusy || editSaving}
              uploadProgress={editUploadProgress}
              uploadLabel={editUploadLabel}
              errorMessage={editImageError}
              onAddFiles={(files) => void handleUploadExistingImages(files)}
              onValidationError={setEditImageError}
              onSetPrimaryExisting={(imageId) => void handleSetPrimaryExistingImage(imageId)}
              onReplaceExisting={(imageId, file) => void handleReplaceExistingImage(imageId, file)}
              onRemoveExisting={(imageId) => void handleRemoveExistingImage(imageId)}
            />

            <form onSubmit={handleSaveProductEdit} className="space-y-4 border-t border-line pt-4">
              <h3 className="text-sm font-semibold text-wine">Product details</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Product title" htmlFor="edit-prod-title" required>
                  <TextInput
                    id="edit-prod-title"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                </FormField>
                <FormField label="Category" htmlFor="edit-prod-category" required>
                  <SelectInput
                    id="edit-prod-category"
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SelectInput>
                </FormField>
                <FormField label="Selling price (₹)" htmlFor="edit-prod-price" required>
                  <TextInput
                    id="edit-prod-price"
                    type="number"
                    min="1"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                  />
                </FormField>
                <FormField label="MRP (₹)" htmlFor="edit-prod-mrp">
                  <TextInput
                    id="edit-prod-mrp"
                    type="number"
                    min="1"
                    value={editMrp}
                    onChange={(e) => setEditMrp(e.target.value)}
                  />
                </FormField>
                <FormField label="Listing status" htmlFor="edit-prod-status">
                  <SelectInput
                    id="edit-prod-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ProductStatus)}
                  >
                    <option value="active">Active (visible in storefront)</option>
                    <option value="draft">Draft (hidden until published)</option>
                    <option value="hidden">Hidden</option>
                  </SelectInput>
                </FormField>
                <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={editStitching}
                    onChange={(e) => setEditStitching(e.target.checked)}
                    className="h-4 w-4 accent-[#722f37]"
                  />
                  <span>Custom stitching available</span>
                </label>
              </div>
              <FormField label="Description" htmlFor="edit-prod-desc">
                <TextArea
                  id="edit-prod-desc"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </FormField>
              <Button type="submit" disabled={editSaving || editImageBusy}>
                {editSaving ? 'Saving...' : 'Save changes'}
              </Button>
            </form>
          </div>
        ) : null}
      </Modal>

      <Footer
        links={[
          { label: 'Dashboard', href: '#seller', onClick: () => onNavigate('seller-dashboard') },
          { label: 'Manage Shop', href: '#seller/shop', onClick: () => onNavigate('seller-shop') },
          {
            label: 'Upload Products',
            href: '#seller/upload',
            onClick: () => onNavigate('seller-upload'),
          },
        ]}
      />
    </div>
  );
}
