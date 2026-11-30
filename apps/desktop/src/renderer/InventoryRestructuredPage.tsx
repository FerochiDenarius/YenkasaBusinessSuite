import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Boxes, ClipboardList, Eye, Factory, ListFilter, PackagePlus, RefreshCw, Search, Settings2, SlidersHorizontal, X } from 'lucide-react';
import type { AuthSession, InventoryConfiguration, InventoryOverview, SalesProduct, StockMovement } from '@yenkasa/contracts';
import { inventoryApi } from './api';

const money = (value: number) => `GH₵ ${Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const units = ['Piece', 'Bag', 'Kilogram', 'Tonne', 'Litre', 'Cubic metre', 'Truckload', 'Box', 'Tin', 'Sheet', 'Roll'];
const tabs = [
  ['OVERVIEW', 'Inventory Overview'], ['RAW_MATERIAL', 'Raw Materials'], ['WORK_IN_PROGRESS', 'Work in Progress'],
  ['FINISHED_GOOD', 'Finished Goods'], ['MOVEMENTS', 'Stock Movements'], ['ADJUSTMENTS', 'Stock Adjustments'], ['CONFIG', 'Categories & Units'],
] as const;
type Tab = typeof tabs[number][0];
type ProductForm = Record<string, string>;
const emptyForm: ProductForm = {
  sku: '', barcode: '', name: '', category: '', brand: '', productType: '', variant: '', unit: 'Piece', stock: '0', price: '0', inventoryClass: 'FINISHED_GOOD',
  purchaseCost: '0', reorderLevel: '0', reservedStock: '0', supplier: '', dimensions: '', blockType: '', productionBatchRef: '', productionDate: '',
  processingStage: '', expectedCompletionDate: '', damagedQuantity: '0',
};
const numericFields = new Set(['stock', 'price', 'purchaseCost', 'reorderLevel', 'reservedStock', 'damagedQuantity']);
const dateFields = new Set(['productionDate', 'expectedCompletionDate']);

function formFromProduct(product: SalesProduct): ProductForm {
  const fields: ProductForm = { ...emptyForm };
  for (const key of Object.keys(fields)) {
    const value = (product as unknown as Record<string, unknown>)[key];
    fields[key] = value === undefined || value === null ? fields[key] : String(value);
  }
  fields.inventoryClass = product.inventoryClass || 'FINISHED_GOOD';
  return fields;
}
function formPayload(form: ProductForm): Parameters<typeof inventoryApi.create>[2] {
  return {
    sku: form.sku,
    barcode: form.barcode,
    name: form.name,
    category: form.category,
    brand: form.brand,
    productType: form.productType,
    variant: form.variant,
    unit: form.unit,
    stock: Number(form.stock || 0),
    price: Number(form.price || 0),
    inventoryClass: form.inventoryClass,
    purchaseCost: Number(form.purchaseCost || 0),
    reorderLevel: Number(form.reorderLevel || 0),
    reservedStock: Number(form.reservedStock || 0),
    supplier: form.supplier,
    dimensions: form.dimensions,
    blockType: form.blockType,
    unitConversion: {},
    productionBatchRef: form.productionBatchRef,
    productionDate: form.productionDate,
    processingStage: form.processingStage,
    expectedCompletionDate: form.expectedCompletionDate,
    damagedQuantity: Number(form.damagedQuantity || 0),
  };
}
function stockStatus(product: SalesProduct) {
  if (product.stock <= 0) return 'Out of Stock';
  if (Number(product.reorderLevel || 0) > 0 && product.stock <= Number(product.reorderLevel)) return 'Low Stock';
  return 'In Stock';
}

export function InventoryRestructuredPage({ session }: { session: AuthSession }) {
  const [products, setProducts] = useState<SalesProduct[]>([]);
  const [overview, setOverview] = useState<InventoryOverview | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [configs, setConfigs] = useState<InventoryConfiguration[]>([]);
  const [tab, setTab] = useState<Tab>('OVERVIEW');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [movementFilter, setMovementFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [selected, setSelected] = useState<SalesProduct | null>(null);
  const [adjustment, setAdjustment] = useState({ quantity: '', reason: '' });
  const [configForm, setConfigForm] = useState({ configType: 'UNIT', name: '', baseUnit: 'Piece', conversionFactor: '1' });
  const [modal, setModal] = useState<'create' | 'edit' | 'adjust' | 'view' | null>(null);
  const canManage = session.permissions.includes('inventory');
  const canAdjust = session.permissions.includes('stock_adjustments');
  const canViewMovements = session.permissions.includes('stock_movements_view') || canManage;
  const canConfigure = session.permissions.includes('categories_units_manage') || canManage;

  const load = async () => {
    setLoading(true); setError('');
    try {
      const all = await inventoryApi.list(session.branchId, session.userId, 'ALL');
      setProducts(all);
      const [summary, configurationRows] = await Promise.all([
        inventoryApi.overview(session.branchId, session.userId), inventoryApi.configurations(session.branchId, session.userId),
      ]);
      setOverview(summary); setConfigs(configurationRows);
      if (canViewMovements) setMovements(await inventoryApi.movements(session.branchId, session.userId));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load inventory.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [session.branchId, session.userId]);

  const visibleProducts = useMemo(() => products.filter((item) => {
    const text = `${item.name} ${item.sku} ${item.barcode} ${item.brand} ${item.productType} ${item.supplier}`.toLowerCase();
    const classMatch = tab === 'RAW_MATERIAL' || tab === 'WORK_IN_PROGRESS' || tab === 'FINISHED_GOOD' ? item.inventoryClass === tab : true;
    return classMatch && text.includes(query.toLowerCase()) && (statusFilter === 'All' || stockStatus(item) === statusFilter);
  }), [products, query, statusFilter, tab]);
  const categories = useMemo(() => Array.from(new Set(products.map((item) => item.category))).sort(), [products]);
  const saveProduct = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try {
      const payload = formPayload(form);
      const result = modal === 'edit' && selected ? await inventoryApi.update(selected.sku, session.branchId, session.userId, payload) : await inventoryApi.create(session.branchId, session.userId, payload);
      setModal(null); setSelected(null); setForm(emptyForm); setNotice(`${result.name} saved successfully.`); void load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save inventory item.'); }
  };
  const saveAdjustment = async (event: FormEvent) => {
    event.preventDefault(); if (!selected) return; setError('');
    try { const result = await inventoryApi.adjustStock(session.branchId, session.userId, selected.sku, Number(adjustment.quantity), adjustment.reason); setModal(null); setAdjustment({ quantity: '', reason: '' }); setNotice(`${result.name} balance is now ${result.stock} ${result.unit}.`); void load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to adjust stock.'); }
  };
  const addConfig = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try { const result = await inventoryApi.addConfiguration(session.branchId, session.userId, { ...configForm, conversionFactor: Number(configForm.conversionFactor) }); setConfigs((current) => [...current, result]); setConfigForm({ configType: 'UNIT', name: '', baseUnit: 'Piece', conversionFactor: '1' }); setNotice(`${result.name} configuration added.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save configuration.'); }
  };
  const title = tabs.find(([id]) => id === tab)?.[1] || 'Inventory';

  return <div className="inventory-page">
    <div className="inventory-heading"><div className="inventory-heading-title"><div className="inventory-heading-icon"><Boxes size={24} /></div><div><h2>Inventory</h2><p>Manage raw materials, work in progress and finished goods for {session.branchName}.</p></div></div><div className="inventory-heading-actions"><button className="outline compact-button" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Refresh</button>{canManage && <button className="primary-button compact-button" type="button" onClick={() => { setForm({ ...emptyForm, inventoryClass: tab === 'RAW_MATERIAL' || tab === 'WORK_IN_PROGRESS' ? tab : 'FINISHED_GOOD' }); setModal('create'); }}><PackagePlus size={14} /> Add Item</button>}</div></div>
    <div className="inventory-module-tabs" role="tablist">{tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => { setTab(id); setQuery(''); setNotice(''); }}>{label}</button>)}</div>
    {tab === 'OVERVIEW' && <Overview overview={overview} />}
    {(tab === 'RAW_MATERIAL' || tab === 'WORK_IN_PROGRESS' || tab === 'FINISHED_GOOD') && <ProductTable title={title} description={tab === 'RAW_MATERIAL' ? 'Purchasable manufacturing inputs and configured reorder levels.' : tab === 'WORK_IN_PROGRESS' ? 'Manufactured output awaiting curing or approval; excluded from ordinary sales.' : 'Sellable finished goods with cost, reservation and release balances.'} products={visibleProducts} loading={loading} query={query} setQuery={setQuery} statusFilter={statusFilter} setStatusFilter={setStatusFilter} canManage={canManage} canAdjust={canAdjust} onView={(item) => { setSelected(item); setModal('view'); }} onEdit={(item) => { setSelected(item); setForm(formFromProduct(item)); setModal('edit'); }} onAdjust={(item) => { setSelected(item); setAdjustment({ quantity: '', reason: '' }); setModal('adjust'); }} onDeactivate={async (item) => { if (!window.confirm(`Deactivate ${item.name}?`)) return; try { await inventoryApi.deactivate(item.sku, session.branchId, session.userId); setNotice(`${item.name} deactivated.`); void load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to deactivate item.'); } }} />}
    {tab === 'MOVEMENTS' && <MovementTable movements={movements} loading={loading} query={query} setQuery={setQuery} filter={movementFilter} setFilter={setMovementFilter} />}
    {tab === 'ADJUSTMENTS' && <section className="panel inventory-adjustments-panel"><h3><SlidersHorizontal size={16} /> Stock Adjustments</h3><p>Authorized corrections are written to the movement ledger and cannot create a negative balance.</p>{canAdjust ? <div className="inventory-adjustment-choices">{products.filter((item) => item.inventoryClass !== 'WORK_IN_PROGRESS').map((item) => <button key={item.sku} type="button" onClick={() => { setSelected(item); setAdjustment({ quantity: '', reason: '' }); setModal('adjust'); }}><span><b>{item.name}</b><small>{item.sku} · {item.stock} {item.unit}</small></span><span>Adjust</span></button>)}</div> : <p className="inventory-empty">Your account does not have stock-adjustment authorization.</p>}</section>}
    {tab === 'CONFIG' && <ConfigPanel configs={configs} categories={categories} canConfigure={canConfigure} form={configForm} setForm={setConfigForm} onSubmit={addConfig} />}
    {error && <p className="inventory-error" role="alert">{error}</p>}{notice && <p className="inventory-status-message" role="status">{notice}</p>}
    {modal === 'view' && selected && <ViewModal product={selected} onClose={() => setModal(null)} />}
    {(modal === 'create' || modal === 'edit') && <ProductModal mode={modal} form={form} setForm={setForm} onSubmit={saveProduct} onClose={() => setModal(null)} />}
    {modal === 'adjust' && selected && <AdjustmentModal product={selected} adjustment={adjustment} setAdjustment={setAdjustment} onSubmit={saveAdjustment} onClose={() => setModal(null)} />}
  </div>;
}

function Overview({ overview }: { overview: InventoryOverview | null }) {
  return <section className="inventory-overview"><div className="inventory-summary-grid"><div><span>Raw material stock value</span><strong>{money(overview?.rawMaterialStockValue || 0)}</strong></div><div><span>Finished goods stock value</span><strong>{money(overview?.finishedGoodsStockValue || 0)}</strong></div><div><span>Finished goods available</span><strong>{overview?.availableFinishedGoods || 0}</strong></div><div><span>Reserved finished goods</span><strong>{overview?.reservedFinishedGoods || 0}</strong></div></div><div className="inventory-overview-grid"><section className="panel inventory-overview-panel"><h3><SlidersHorizontal size={16} /> Low-stock raw materials</h3>{overview?.lowStockMaterials.length ? overview.lowStockMaterials.map((item) => <div className="inventory-overview-row" key={item.sku}><span><b>{item.name}</b><small>{item.sku} · reorder at {item.reorderLevel} {item.unit}</small></span><strong>{item.stock} {item.unit}</strong></div>) : <p className="inventory-empty">No raw materials are below their reorder level.</p>}</section><section className="panel inventory-overview-panel"><h3><Factory size={16} /> Work in progress</h3>{overview?.workInProgress.length ? overview.workInProgress.map((item) => <div className="inventory-overview-row" key={item.sku}><span><b>{item.name}</b><small>{item.sku}</small></span><strong>{item.quantity} {item.unit}</strong></div>) : <p className="inventory-empty">No work-in-progress records yet. Production will populate this view in Phase 3.</p>}</section></div></section>;
}

function ProductTable({ title, description, products, loading, query, setQuery, statusFilter, setStatusFilter, canManage, canAdjust, onView, onEdit, onAdjust, onDeactivate }: { title: string; description: string; products: SalesProduct[]; loading: boolean; query: string; setQuery: (value: string) => void; statusFilter: string; setStatusFilter: (value: string) => void; canManage: boolean; canAdjust: boolean; onView: (item: SalesProduct) => void; onEdit: (item: SalesProduct) => void; onAdjust: (item: SalesProduct) => void; onDeactivate: (item: SalesProduct) => void }) {
  return <section className="panel inventory-list-panel"><div className="inventory-section-heading"><div><h3>{title}</h3><p>{description}</p></div></div><div className="inventory-filters"><label className="inventory-search"><Search size={15} /><input data-testid="inventory-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search item, SKU, supplier or barcode..." /></label><label><ListFilter size={14} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All</option><option>In Stock</option><option>Low Stock</option><option>Out of Stock</option></select></label></div>{loading ? <p className="inventory-empty">Loading inventory…</p> : products.length ? <div className="inventory-list inventory-class-list"><div className="inventory-list-head"><span>Item</span><span>SKU / Category</span><span>Unit</span><span>Available</span><span>Cost / Price</span><span>Status</span><span>Actions</span></div>{products.map((item) => <ProductRow key={item.sku} item={item} canManage={canManage} canAdjust={canAdjust} onView={() => onView(item)} onEdit={() => onEdit(item)} onAdjust={() => onAdjust(item)} onDeactivate={() => onDeactivate(item)} />)}</div> : <p className="inventory-empty">No {title.toLowerCase()} match the current filters.</p>}</section>;
}
function ProductRow({ item, canManage, canAdjust, onView, onEdit, onAdjust, onDeactivate }: { item: SalesProduct; canManage: boolean; canAdjust: boolean; onView: () => void; onEdit: () => void; onAdjust: () => void; onDeactivate: () => void }) {
  const currentStatus = stockStatus(item);
  return <div className="inventory-list-row"><div><strong>{item.name}</strong><small>{item.brand || 'Unbranded'} · {item.productType || 'General material'}</small></div><div><b>{item.sku}</b><small>{item.category}{item.variant ? ` · ${item.variant}` : ''}</small></div><span>{item.unit}</span><strong>{item.stock.toLocaleString()}</strong><span>{money(item.inventoryClass === 'RAW_MATERIAL' ? item.purchaseCost || 0 : item.price)}</span><span className={`inventory-status ${currentStatus.toLowerCase().replaceAll(' ', '-')}`}>{currentStatus}</span><div className="inventory-row-actions"><button className="icon-button" type="button" title="View" onClick={onView}><Eye size={14} /></button>{canManage && <button className="icon-button" type="button" onClick={onEdit}>Edit</button>}{canAdjust && <button className="icon-button" type="button" onClick={onAdjust}>Adj</button>}{canManage && <button className="icon-button danger" type="button" onClick={onDeactivate}>Off</button>}</div></div>;
}
function MovementTable({ movements, loading, query, setQuery, filter, setFilter }: { movements: StockMovement[]; loading: boolean; query: string; setQuery: (value: string) => void; filter: string; setFilter: (value: string) => void }) {
  const types = Array.from(new Set(movements.map((item) => item.movementType)));
  const rows = movements.filter((item) => `${item.sku} ${item.movementType} ${item.sourceReference}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'All' || item.movementType === filter));
  return <section className="panel inventory-list-panel"><div className="inventory-section-heading"><div><h3><ClipboardList size={16} /> Stock Movements</h3><p>Balance changes include source transaction, actor, before/after balance and sync state.</p></div></div><div className="inventory-filters"><label className="inventory-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search SKU or source reference..." /></label><label><ListFilter size={14} /><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>All</option>{types.map((type) => <option key={type}>{type}</option>)}</select></label></div>{loading ? <p className="inventory-empty">Loading movement ledger…</p> : rows.length ? <div className="inventory-list movement-list"><div className="inventory-list-head"><span>Timestamp</span><span>Item</span><span>Movement</span><span>Quantity</span><span>Balance</span><span>Source</span><span>Sync</span></div>{rows.map((item) => <div className="inventory-list-row" key={item.id}><span>{new Date(item.timestamp).toLocaleString()}</span><div><b>{item.sku}</b><small>{item.actorUserId}</small></div><span>{item.movementType}</span><span>{item.quantity > 0 ? '+' : ''}{item.quantity} {item.unit}</span><span>{item.previousBalance} → {item.newBalance}</span><span>{item.sourceReference || '—'}</span><span className="inventory-status in-stock">{item.syncStatus}</span></div>)}</div> : <p className="inventory-empty">No stock movements recorded yet.</p>}</section>;
}
function ConfigPanel({ configs, categories, canConfigure, form, setForm, onSubmit }: { configs: InventoryConfiguration[]; categories: string[]; canConfigure: boolean; form: { configType: string; name: string; baseUnit: string; conversionFactor: string }; setForm: (value: { configType: string; name: string; baseUnit: string; conversionFactor: string }) => void; onSubmit: (event: FormEvent) => void }) {
  return <section className="panel inventory-config-panel"><div className="inventory-section-heading"><div><h3><Settings2 size={16} /> Categories and Units</h3><p>Conversions are explicit per configured unit. Truckload capacity is never assumed.</p></div></div>{canConfigure && <form className="inventory-config-form" onSubmit={onSubmit}><select value={form.configType} onChange={(event) => setForm({ ...form, configType: event.target.value })}><option value="UNIT">Unit</option><option value="CATEGORY">Category</option></select><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Truckload or Quarry Dust" /><input value={form.baseUnit} onChange={(event) => setForm({ ...form, baseUnit: event.target.value })} placeholder="Base unit" /><input required type="number" min="0.0001" step="any" value={form.conversionFactor} onChange={(event) => setForm({ ...form, conversionFactor: event.target.value })} placeholder="Conversion factor" /><button className="primary-button compact-button" type="submit">Add</button></form>}<div className="inventory-config-list"><div><b>Existing categories</b>{categories.length ? categories.map((item) => <span key={item}>{item}</span>) : <small>No categories yet.</small>}</div><div><b>Configured units</b>{[...units.map((name) => ({ id: name, name, baseUnit: name === 'Truckload' ? 'Explicit configuration required' : name, conversionFactor: 1 })), ...configs.filter((item) => item.configType === 'UNIT')].map((item) => <span key={item.id}>{item.name} <small>{item.baseUnit} · ×{item.conversionFactor}</small></span>)}</div></div></section>;
}
function ViewModal({ product, onClose }: { product: SalesProduct; onClose: () => void }) { return <div className="inventory-modal-backdrop"><section className="inventory-modal"><div className="inventory-modal-heading"><h3>{product.name}</h3><button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><div className="inventory-detail-grid"><span>SKU<b>{product.sku}</b></span><span>Class<b>{product.inventoryClass}</b></span><span>Available<b>{product.stock} {product.unit}</b></span><span>Purchase cost<b>{money(product.purchaseCost || 0)}</b></span><span>Reorder level<b>{product.reorderLevel || 0} {product.unit}</b></span><span>Supplier<b>{product.supplier || 'Not recorded'}</b></span><span>Category<b>{product.category}</b></span><span>Status<b>{stockStatus(product)}</b></span></div><div className="inventory-modal-actions"><button className="outline compact-button" type="button" onClick={onClose}>Close</button></div></section></div>; }
function ProductModal({ mode, form, setForm, onSubmit, onClose }: { mode: 'create' | 'edit'; form: ProductForm; setForm: (value: ProductForm) => void; onSubmit: (event: FormEvent) => void; onClose: () => void }) { const fields = ['sku', 'name', 'category', 'brand', 'productType', 'variant', 'unit', 'stock', 'price', 'inventoryClass', 'purchaseCost', 'reorderLevel', 'reservedStock', 'supplier', 'dimensions', 'blockType', 'productionBatchRef', 'productionDate', 'processingStage', 'expectedCompletionDate', 'damagedQuantity', 'barcode']; return <div className="inventory-modal-backdrop"><form className="inventory-modal inventory-wide-modal" onSubmit={onSubmit}><div className="inventory-modal-heading"><h3>{mode === 'edit' ? 'Edit Inventory Item' : 'Add Inventory Item'}</h3><button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><div className="inventory-form-grid">{fields.map((field) => <label key={field}>{field === 'inventoryClass' ? 'Inventory classification' : field === 'productType' ? 'Product type' : field.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase())}{field === 'inventoryClass' ? <select value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })}><option value="RAW_MATERIAL">Raw Material</option><option value="WORK_IN_PROGRESS">Work in Progress</option><option value="FINISHED_GOOD">Finished Good</option></select> : field === 'unit' ? <select value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })}>{units.map((unit) => <option key={unit}>{unit}</option>)}</select> : <input required={['sku', 'name', 'category'].includes(field)} type={numericFields.has(field) ? 'number' : dateFields.has(field) ? 'date' : 'text'} min={numericFields.has(field) ? '0' : undefined} step="any" value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} />}</label>)}</div><div className="inventory-modal-actions"><button className="outline compact-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button compact-button" type="submit">{mode === 'edit' ? 'Save Changes' : 'Save Item'}</button></div></form></div>; }
function AdjustmentModal({ product, adjustment, setAdjustment, onSubmit, onClose }: { product: SalesProduct; adjustment: { quantity: string; reason: string }; setAdjustment: (value: { quantity: string; reason: string }) => void; onSubmit: (event: FormEvent) => void; onClose: () => void }) { return <div className="inventory-modal-backdrop"><form className="inventory-modal inventory-adjust-modal" onSubmit={onSubmit}><div className="inventory-modal-heading"><h3>Adjust Stock</h3><button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><p><strong>{product.name}</strong><br />Current balance: {product.stock} {product.unit}</p><label>Adjustment quantity<input required type="number" step="any" value={adjustment.quantity} onChange={(event) => setAdjustment({ ...adjustment, quantity: event.target.value })} placeholder="Use a negative number to remove stock" /></label><label>Reason<textarea required value={adjustment.reason} onChange={(event) => setAdjustment({ ...adjustment, reason: event.target.value })} placeholder="e.g. Verified physical stock count" /></label><div className="inventory-modal-actions"><button className="outline compact-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button compact-button" type="submit">Save Adjustment</button></div></form></div>; }
