import { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, Plus, Power, Search, X } from 'lucide-react';
import { MasterType, useFactory } from '../context/FactoryContext';
import { CompanyType, DrilldownState, MATERIAL_TYPES, NavPage, Party, Product, Section, Vendor } from '../types/factory';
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
    materialTypes,
    customMaterialTypes,
    activeSectionNames,
    workspaceScope,
    getPartyType,
    can,
    canViewValues,
    saveMaster,
    toggleMasterActive,
    saveMaterialType,
    toggleMaterialTypeActive,
    showToast,
  } = useFactory();

  const canEditMasters = can('masters');
  const canEditParty = can('party') || canEditMasters;
  const canManageMaterialNames = canEditMasters || can('material');

  type MastersTab = MasterType | 'materialType';
  const availableTabs: { id: MastersTab; label: string }[] = useMemo(() => {
    const tabs: { id: MastersTab; label: string }[] = [];
    if (canEditParty) tabs.push({ id: 'party', label: `Parties (${parties.length})` });
    if (canEditMasters) {
      tabs.push({ id: 'product', label: `Products (${products.length})` });
      tabs.push({ id: 'section', label: `Sections (${sections.length})` });
      tabs.push({ id: 'vendor', label: `Vendors (${vendors.length})` });
    }
    if (canManageMaterialNames) {
      tabs.push({ id: 'materialType', label: `Materials (${materialTypes.length})` });
    }
    return tabs;
  }, [canEditMasters, canEditParty, canManageMaterialNames, materialTypes.length, parties.length, products.length, sections.length, vendors.length]);

  const [tab, setTab] = useState<MastersTab>('party');
  const [newMaterialName, setNewMaterialName] = useState('');
  const [savingMaterialName, setSavingMaterialName] = useState(false);
  const [editingMatId, setEditingMatId] = useState<string | null>(null);
  const [editingMatLabel, setEditingMatLabel] = useState('');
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

    if (tab === 'materialType') return;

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

  const filteredBuiltinMaterials = useMemo(
    () =>
      MATERIAL_TYPES.filter(
        (m) => !q || `${m.label} ${m.key}`.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredCustomMaterials = useMemo(
    () =>
      customMaterialTypes.filter(
        (m) => !q || `${m.label} ${m.key}`.toLowerCase().includes(q)
      ),
    [customMaterialTypes, q]
  );

  const handleQuickAddMaterialType = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMaterialName.trim();
    if (!clean) {
      showToast('Enter a packing material name.', 'error');
      return;
    }
    setSavingMaterialName(true);
    try {
      await saveMaterialType({ label: clean });
      setNewMaterialName('');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not add material name'), 'error');
    } finally {
      setSavingMaterialName(false);
    }
  };

  if (!canEditParty && !canManageMaterialNames) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl py-14 text-center text-sm text-slate-500 dark:text-slate-400">
        You do not have permission to edit Masters.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
            Factory Masters
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage customer parties, product catalog, factory sections, and packing material vendors.
          </p>
        </div>

        {tab !== 'materialType' && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-bold transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Add {tab === 'party' ? 'Party' : tab === 'product' ? 'Product' : tab === 'section' ? 'Section' : 'Vendor'}
          </button>
        )}
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-full shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          {availableTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setFormOpen(false);
                resetForm();
              }}
              className={`h-8 px-4 text-xs font-bold rounded-full transition-colors ${
                tab === t.id
                  ? 'bg-[#2D8B19] dark:bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={tab === 'materialType' ? 'Search materials...' : `Search ${tab}...`}
            className="w-full h-10 pl-10 pr-4 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none shadow-[0_2px_8px_rgba(15,23,42,0.02)]"
          />
        </div>
      </div>

      {tab === 'party' && (
        <div className="flex flex-wrap items-center gap-2">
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
              className={`h-8 px-3.5 rounded-full text-xs font-bold border transition-colors ${
                partyTypeFilter === f.id
                  ? 'border-[#2D8B19] bg-[#EEFBF0] dark:bg-emerald-950/50 text-[#2D8B19] dark:text-emerald-300 dark:border-emerald-700'
                  : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Inline Add / Edit Card */}
      {formOpen && tab !== 'materialType' && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Company Type *
                </label>
                <select
                  value={companyType}
                  onChange={(e) => setCompanyType(e.target.value as CompanyType)}
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none uppercase"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Section *
                </label>
                <select
                  value={sec}
                  onChange={(e) => setSec(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none tabular-nums"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none tabular-nums"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none uppercase"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none tabular-nums"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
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
                  className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : editId ? 'Save Changes' : 'Save Record'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="h-10 px-5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Tables */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
        {tab === 'party' && (
          <>
            {/* Mobile Party Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredParties.map((p) => {
                const partyOrders = orders.filter((o) => o.party === p.name && !o.cancel);
                const pending = partyOrders.filter(isActiveItem);
                const dispatched = partyOrders.filter((o) => o.stage === 6);
                return (
                  <div key={`mob_${p.id}`} className={`p-4 space-y-2.5 ${!p.active ? 'opacity-55' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {getPartyType(p) === 'own' ? 'Own Company' : 'Third Party'}
                          {[p.city, p.state].filter(Boolean).length ? ` · ${[p.city, p.state].filter(Boolean).join(', ')}` : ''}
                          {!p.active ? ' · Inactive' : ''}
                        </div>
                        {(p.person || p.mobile) && (
                          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                            {[p.person, p.mobile].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditParty(p)}
                          className="h-9 w-9 flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#2D8B19]"
                          aria-label={`Edit ${p.name}`}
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
                          className="h-9 w-9 flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                          aria-label={p.active ? `Deactivate ${p.name}` : `Activate ${p.name}`}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDrilldown({ title: `${p.name} — All Orders`, items: partyOrders })
                        }
                        className="px-3 py-1 rounded-full bg-[#F5F6F8] dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums"
                      >
                        All ({partyOrders.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDrilldown({ title: `${p.name} — Pending`, items: pending })
                        }
                        className="px-3 py-1 rounded-full bg-[#FFF8EB] dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 tabular-nums"
                      >
                        Pending ({pending.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDrilldown({ title: `${p.name} — Dispatched`, items: dispatched })
                        }
                        className="px-3 py-1 rounded-full bg-[#EEFBF0] dark:bg-emerald-950/40 text-[#2D8B19] dark:text-emerald-300 tabular-nums"
                      >
                        Done ({dispatched.length})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Party Table */}
            <div className="hidden md:block overflow-x-auto max-h-[65vh]">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-[#FAFBFD] dark:bg-slate-950">
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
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
                      <tr key={p.id} className={`hover:bg-[#FAFBFD] dark:hover:bg-slate-800/40 transition-colors ${!p.active ? 'opacity-50' : ''}`}>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                          <div className="text-xs text-slate-500">
                            <span
                              className={
                                getPartyType(p) === 'own'
                                  ? 'text-[#2D8B19] dark:text-emerald-400 font-semibold'
                                  : ''
                              }
                            >
                              {getPartyType(p) === 'own' ? 'Own Company · Encyclo Group' : 'Third Party'}
                            </span>
                            {p.gst ? ` · GST: ${p.gst}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div>{p.person || '—'}</div>
                          <div className="tabular-nums">{p.mobile || ''}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {[p.city, p.state].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenDrilldown({ title: `${p.name} — All Orders`, items: partyOrders })
                              }
                              className="px-2.5 py-0.5 rounded-full bg-[#F5F6F8] dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 tabular-nums"
                            >
                              All ({partyOrders.length})
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenDrilldown({ title: `${p.name} — Pending`, items: pending })
                              }
                              className="px-2.5 py-0.5 rounded-full bg-[#FFF8EB] dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 tabular-nums"
                            >
                              Pending ({pending.length})
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenDrilldown({ title: `${p.name} — Dispatched`, items: dispatched })
                              }
                              className="px-2.5 py-0.5 rounded-full bg-[#EEFBF0] dark:bg-emerald-950/40 text-[#2D8B19] dark:text-emerald-300 hover:bg-emerald-100/80 tabular-nums"
                            >
                              Dispatched ({dispatched.length})
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-bold">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full ${
                              p.active
                                ? 'bg-[#EEFBF0] dark:bg-emerald-950/50 text-[#2D8B19] dark:text-emerald-300'
                                : 'bg-[#F5F6F8] dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            {p.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditParty(p)}
                            className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 hover:text-[#2D8B19] mr-1 transition-colors"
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
                            className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors"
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
          </>
        )}

        {tab === 'product' && (
          <>
            {/* Mobile Product Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredProducts.map((p) => (
                <div key={`mob_${p.id}`} className={`p-4 flex items-start justify-between gap-3 ${!p.active ? 'opacity-55' : ''}`}>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {p.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {p.sec}
                      {p.brand ? ` · ${p.brand}` : ''}
                      {p.pack ? ` · ${p.pack}` : ''}
                    </div>
                    {(p.pk || p.lab || p.out) && (
                      <div className="text-xs text-slate-500 truncate">
                        {p.pk || [p.lab, p.out].filter(Boolean).join(' / ')}
                      </div>
                    )}
                    {canViewValues && (p.rate || p.mrp) && (
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums pt-0.5">
                        {p.rate ? `Rate ${formatINR(p.rate, true)}` : ''}
                        {p.rate && p.mrp ? ' · ' : ''}
                        {p.mrp ? `MRP ${formatINR(p.mrp, true)}` : ''}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditProduct(p)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      aria-label={`Edit ${p.name}`}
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
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      aria-label={p.active ? `Deactivate ${p.name}` : `Activate ${p.name}`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Product Table */}
            <div className="hidden md:block overflow-x-auto max-h-[65vh]">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-[#FAFBFD] dark:bg-slate-950">
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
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
                          className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors mr-1"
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
                          className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors"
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
          </>
        )}

        {tab === 'section' && (
          <>
            {/* Mobile Section Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSections.map((s) => (
                <div key={`mob_${s.id}`} className={`p-4 flex items-center justify-between gap-3 ${!s.active ? 'opacity-55' : ''}`}>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {s.name}{' '}
                      <span className="font-mono text-xs font-medium text-slate-500">({s.code})</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {s.desc || (s.active ? 'Active' : 'Inactive')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSection(s)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      aria-label={`Edit ${s.name}`}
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
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      aria-label={s.active ? `Deactivate ${s.name}` : `Activate ${s.name}`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Section Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-[#FAFBFD] dark:bg-slate-950">
                    <th className="py-3 px-4">Section</th>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSections.map((s) => (
                    <tr key={s.id} className={`hover:bg-[#FAFBFD] dark:hover:bg-slate-800/40 transition-colors ${!s.active ? 'opacity-50' : ''}`}>
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">{s.name}</td>
                      <td className="py-3.5 px-4 font-mono text-xs">{s.code}</td>
                      <td className="py-3.5 px-4 text-xs text-slate-500">{s.desc || '—'}</td>
                      <td className="py-3.5 px-4 text-xs font-bold">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full ${
                            s.active
                              ? 'bg-[#EEFBF0] dark:bg-emerald-950/50 text-[#2D8B19] dark:text-emerald-300'
                              : 'bg-[#F5F6F8] dark:bg-slate-800 text-slate-400'
                          }`}
                        >
                          {s.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditSection(s)}
                          className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors mr-1"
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
                          className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors"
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
          </>
        )}

        {tab === 'vendor' && (
          <>
            {/* Mobile Vendor Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredVendors.map((v) => (
                <div key={`mob_${v.id}`} className={`p-4 space-y-2 ${!v.active ? 'opacity-55' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {v.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {v.mat || 'All materials'} · Lead {v.days}d
                        {v.city ? ` · ${v.city}` : ''}
                      </div>
                      {(v.person || v.mobile) && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                          {[v.person, v.mobile].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditVendor(v)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        aria-label={`Edit ${v.name}`}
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
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        aria-label={v.active ? `Deactivate ${v.name}` : `Activate ${v.name}`}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {can('material') && (
                    <button
                      type="button"
                      onClick={() => onNavigate('vendor-history')}
                      className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline"
                    >
                      View vendor history →
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Vendor Table */}
            <div className="hidden md:block overflow-x-auto max-h-[65vh]">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-[#FAFBFD] dark:bg-slate-950">
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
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
                            className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline"
                          >
                            Vendor history →
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditVendor(v)}
                          className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors mr-1"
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
                          className="p-2 rounded-full text-slate-500 hover:bg-[#F5F6F8] dark:hover:bg-slate-800 transition-colors"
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
          </>
        )}

        {tab === 'materialType' && (
          <div className="p-4 sm:p-6 space-y-6">
            <form
              onSubmit={handleQuickAddMaterialType}
              className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-2xl bg-[#F5F8F4] dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50"
            >
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                  Add New Packing Material Name
                </label>
                <input
                  type="text"
                  value={newMaterialName}
                  onChange={(e) => setNewMaterialName(e.target.value)}
                  placeholder="e.g. Foil, Mono Carton, Dropper, Leaflet, Shrink Wrap..."
                  className="w-full h-10 px-4 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingMaterialName || !newMaterialName.trim()}
                className="sm:mt-5 inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-50 shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {savingMaterialName ? 'Adding...' : 'Add Material'}
              </button>
            </form>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Built-in Packing Materials ({filteredBuiltinMaterials.length})
                </h3>
                <span className="text-[11px] font-medium text-slate-400">
                  Includes Outer &amp; Inner
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {filteredBuiltinMaterials.map((m) => (
                  <div
                    key={m.key}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/60"
                  >
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                      {m.label}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                      Built-in
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Custom Packing Materials ({filteredCustomMaterials.length})
              </h3>
              {filteredCustomMaterials.length === 0 ? (
                <div className="py-8 px-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  No custom packing material names added yet. Use the form above to add one — it will appear in Material Check, Material Order, Order Drawer, and Reports.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/70 dark:border-slate-800 rounded-xl overflow-hidden">
                  {filteredCustomMaterials.map((m) => {
                    const isEditing = editingMatId === m.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-slate-900 ${
                          !m.active ? 'opacity-55' : ''
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <input
                              type="text"
                              value={editingMatLabel}
                              onChange={(e) => setEditingMatLabel(e.target.value)}
                              className="flex-1 min-w-0 h-9 px-3 text-sm rounded-full border border-emerald-400 dark:border-emerald-600 bg-white dark:bg-slate-950 focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (!editingMatLabel.trim()) return;
                                try {
                                  await saveMaterialType({
                                    id: m.id,
                                    label: editingMatLabel.trim(),
                                    active: m.active,
                                  });
                                  setEditingMatId(null);
                                } catch (err) {
                                  showToast(formatFirestoreErrorMessage(err, 'Rename failed'), 'error');
                                }
                              }}
                              className="h-9 w-9 flex items-center justify-center rounded-full bg-[#2D8B19] text-white shrink-0"
                              aria-label="Save name"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMatId(null)}
                              className="h-9 w-9 flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                              aria-label="Cancel rename"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {m.label}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Key: <span className="font-mono">{m.key}</span> · {m.active ? 'Active' : 'Hidden'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMatId(m.id);
                                  setEditingMatLabel(m.label);
                                }}
                                className="h-9 w-9 flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#2D8B19]"
                                aria-label={`Rename ${m.label}`}
                                title="Rename"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await toggleMaterialTypeActive(m.id);
                                  } catch (err) {
                                    showToast(formatFirestoreErrorMessage(err, 'Failed to update status'), 'error');
                                  }
                                }}
                                className="h-9 w-9 flex items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                aria-label={m.active ? `Hide ${m.label}` : `Activate ${m.label}`}
                                title={m.active ? 'Hide' : 'Activate'}
                              >
                                <Power className="w-4 h-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
