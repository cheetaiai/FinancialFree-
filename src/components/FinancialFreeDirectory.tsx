import React, { useState, useEffect } from "react";
import { Search, UserPlus, FileDown, X, Phone, MapPin, Tag, RefreshCw, CheckCircle2, QrCode, Share2 } from "lucide-react";
import { Person } from "../types";
import { api, localVault, FF_PEOPLE_DIRECTORY_KEY } from "../lib/api";
import { exportPeopleDirectoryPdf } from "../lib/pdfExport";
import { PersonQrCodeModal } from "./people/PersonQrCodeModal";
import { useToast } from "../context/ToastContext";

interface FinancialFreeDirectoryProps {
  people?: Person[];
  onSelectPerson?: (personId: string) => void;
  onRefreshParent?: () => void;
  onOpenAddPersonModal?: () => void;
  embedded?: boolean;
}

export default function FinancialFreeDirectory({
  people: externalPeople,
  onSelectPerson,
  onRefreshParent,
  onOpenAddPersonModal,
  embedded = false
}: FinancialFreeDirectoryProps) {
  // 1. Initialize state directly from localVault and localStorage (strictly real people only)
  const [people, setPeople] = useState<any[]>(() => {
    try {
      // Purge any legacy mock entries
      const saved = localStorage.getItem(FF_PEOPLE_DIRECTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const clean = parsed.filter((p: any) => {
            const n = (p.name || p.full_name || '').toLowerCase();
            return !n.includes('rohan') && !n.includes('verma') && !n.includes('varma') && p.id !== '1';
          });
          if (clean.length > 0) return clean;
        }
      }
      // Check local vault for real people
      const vaultPeople = localVault.getPeople();
      if (vaultPeople.length > 0) {
        return vaultPeople.map(p => ({
          id: p.id,
          name: p.full_name,
          category: p.category || "General",
          status: p.status || (Number(p.remaining_balance || 0) === 0 ? "Cleared" : "Pending"),
          amount: p.total_given || p.remaining_balance || 0,
          phone: p.phone || "",
          city: p.address || ""
        }));
      }
      return [];
    } catch (e) {
      return [];
    }
  });

  // Keep state synced with externalPeople from parent if provided
  useEffect(() => {
    if (externalPeople && Array.isArray(externalPeople)) {
      const cleanExternal = externalPeople
        .filter(p => {
          const n = (p.full_name || '').toLowerCase();
          return !n.includes('rohan') && !n.includes('verma') && !n.includes('varma') && p.id !== '1';
        })
        .map(p => ({
          id: p.id,
          name: p.full_name,
          category: p.category || "General",
          status: p.status || (Number(p.remaining_balance || 0) === 0 ? "Cleared" : "Pending"),
          amount: p.total_given || p.remaining_balance || 0,
          phone: p.phone || "",
          city: p.address || ""
        }));
      setPeople(cleanExternal);
      try {
        localStorage.setItem(FF_PEOPLE_DIRECTORY_KEY, JSON.stringify(cleanExternal));
      } catch (e) {
        // ignore
      }
    }
  }, [externalPeople]);

  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("All Statuses");
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSharePerson = async (person: any) => {
    const matched = externalPeople?.find(ep => ep.id === person.id);
    const fullName = matched?.full_name || person.name || 'Contact';
    const net = Number(matched?.net_balance ?? matched?.remaining_balance ?? person.amount) || 0;
    const given = Number(matched?.total_given ?? person.amount) || 0;
    const returned = Number(matched?.total_returned ?? 0) || 0;
    const phone = matched?.phone || person.phone || '';
    const status = matched?.status || person.status || 'Active';

    const statusText = net > 0 ? 'Receivable (They owe you)' : net < 0 ? 'Payable (You owe them)' : 'Settled';
    const summaryText = [
      `--- FINANCIAL SUMMARY: ${fullName.toUpperCase()} ---`,
      phone ? `Phone: ${phone}` : null,
      `Status: ${status} [${statusText}]`,
      `Net Balance: ₹${Math.abs(net).toLocaleString('en-IN')}`,
      `Total Given: ₹${given.toLocaleString('en-IN')}`,
      `Total Returned: ₹${returned.toLocaleString('en-IN')}`,
      `Date: ${new Date().toLocaleDateString(undefined, { dateStyle: 'medium' })}`,
      `Verified via FinancialFree Vault`
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${fullName} - Financial Summary`,
          text: summaryText
        });
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          await navigator.clipboard.writeText(summaryText);
          showToast('Financial summary copied to clipboard!', 'success');
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(summaryText);
        showToast('Native share not supported on desktop. Summary copied to clipboard!', 'success');
      } catch {
        showToast('Unable to share summary.', 'error');
      }
    }
  };

  // Form State
  const [formData, setFormData] = useState({
    name: "",
    category: "Friends",
    status: "Pending",
    amount: "",
    phone: "",
    city: ""
  });

  // QR Modal state
  const [qrModalPerson, setQrModalPerson] = useState<Person | null>(null);

  // 2. Sync to localStorage
  useEffect(() => {
    try {
      const cleanPeople = people.filter(p => {
        const n = (p.name || '').toLowerCase();
        return !n.includes('rohan') && !n.includes('verma') && !n.includes('varma') && p.id !== '1';
      });
      localStorage.setItem(FF_PEOPLE_DIRECTORY_KEY, JSON.stringify(cleanPeople));
    } catch (e) {
      console.error("Failed to save to localStorage", e);
    }
  }, [people]);

  // Form submission handler
  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.amount) return;

    setIsSubmitting(true);

    try {
      // 1. Create real person with initial amount in Firestore & localVault
      const createdPerson = await api.createPerson({
        full_name: formData.name.trim(),
        phone: formData.phone.trim(),
        address: formData.city.trim(),
        category: formData.category,
        status: formData.status as any,
        total_given: Number(formData.amount),
        remaining_balance: Number(formData.amount),
        ...({ initial_amount: Number(formData.amount) } as any)
      });

      const newPersonFormatted = {
        id: createdPerson.id,
        name: createdPerson.full_name,
        category: createdPerson.category || formData.category,
        status: createdPerson.status || formData.status,
        amount: Number(formData.amount),
        phone: createdPerson.phone || formData.phone.trim(),
        city: createdPerson.address || formData.city.trim()
      };

      setPeople((prev) => [newPersonFormatted, ...prev.filter(p => p.id !== createdPerson.id)]);

      // If parent has refresh callback, trigger it to update PeoplePage
      if (onRefreshParent) onRefreshParent();
    } catch (err) {
      console.warn("API person sync background notice:", err);
      // Fallback local addition with unique id
      const fallbackPerson = {
        id: `per_${Date.now()}`,
        name: formData.name.trim(),
        category: formData.category,
        status: formData.status,
        amount: Number(formData.amount),
        phone: formData.phone.trim(),
        city: formData.city.trim()
      };
      setPeople((prev) => [fallbackPerson, ...prev]);
    } finally {
      setIsSubmitting(false);
    }

    // Reset and close modal
    setFormData({
      name: "",
      category: "Friends",
      status: "Pending",
      amount: "",
      phone: "",
      city: ""
    });
    setIsModalOpen(false);
  };

  // Filter logic
  const filteredPeople = people.filter((p) => {
    const matchesSearch =
      p.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.city?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.phone?.includes(searchQuery);

    const matchesStatus =
      selectedStatus === "All Statuses" || p.status === selectedStatus;
    const matchesCategory =
      selectedCategory === "All Categories" || p.category === selectedCategory;

    return matchesSearch && matchesStatus && matchesCategory;
  });

  const handleExportPdf = () => {
    try {
      // Map to Person type
      const mapped: Person[] = filteredPeople.map(p => ({
        id: p.id,
        user_id: 'default',
        full_name: p.name,
        phone: p.phone,
        address: p.city,
        category: p.category,
        status: p.status,
        total_given: p.amount,
        total_returned: 0,
        remaining_balance: p.amount,
        transaction_count: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }));
      exportPeopleDirectoryPdf(mapped, {
        status: selectedStatus === 'All Statuses' ? 'all' : selectedStatus,
        category: selectedCategory === 'All Categories' ? 'all' : selectedCategory,
        search: searchQuery
      });
    } catch (err) {
      window.print();
    }
  };

  return (
    <div className="w-full text-slate-900 dark:text-white font-sans">
      {!embedded && (
        <>
          {/* Top Header */}
          <div className="flex items-center justify-between py-3 border-b border-slate-200 dark:border-gray-800">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 dark:bg-emerald-700/80 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                FIN
              </div>
              <div>
                <h1 className="text-base font-semibold leading-tight">FinancialFree Directory</h1>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full font-medium border border-emerald-500/20">
                    <CheckCircle2 size={10} className="text-emerald-500" />
                    Cloud + Local Vault Protected
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Directory Title Section */}
          <div className="mt-5">
            <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-gray-400 font-semibold">
              DIRECTORY
            </p>
            <h2 className="text-2xl font-bold mt-1 tracking-tight">
              People ({filteredPeople.length})
            </h2>
            <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">
              Borrower contacts, categories, and personal financial balance profiles.
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center space-x-2.5 mt-4">
            <button
              type="button"
              onClick={handleExportPdf}
              className="flex-1 flex items-center justify-center space-x-1.5 bg-white dark:bg-[#161b22] hover:bg-slate-50 dark:hover:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-xl py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition-colors cursor-pointer"
            >
              <FileDown size={14} />
              <span>Export Directory (PDF)</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAddPersonModal ? onOpenAddPersonModal() : setIsModalOpen(true)}
              className="flex-1 flex items-center justify-center space-x-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl py-2.5 text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
            >
              <UserPlus size={14} />
              <span>Add Person</span>
            </button>
          </div>
        </>
      )}

      {/* Search Input */}
      <div className={`relative ${embedded ? 'mt-1' : 'mt-4'}`}>
        <Search
          size={16}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, phone, city..."
          className="w-full bg-slate-50 dark:bg-[#161b22] border border-slate-200 dark:border-gray-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 focus:outline-hidden focus:border-blue-500 shadow-inner"
        />
      </div>

      {/* Filter Badges */}
      <div className="space-y-2 mt-3.5">
        {/* Status Filters */}
        <div className="flex space-x-2 overflow-x-auto pb-1 text-xs no-scrollbar">
          {["All Statuses", "Pending", "Partially Paid", "Cleared"].map((st) => (
            <button
              key={st}
              onClick={() => setSelectedStatus(st)}
              className={`px-3 py-1.5 rounded-full border whitespace-nowrap transition-colors cursor-pointer ${
                selectedStatus === st
                  ? "bg-slate-800 dark:bg-gray-700/80 border-slate-700 dark:border-gray-500 text-white font-medium shadow-xs"
                  : "bg-white dark:bg-[#161b22] border-slate-200 dark:border-gray-800 text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800"
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {/* Category Filters */}
        <div className="flex space-x-2 overflow-x-auto pb-1 text-xs no-scrollbar">
          {["All Categories", "Friends", "Family", "Business", "Colleagues", "Neighbours", "General", "Other"].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-full border whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? "bg-blue-600 border-blue-500 text-white font-medium shadow-xs"
                  : "bg-white dark:bg-[#161b22] border-slate-200 dark:border-gray-800 text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* People Card List */}
      <div className="mt-5 space-y-3">
        {filteredPeople.length === 0 ? (
          <div className="text-center py-10 bg-slate-50 dark:bg-[#161b22]/50 border border-slate-200 dark:border-gray-800 rounded-2xl">
            <p className="text-slate-400 dark:text-gray-400 text-sm">No records found</p>
          </div>
        ) : (
          filteredPeople.map((person) => (
            <div
              key={person.id}
              className="bg-white dark:bg-[#161b22] border border-slate-200/80 dark:border-gray-800 rounded-2xl p-4 shadow-xs hover:border-slate-300 dark:hover:border-gray-700 transition-all"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-11 h-11 rounded-xl bg-blue-600/90 text-white flex items-center justify-center font-bold text-lg shadow-inner">
                    {person.name ? person.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold leading-tight text-slate-900 dark:text-white">
                      {person.name}
                    </h3>
                    <div className="flex items-center space-x-2 text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                      <span className="font-medium">{person.category}</span>
                      {person.city && <span>• {person.city}</span>}
                      {person.phone && <span>• {person.phone}</span>}
                    </div>
                  </div>
                </div>

                <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  person.status === 'Cleared'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                    : person.status === 'Partially Paid'
                    ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                }`}>
                  {person.status || 'Pending'}
                </span>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-gray-800/80 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-medium text-slate-400 dark:text-gray-400 uppercase tracking-wide">
                    Balance / Given
                  </span>
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    ₹{Number(person.amount || 0).toLocaleString("en-IN")}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const matched = externalPeople?.find(ep => ep.id === person.id);
                      if (matched) {
                        setQrModalPerson(matched);
                      } else {
                        setQrModalPerson({
                          id: person.id,
                          user_id: 'default',
                          full_name: person.name,
                          phone: person.phone || '',
                          category: person.category || 'General',
                          status: person.status || 'Pending',
                          total_given: Number(person.amount || 0),
                          total_returned: 0,
                          remaining_balance: Number(person.amount || 0),
                          net_balance: Number(person.amount || 0),
                          transaction_count: 1,
                          created_at: new Date().toISOString(),
                          updated_at: new Date().toISOString()
                        });
                      }
                    }}
                    className="text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-gray-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-slate-200 dark:border-gray-700 cursor-pointer transition-colors flex items-center gap-1 active:scale-95"
                    title="Generate QR code for person"
                  >
                    <QrCode size={13} />
                    <span>QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSharePerson(person)}
                    className="text-xs text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-gray-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-slate-200 dark:border-gray-700 cursor-pointer transition-colors flex items-center gap-1 active:scale-95"
                    title="Share financial summary via Mobile Share Sheet"
                  >
                    <Share2 size={13} />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPerson && onSelectPerson(person.id)}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium px-3.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 cursor-pointer transition-colors"
                  >
                    View Statement
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* In-App Add Person Modal (Native inside HTML to prevent pop-up crash) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#161b22] border border-slate-200 dark:border-gray-700 rounded-t-2xl sm:rounded-2xl p-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-gray-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Add Person</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddPerson} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Kumar"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="w-full bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1">
                  Amount Given (₹) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="e.g. 5000"
                  value={formData.amount}
                  onChange={(e) =>
                    setFormData({ ...formData, amount: e.target.value })
                  }
                  className="w-full bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1">
                    Category
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) =>
                      setFormData({ ...formData, category: e.target.value })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-gray-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500 cursor-pointer"
                  >
                    <option value="Friends">Friends</option>
                    <option value="Family">Family</option>
                    <option value="Business">Business</option>
                    <option value="Colleagues">Colleagues</option>
                    <option value="Neighbours">Neighbours</option>
                    <option value="General">General</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) =>
                      setFormData({ ...formData, status: e.target.value })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-gray-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500 cursor-pointer"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Partially Paid">Partially Paid</option>
                    <option value="Cleared">Cleared</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1">
                  Phone (Optional)
                </label>
                <input
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  className="w-full bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1">
                  City (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mumbai"
                  value={formData.city}
                  onChange={(e) =>
                    setFormData({ ...formData, city: e.target.value })
                  }
                  className="w-full bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="pt-2 flex space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2 rounded-lg bg-slate-100 dark:bg-gray-800 hover:bg-slate-200 dark:hover:bg-gray-700 text-xs font-medium text-slate-700 dark:text-gray-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {isSubmitting && <RefreshCw size={12} className="animate-spin" />}
                  <span>Save Person</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      <PersonQrCodeModal
        isOpen={!!qrModalPerson}
        onClose={() => setQrModalPerson(null)}
        person={qrModalPerson}
      />
    </div>
  );
}
