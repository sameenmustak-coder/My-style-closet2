import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { AccountApiClient } from '../../account/services/accountApi.ts';
import { SessionExpiredError } from '../../account/services/accountApi.ts';
import type { StoredSession } from '../../account/services/sessionStore.ts';
import type {
  AdminCustomerRow,
  AdminOverviewPayload,
  AdminProductRow,
} from '../schema/admin.schema.ts';
import { AdminPanelView, type AdminPanelTab } from './AdminPanelPage.tsx';

export type AdminWorkspaceSection =
  'dashboard' | 'customers' | 'sellers' | 'products' | 'orders' | 'commissions';

export interface AdminWorkspaceProps {
  api: AccountApiClient;
  session: StoredSession;
  navItems: NavItem[];
  section: AdminWorkspaceSection;
  onNavigate: (id: string) => void;
  onLogout: () => void;
}

function tabForSection(section: AdminWorkspaceSection): AdminPanelTab {
  if (section === 'sellers') return 'approvals';
  if (section === 'orders') return 'monitor';
  if (section === 'commissions') return 'commission';
  return 'reports';
}

export function AdminWorkspace({
  api,
  session,
  navItems,
  section,
  onNavigate,
  onLogout,
}: AdminWorkspaceProps) {
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [activeTab, setActiveTab] = useState<AdminPanelTab>(() => tabForSection(section));
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(tabForSection(section));
  }, [section]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [overviewRes, customerRes, productRes] = await Promise.all([
        api.getAdminOverview(session),
        api.listAdminCustomers(session).catch(() => []),
        api.listAdminProducts(session).catch(() => []),
      ]);
      setData(overviewRes);
      setCustomers(customerRes);
      setProducts(productRes);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [api, session]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleCustomerStatus = async (customer: AdminCustomerRow) => {
    const nextStatus = customer.status === 'active' ? 'blocked' : 'active';
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.setAdminCustomerStatus(session, customer.id, nextStatus);
      setStatusMessage(`${customer.name} marked as ${nextStatus}.`);
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update customer status.');
    }
  };

  const handleModerateProduct = async (productId: number, status: 'active' | 'hidden') => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.moderateAdminProduct(session, productId, status);
      setStatusMessage(`Product #${productId} updated to ${status}.`);
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to moderate product.');
    }
  };

  if (section === 'customers') {
    return (
      <div className="min-h-screen bg-cream text-deep">
        <Header
          navItems={navItems}
          activeNavId="admin-customers"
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
                Platform Administration
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                Manage Customers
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
            <div className="msc-panel mt-6">
              {loading ? (
                <p className="py-8 text-center text-sm text-muted">Loading customers...</p>
              ) : customers.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">No customers registered yet.</p>
              ) : (
                <div className="msc-tablewrap">
                  <table className="msc-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Phone</th>
                        <th>Orders</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((c) => (
                        <tr key={c.id}>
                          <td className="font-semibold text-deep">{c.name}</td>
                          <td>{c.email}</td>
                          <td className="tabular-nums">{c.phone ?? '—'}</td>
                          <td className="tabular-nums">{c.orders_count}</td>
                          <td>
                            <span
                              className={[
                                'msc-pill',
                                c.status === 'active' ? '' : 'msc-pill-danger',
                              ].join(' ')}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleToggleCustomerStatus(c)}
                            >
                              {c.status === 'active' ? 'Block' : 'Reactivate'}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Container>
        </main>
        <Footer
          links={[{ label: 'Admin Dashboard', href: '#admin', onClick: () => onNavigate('admin') }]}
        />
      </div>
    );
  }

  if (section === 'products') {
    return (
      <div className="min-h-screen bg-cream text-deep">
        <Header
          navItems={navItems}
          activeNavId="admin-products"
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
                Platform Administration
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                Manage Products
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
            <div className="msc-panel mt-6">
              {loading ? (
                <p className="py-8 text-center text-sm text-muted">Loading products...</p>
              ) : products.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">No products listed yet.</p>
              ) : (
                <div className="msc-tablewrap">
                  <table className="msc-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Shop</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td className="font-semibold text-deep">{p.title}</td>
                          <td>{p.shop_name}</td>
                          <td>{p.category_name}</td>
                          <td className="tabular-nums">{formatPaise(p.price_paise)}</td>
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
                            <Button
                              variant={p.status === 'active' ? 'outline' : 'primary'}
                              size="sm"
                              onClick={() =>
                                void handleModerateProduct(
                                  p.id,
                                  p.status === 'active' ? 'hidden' : 'active',
                                )
                              }
                            >
                              {p.status === 'active' ? 'Hide' : 'Approve'}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Container>
        </main>
        <Footer
          links={[{ label: 'Admin Dashboard', href: '#admin', onClick: () => onNavigate('admin') }]}
        />
      </div>
    );
  }

  return (
    <AdminPanelView
      navItems={navItems}
      activeTab={activeTab}
      data={data}
      loading={loading}
      errorMessage={errorMessage}
      statusMessage={statusMessage}
      onNavigate={onNavigate}
      onTabChange={setActiveTab}
      onApproveSeller={async (sellerId) => {
        try {
          await api.approveAdminSeller(session, sellerId);
          setStatusMessage(`Seller #${sellerId} approved.`);
          await loadAll();
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to approve seller.');
        }
      }}
      onRejectSeller={async (sellerId) => {
        try {
          await api.rejectAdminSeller(session, sellerId, 'Did not meet verification criteria.');
          setStatusMessage(`Seller #${sellerId} rejected.`);
          await loadAll();
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to reject seller.');
        }
      }}
      onApproveTailor={async (tailorId) => {
        try {
          await api.approveAdminTailor(session, tailorId);
          setStatusMessage(`Tailor #${tailorId} approved.`);
          await loadAll();
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to approve tailor.');
        }
      }}
      onRejectTailor={async (tailorId) => {
        try {
          await api.rejectAdminTailor(session, tailorId, 'Did not meet verification criteria.');
          setStatusMessage(`Tailor #${tailorId} rejected.`);
          await loadAll();
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to reject tailor.');
        }
      }}
      onResolveDispute={async (returnRequestId, decision) => {
        try {
          await api.resolveDispute(session, returnRequestId, {
            decision,
            notes: `Resolved via admin panel (${decision}).`,
          });
          setStatusMessage(`Dispute #${returnRequestId} resolved (${decision}).`);
          await loadAll();
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to resolve dispute.');
        }
      }}
      onModerateReview={async (reviewId, action) => {
        try {
          await api.moderateAdminReview(session, reviewId, action);
          setStatusMessage(`Review #${reviewId} ${action}d.`);
          await loadAll();
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to moderate review.');
        }
      }}
      onModerateProduct={(productId, status) => void handleModerateProduct(productId, status)}
    />
  );
}
