import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Power, Search } from 'lucide-react';
import { MasterType, useFactory } from '../context/FactoryContext';
import { CompanyType, DrilldownState, NavPage, Party, Product, Section, Vendor } from '../types/factory';
import { formatINR, isActiveItem, toTitleCase } from '../lib/factoryLogic';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function MastersView({
  onOpenDrilldown,
  onNavigate,
}: {
  onOpenDrilldown: (state: DrilldownState) => void;
  onNavigate: (page: NavPage) => void;
}) {
  const {
    parties,
    products,
    sections,
    vendors,
    orders,
    activeSectionNames,
    workspaceScope,
    getPartyType,
    can,
    canViewValues,
    saveMaster,
    toggleMasterActive,
    showToast,
  } = useFactory();

  const canEditMasters = can('masters');
  const canEditParty = can('party') || canEditMasters;

  const availableTabs: { id: MasterType; label: string }[] = useMemo(() => {
    const tabs: { id: MasterType; label: string }[] = [];
    if (canEditParty) tabs.push({ id: 'party', label: `Parties (${parties.length})` });
    if (canEditMasters) {
      tabs.push({ id: 'product', label: `Products (${products.length})` });
      tabs.push({ id: 'section', label: `Sections (${sections.length})` });
      tabs.push({ id: 'vendor', label: `Vendors (${vendors.length})` });
    }
    return tabs;
  }, [canEditMasters, canEditParty, parties.length, products.length, sections.length, vendors.length]);

  const [tab, setTab] = useState<MasterType>('party');
  const [partyTypeFilter, setPartyTypeFilter] = useState<'all' | CompanyType>('all');
  const [searchText, setSearchText] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Common + Type-specific form state
  const [name, setName] = useState('');
  const [companyType, setCompanyType] = useState<CompanyType>('third_party');
  const [person, setPerson] = useState('');
  const [mobile, setMobile] = useState('');
  const [wa, setWa] = useState('');
  const [addr, setAddr] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [gst, setGst] = useState('');
  const [email, setEmail] = useState('');
  const [rem, setRem] = useState('');

  // Product fields
  const [brand, setBrand] = useState('');
  const [sec, setSec] = useState(activeSectionNames[0] || 'Syrup');
  const [prodType, setProdType] = useState('');
  const [pack, setPack] = useState('');
  const [cont, setCont] = useState('');
  const [lab, setLab] = useState('');
  const [outSpec, setOutSpec] = useState('');
  const [pk, setPk] = useState('');
  const [mrp, setMrp] = useState('');
  const [rate, setRate] = useState('');
  const [bottleId, setBottleId] = useState('');
  const [capId, setCapId] = useState('');
  const [tubeId, setTubeId] = useState('');
  const [jarId, setJarId] = useState('');

  // Section fields
  const [secCode, setSecCode] = useState('');
  const [secDesc, setSecDesc] = useState('');

  // Vendor fields
  const [vendorMat, setVendorMat] = useState('Label, Outer');
  const [vendorDays, setVendorDays] = useState('15');

  useEffect(() => {
    if (!availableTabs.some((t) => t.id === tab) && availableTabs.length > 0) {
      setTab(availableTabs[0].id);
    }
  }, [availableTabs, tab]);

  const resetForm = () => {
    setEditId(null);
    setName('');
    setCompanyType(workspaceScope === 'own' ? 'own' : 'third_party');
    setPerson('');
    setMobile('');
    setWa('');
    setAddr('');
    setCity('');
    setStateVal('');
    setGst('');
    setEmail('');
    setRem('');
    setBrand('');
    setSec(activeSectionNames[0] || 'Syrup');
    setProdType('');
    setPack('');
    setCont('');
    setLab('');
    setOutSpec('');
    setPk('');
    setMrp('');
    setRate('');
    setBottleId('');
    setCapId('');
    setTubeId('');
    setJarId('');
    setSecCode('');
    setSecDesc('');
    setVendorMat('Label, Outer');
    setVendorDays('15');
  };

  const openAdd = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditParty = (p: Party) => {
    resetForm();
    setEditId(p.id);
    setName(p.name);
    setCompanyType(getPartyType(p));
    setPerson(p.person || '');
    setMobile(p.mobile || '');
    setWa(p.wa || '');
    setAddr(p.addr || '');
    setCity(p.city || '');
    setStateVal(p.state || '');
    setGst(p.gst || '');
    setEmail(p.email || '');
    setRem(p.rem || '');
    setFormOpen(true);
  };

  const openEditProduct = (p: Product) => {
    resetForm();
    setEditId(p.id);
    setName(p.name);
    setBrand(p.brand || '');
    setSec(p.sec || activeSectionNames[0] || 'Syrup');
    setProdType(p.type || '');
    setPack(p.pack || '');
    setCont(p.cont || '');
    setLab(p.lab || '');
    setOutSpec(p.out || '');
    setPk(p.pk || '');
    setMrp(p.mrp ? String(p.mrp) : '');
    setRate(p.rate ? String(p.rate) : '');
    setBottleId(p.bottleId || '');
    setCapId(p.capId || '');
    setTubeId(p.tubeId || '');
    setJarId(p.jarId || '');
    setFormOpen(true);
  };

  const openEditSection = (s: Section) => {
    resetForm();
    setEditId(s.id);
    setName(s.name);
    setSecCode(s.code);
    setSecDesc(s.desc || '');
    setFormOpen(true);
  };

  const openEditVendor = (v: Vendor) => {
    resetForm();
    setEditId(v.id);
    setName(v.name);
    setPerson(v.person || '');
    setMobile(v.mobile || '');
    setWa(v.wa || '');
    setAddr(v.addr || '');
    setCity(v.city || '');
    setVendorMat(v.mat || '');
    setVendorDays(String(v.days || 15));
    setRem(v.rem || '');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Name is required.', 'error');
      return;
    }

    let payload: Record<string, unknown> = {};
    if (tab === 'party') {
      payload = {
        name: toTitleCase(name.trim()),
        companyType,
        person: toTitleCase(person.trim()),
        mobile: mobile.trim(),
        wa: wa.trim(),
        addr: toTitleCase(addr.trim()),
        city: toTitleCase(city.trim()),
        state: toTitleCase(stateVal.trim()),
        gst: gst.trim().toUpperCase(),
        email: email.trim(),
        rem: rem.trim(),
      };
    } else if (tab === 'product') {
      payload = {
        name: toTitleCase(name.trim()),
        brand: toTitleCase(brand.trim()),
        sec,
        type: toTitleCase(prodType.trim()),
        pack: pack.trim(),
        cont: cont.trim(),
        lab: lab.trim(),
        out: outSpec.trim(),
        pk: pk.trim(),
        bottleId,
        capId,
        tubeId,
        jarId,
        mrp: Math.max(0, Number(mrp) || 0),
        rate: Math.max(0, Number(rate) || 0),
      };
    } else if (tab === 'section') {
      payload = {
        name: toTitleCase(name.trim()),
        code: secCode.trim().toUpperCase() || name.trim().slice(0, 3).toUpperCase(),
        desc: secDesc.trim(),
      };
    } else if (tab === 'vendor') {
      payload = {
        name: toTitleCase(name.trim()),
        person: toTitleCase(person.trim()),
        mobile: mobile.trim(),
        wa: wa.trim(),
        addr: toTitleCase(addr.trim()),
        city: toTitleCase(city.trim()),
        mat: vendorMat.trim() || 'Label, Outer',
        days: Math.min(365, Math.max(1, Number(vendorDays) || 15)),
        rem: rem.trim(),
      };
    }

    setSaving(true);
    try {
      await saveMaster(tab, payload, editId);
      setFormOpen(false);
      resetForm();
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not save record'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const q = searchText.trim().toLowerCase();

  const filteredParties = useMemo(
    () =>
      parties.filter((p) => {
        if (partyTypeFilter !== 'all' && getPartyType(p) !== partyTypeFilter) return false;
        return (
          !q || `${p.name} ${p.city || ''} ${p.mobile || ''} ${p.gst || ''}`.toLowerCase().includes(q)
        );
      }),
    [getPartyType, parties, partyTypeFilter, q]
  );

  const partyCounts = useMemo(() => {
    let own = 0;
    let tp = 0;
    for (const p of parties) {
      if (getPartyType(p) === 'own') own++;
      else tp++;
    }
    return { total: parties.length, own, tp };
  }, [getPartyType, parties]);

  const filteredProducts = useMemo(
    () =>
      products.filter(
        (p) => !q || `${p.name} ${p.brand || ''} ${p.sec} ${p.pack || ''}`.toLowerCase().includes(q)
      ),
    [products, q]
  );

  const filteredSections = useMemo(
    () =>
      sections.filter(
        (s) => !q || `${s.name} ${s.code} ${s.desc || ''}`.toLowerCase().includes(q)
      ),
    [q, sections]
  );

  const filteredVendors = useMemo(
    () =>
      vendors.filter(
        (v) => !q || `${v.name} ${v.city || ''} ${v.mat || ''}`.toLowerCase().includes(q)
      ),
    [q, vendors]
  );

  if (!canEditParty) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-14 text-center text-sm text-slate-500">
        You do not have permission to edit Masters.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Factory Masters</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage customer parties, product catalog, factory sections, and packing material vendors.
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-sm font-semibold transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add {tab === 'party' ? 'Party' : tab === 'product' ? 'Product' : tab === 'section' ? 'Section' : 'Vendor'}
        </button>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          {availableTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setFormOpen(false);
                resetForm();
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={`Search ${tab}...`}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:border-sky-600 focus:outline-none"
          />
        </div>
      </div>

      {tab === 'party' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${partyCounts.total})` },
              { id: 'third_party', label: `Third Party (${partyCounts.tp})` },
              { id: 'own', label: `Encyclo Group / Own (${partyCounts.own})` },
            ] as { id: 'all' | CompanyType; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPartyTypeFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                partyTypeFilter === f.id
                  ? 'border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Inline Add / Edit Card */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-slate-900 dark:text-white">
              {editId ? 'Edit' : 'Add New'}{' '}
              {tab === 'party' ? 'Party' : tab === 'product' ? 'Product' : tab === 'section' ? 'Section' : 'Vendor'}
            </h2>
          </div>

          {tab === 'party' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Party / Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Company Type *
                </label>
                <select
                  value={companyType}
                  onChange={(e) => setCompanyType(e.target.value as CompanyType)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="third_party">Third-Party Customer</option>
                  <option value="own">Own Company (Encyclo Group)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Mobile
                </label>
                <input
                  type="text"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={wa}
                  onChange={(e) => setWa(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  State
                </label>
                <input
                  type="text"
                  value={stateVal}
                  onChange={(e) => setStateVal(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  GSTIN
                </label>
                <input
                  type="text"
                  value={gst}
                  onChange={(e) => setGst(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Address
                </label>
                <input
                  type="text"
                  value={addr}
                  onChange={(e) => setAddr(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {tab === 'product' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Section *
                </label>
                <select
                  value={sec}
                  onChange={(e) => setSec(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {[...new Set([...activeSectionNames, sec])].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Brand
                </label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Pack Size
                </label>
                <input
                  type="text"
                  value={pack}
                  onChange={(e) => setPack(e.target.value)}
                  placeholder="e.g. 200ml"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Container
                </label>
                <input
                  type="text"
                  value={cont}
                  onChange={(e) => setCont(e.target.value)}
                  placeholder="e.g. Amber PET Bottle"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Default Rate (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  MRP (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Label Spec
                </label>
                <input
                  type="text"
                  value={lab}
                  onChange={(e) => setLab(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Outer Box Spec
                </label>
                <input
                  type="text"
                  value={outSpec}
                  onChange={(e) => setOutSpec(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Default Packing Materials
                </label>
                <input
                  type="text"
                  value={pk}
                  onChange={(e) => setPk(e.target.value)}
                  placeholder="Label, Outer, Bottle, Cap"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {tab === 'section' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Section Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Short Code
                </label>
                <input
                  type="text"
                  value={secCode}
                  onChange={(e) => setSecCode(e.target.value)}
                  placeholder="e.g. SYR"
                  maxLength={10}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={secDesc}
                  onChange={(e) => setSecDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {tab === 'vendor' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Vendor Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Materials Supplied
                </label>
                <input
                  type="text"
                  value={vendorMat}
                  onChange={(e) => setVendorMat(e.target.value)}
                  placeholder="Label, Outer, Sleeve, Tube, Bottle, Cap, Jar"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Lead Time (Days) *
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={vendorDays}
                  onChange={(e) => setVendorDays(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Mobile
                </label>
                <input
                  type="text"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : editId ? 'Save Changes' : 'Save Record'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Tables */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {tab === 'party' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Party Name</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">City / State</th>
                  <th className="py-3 px-4">Orders</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredParties.map((p) => {
                  const partyOrders = orders.filter((o) => o.party === p.name && !o.cancel);
                  const pending = partyOrders.filter(isActiveItem);
                  const dispatched = partyOrders.filter((o) => o.stage === 6);
                  return (
                    <tr key={p.id} className={!p.active ? 'opacity-50' : ''}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                        <div className="text-xs text-slate-500">
                          <span
                            className={
                              getPartyType(p) === 'own'
                                ? 'text-sky-700 dark:text-sky-400 font-medium'
                                : ''
                            }
                          >
                            {getPartyType(p) === 'own' ? 'Own Company · Encyclo Group' : 'Third Party'}
                          </span>
                          {p.gst ? ` · GST: ${p.gst}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <div>{p.person || '—'}</div>
                        <div className="tabular-nums">{p.mobile || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {[p.city, p.state].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-2 text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDrilldown({ title: `${p.name} — All Orders`, items: partyOrders })
                            }
                            className="text-sky-700 dark:text-sky-400 hover:underline"
                          >
                            All ({partyOrders.length})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDrilldown({ title: `${p.name} — Pending`, items: pending })
                            }
                            className="text-amber-700 dark:text-amber-400 hover:underline"
                          >
                            Pending ({pending.length})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDrilldown({ title: `${p.name} — Dispatched`, items: dispatched })
                            }
                            className="text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            Dispatched ({dispatched.length})
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={p.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}>
                          {p.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditParty(p)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await toggleMasterActive('party', p.id);
                            } catch (err) {
                              showToast(formatFirestoreErrorMessage(err, 'Failed to update status'), 'error');
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title={p.active ? 'Deactivate' : 'Activate'}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'product' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Product Name</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Pack & Container</th>
                  {canViewValues && (
                    <>
                      <th className="py-3 px-4 text-right">Rate</th>
                      <th className="py-3 px-4 text-right">MRP</th>
                    </>
                  )}
                  <th className="py-3 px-4">Packing Specs</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className={!p.active ? 'opacity-50' : ''}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                      {p.brand && <div className="text-xs text-slate-500">{p.brand}</div>}
                    </td>
                    <td className="py-3 px-4">{p.sec}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {[p.pack, p.cont].filter(Boolean).join(' · ') || '—'}
                    </td>
                    {canViewValues && (
                      <>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {p.rate ? formatINR(p.rate, true) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {p.mrp ? formatINR(p.mrp, true) : '—'}
                        </td>
                      </>
                    )}
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {p.pk || [p.lab, p.out].filter(Boolean).join(' / ') || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await toggleMasterActive('product', p.id);
                          } catch (err) {
                            showToast(formatFirestoreErrorMessage(err, 'Failed to update status'), 'error');
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={p.active ? 'Deactivate' : 'Activate'}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'section' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSections.map((s) => (
                  <tr key={s.id} className={!s.active ? 'opacity-50' : ''}>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{s.name}</td>
                    <td className="py-3 px-4 font-mono text-xs">{s.code}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{s.desc || '—'}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={s.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}>
                        {s.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditSection(s)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await toggleMasterActive('section', s.id);
                          } catch (err) {
                            showToast(formatFirestoreErrorMessage(err, 'Failed to update status'), 'error');
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={s.active ? 'Deactivate' : 'Activate'}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'vendor' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Vendor Name</th>
                  <th className="py-3 px-4">Materials</th>
                  <th className="py-3 px-4 text-right">Lead Time</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Ledger</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVendors.map((v) => (
                  <tr key={v.id} className={!v.active ? 'opacity-50' : ''}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{v.name}</div>
                      {v.city && <div className="text-xs text-slate-500">{v.city}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs">{v.mat || 'All'}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{v.days}d</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {v.person || '—'} {v.mobile ? `· ${v.mobile}` : ''}
                    </td>
                    <td className="py-3 px-4">
                      {can('material') && (
                        <button
                          type="button"
                          onClick={() => onNavigate('vendor-history')}
                          className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                        >
                          Vendor history →
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditVendor(v)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 mr-1"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await toggleMasterActive('vendor', v.id);
                          } catch (err) {
                            showToast(formatFirestoreErrorMessage(err, 'Failed to update status'), 'error');
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={v.active ? 'Deactivate' : 'Activate'}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
