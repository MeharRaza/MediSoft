import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { api } from '../../lib/api'
import { PageHeader, Card, Btn, Select, Table, Badge, fmt } from '../../components/ui'

function formatDateInput(date) {
  const d = new Date(date)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getDaysBetween(startStr, endStr) {
  const s = new Date(startStr)
  const e = new Date(endStr)
  if (isNaN(s) || isNaN(e)) return 1
  const diff = Math.round((e - s) / 86400000) + 1
  return Math.max(1, diff)
}

function calcProjection(soldPcs, stockPcs, pcsInPack, periodDays, projDays) {
  const packSize = Math.max(1, Number(pcsInPack) || 1)
  const dailyRate = (Number(soldPcs) || 0) / Math.max(1, periodDays)
  const projectedPcs = dailyRate * Math.max(1, Number(projDays) || 1)
  const deficitPcs = projectedPcs - (Number(stockPcs) || 0)
  const suggestedPacks = deficitPcs > 0 ? Math.ceil(deficitPcs / packSize) : 0
  return {
    projectedPcs: Math.round(projectedPcs * 10) / 10,
    suggestedPacks
  }
}

function formatStockPacks(stockPcs, pcsInPack) {
  const pcs = Math.round(Number(stockPcs) || 0)
  const pack = Math.max(1, Number(pcsInPack) || 1)
  const boxes = Math.floor(pcs / pack)
  const loose = pcs % pack
  return `${boxes}:${loose}`
}

export default function PurchaseOrders() {
  const todayStr = useMemo(() => formatDateInput(new Date()), [])
  const defaultStartStr = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 14)
    return formatDateInput(d)
  }, [])

  // Saved POs & Reference Data
  const [pos, setPos] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [allCompanies, setAllCompanies] = useState([])
  const [supplierCompanies, setSupplierCompanies] = useState([])
  const [loadingPOs, setLoadingPOs] = useState(true)

  // Order Configuration
  const [supplierId, setSupplierId] = useState('')
  const [startDate, setStartDate] = useState(defaultStartStr)
  const [endDate, setEndDate] = useState(todayStr)
  const [projDays, setProjDays] = useState(14)
  const [notes, setNotes] = useState('')

  // Selected Companies & Projection Grid
  const [selectedCompanies, setSelectedCompanies] = useState([])
  const [items, setItems] = useState([])
  const [loadingGrid, setLoadingGrid] = useState(false)
  const [onlyToOrder, setOnlyToOrder] = useState(false)
  const [gridSearch, setGridSearch] = useState('')

  // Manual Extra Product Search
  const [extraSearch, setExtraSearch] = useState('')
  const [extraResults, setExtraResults] = useState([])

  // Company Picker Modal (F2)
  const [showCompanyModal, setShowCompanyModal] = useState(false)
  const [companyQuery, setCompanyQuery] = useState('')
  const [tempCompanies, setTempCompanies] = useState([])
  const companySearchRef = useRef(null)

  // Compact View Slip Modal
  const [viewPO, setViewPO] = useState(null)
  const [slipShowPrices, setSlipShowPrices] = useState(false)
  const [copiedWA, setCopiedWA] = useState(false)

  // Status / Save State
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState(null)

  const periodDays = useMemo(() => getDaysBetween(startDate, endDate), [startDate, endDate])

  // Initial Load
  const fetchPOs = useCallback(async () => {
    setLoadingPOs(true)
    try {
      const d = await api.purchase.getPOs()
      setPos(Array.isArray(d) ? d : [])
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    } finally {
      setLoadingPOs(false)
    }
  }, [])

  useEffect(() => {
    fetchPOs()
    api.purchase.getSuppliers().then(s => setSuppliers(Array.isArray(s) ? s : []))
    api.purchase.getAllCompanies().then(c => setAllCompanies(Array.isArray(c) ? c : []))
  }, [fetchPOs])

  // Load supplier's linked companies when supplier changes
  useEffect(() => {
    if (!supplierId) {
      setSupplierCompanies([])
      return
    }
    api.purchase.getSupplierCompanies(supplierId)
      .then(list => setSupplierCompanies(Array.isArray(list) ? list.map(c => c.company_name) : []))
      .catch(() => setSupplierCompanies([]))
  }, [supplierId])

  // Global F2 shortcut to open Manufacturer / Company Picker
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault()
        setTempCompanies(selectedCompanies)
        setCompanyQuery('')
        setShowCompanyModal(true)
      } else if (e.key === 'Escape') {
        setShowCompanyModal(false)
        setViewPO(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedCompanies])

  useEffect(() => {
    if (showCompanyModal) {
      setTimeout(() => companySearchRef.current?.focus(), 60)
    }
  }, [showCompanyModal])

  // Load Projection Products for selected companies + date range
  const loadProjectionForCompanies = useCallback(async (companiesList, sDate, eDate, pDays) => {
    if (!companiesList || companiesList.length === 0) {
      setItems([])
      return
    }
    setLoadingGrid(true)
    try {
      const rows = await api.purchase.getProjectionItems({
        companies: companiesList,
        startDate: sDate,
        endDate: eDate
      })
      const pDaysRange = getDaysBetween(sDate, eDate)
      const mapped = (Array.isArray(rows) ? rows : []).map(r => {
        const { projectedPcs, suggestedPacks } = calcProjection(
          r.sold_pcs, r.stock_pcs, r.pcs_in_pack, pDaysRange, pDays
        )
        return {
          product_id: r.id,
          product_name: r.name,
          company_name: r.company_name,
          pcs_in_pack: Math.max(1, Number(r.pcs_in_pack) || 1),
          stock_pcs: Number(r.stock_pcs) || 0,
          sold_pcs: Number(r.sold_pcs) || 0,
          projected_pcs: projectedPcs,
          suggested_packs: suggestedPacks,
          order_qty: suggestedPacks,
          purchase_price: Number(r.last_purchase_price) || 0,
          manual_edited: false
        }
      })
      setItems(mapped)
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setLoadingGrid(false)
    }
  }, [])

  // Auto-refresh projection when date range changes while companies are loaded
  useEffect(() => {
    if (selectedCompanies.length > 0) {
      loadProjectionForCompanies(selectedCompanies, startDate, endDate, projDays)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate])

  // Live recalculate projection when Proj. Days changes (without losing manual edits)
  const handleProjDaysChange = (val) => {
    const num = Math.max(1, parseInt(val, 10) || 1)
    setProjDays(val === '' ? '' : num)
    if (!val || num <= 0) return
    setItems(prev => prev.map(item => {
      const { projectedPcs, suggestedPacks } = calcProjection(
        item.sold_pcs, item.stock_pcs, item.pcs_in_pack, periodDays, num
      )
      return {
        ...item,
        projected_pcs: projectedPcs,
        suggested_packs: suggestedPacks,
        order_qty: item.manual_edited ? item.order_qty : suggestedPacks
      }
    }))
  }

  const applyDatePreset = (days) => {
    const end = new Date()
    const start = new Date()
    start.setDate(end.getDate() - (days - 1))
    setStartDate(formatDateInput(start))
    setEndDate(formatDateInput(end))
  }

  const openCompanyPicker = () => {
    setTempCompanies(selectedCompanies)
    setCompanyQuery('')
    setShowCompanyModal(true)
  }

  const toggleTempCompany = (name) => {
    setTempCompanies(prev =>
      prev.includes(name) ? prev.filter(c => c !== name) : [...prev, name]
    )
  }

  const confirmCompanySelection = () => {
    setSelectedCompanies(tempCompanies)
    setShowCompanyModal(false)
    loadProjectionForCompanies(tempCompanies, startDate, endDate, projDays || 14)
  }

  const removeSelectedCompany = (name) => {
    const next = selectedCompanies.filter(c => c !== name)
    setSelectedCompanies(next)
    loadProjectionForCompanies(next, startDate, endDate, projDays || 14)
  }

  const handleLoadSupplierCompanies = () => {
    if (supplierCompanies.length === 0) return
    setSelectedCompanies(supplierCompanies)
    loadProjectionForCompanies(supplierCompanies, startDate, endDate, projDays || 14)
  }

  // Manual Extra Product Search
  const handleExtraSearch = (val) => {
    setExtraSearch(val)
    if (!val.trim()) {
      setExtraResults([])
      return
    }
    setTimeout(() => {
      api.inventory.searchProduct(val).then(res => {
        setExtraResults(Array.isArray(res) ? res.slice(0, 10) : [])
      })
    }, 200)
  }

  const addExtraProduct = (p) => {
    setExtraSearch('')
    setExtraResults([])
    if (items.some(i => i.product_id === p.id)) {
      setMsg({ type: 'error', text: `"${p.name}" is already in the list.` })
      return
    }
    const newItem = {
      product_id: p.id,
      product_name: p.name,
      company_name: p.company_name || p.generic_name || 'Manual',
      pcs_in_pack: Math.max(1, Number(p.pcs_in_pack) || 1),
      stock_pcs: Number(p.stock) || 0,
      sold_pcs: 0,
      projected_pcs: 0,
      suggested_packs: 1,
      order_qty: 1,
      purchase_price: Number(p.trade_price) || 0,
      manual_edited: true
    }
    setItems(prev => [newItem, ...prev])
  }

  const updateOrderQty = (productId, val) => {
    setItems(prev => prev.map(item =>
      item.product_id === productId
        ? { ...item, order_qty: val, manual_edited: true }
        : item
    ))
  }

  const updatePurchasePrice = (productId, val) => {
    setItems(prev => prev.map(item =>
      item.product_id === productId
        ? { ...item, purchase_price: val }
        : item
    ))
  }

  const removeRow = (productId) => {
    setItems(prev => prev.filter(item => item.product_id !== productId))
  }

  // Filtered rows for display
  const displayedItems = useMemo(() => {
    const q = gridSearch.trim().toLowerCase()
    return items.filter(item => {
      if (onlyToOrder && (parseFloat(item.order_qty) || 0) <= 0) return false
      if (q && !item.product_name.toLowerCase().includes(q) && !(item.company_name || '').toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [items, onlyToOrder, gridSearch])

  // Summary Totals (only items with order_qty > 0)
  const summary = useMemo(() => {
    const orderable = items.filter(i => (parseFloat(i.order_qty) || 0) > 0)
    const totalPacks = orderable.reduce((sum, i) => sum + (parseFloat(i.order_qty) || 0), 0)
    const grandTotal = orderable.reduce((sum, i) => sum + ((parseFloat(i.order_qty) || 0) * (parseFloat(i.purchase_price) || 0)), 0)
    return {
      orderCount: orderable.length,
      totalPacks: Math.round(totalPacks * 100) / 100,
      grandTotal
    }
  }, [items])

  // Save PO (and optionally open compact View Slip)
  const handleSavePO = async (openSlipAfter = false) => {
    const validItems = items.filter(i => i.product_id && (parseFloat(i.order_qty) || 0) > 0)
    if (!supplierId) {
      setMsg({ type: 'error', text: 'Please select a Supplier first.' })
      return
    }
    if (validItems.length === 0) {
      setMsg({ type: 'error', text: 'No items with Order Qty > 0 to save.' })
      return
    }

    setSubmitting(true)
    setMsg(null)
    try {
      const created = await api.purchase.createPO({
        supplier_id: supplierId,
        notes: notes || `Sales Period: ${startDate} to ${endDate} (${projDays}d projection)`,
        items: validItems.map(i => ({
          product_id: i.product_id,
          qty: parseFloat(i.order_qty),
          purchase_price: parseFloat(i.purchase_price) || 0
        }))
      })
      setMsg({ type: 'success', text: `Purchase Order ${created.po_number || ''} saved! (Independent from stock & billing)` })
      await fetchPOs()

      if (openSlipAfter && created?.id) {
        const full = await api.purchase.getPOById(created.id)
        if (full) setViewPO(full)
      }

      // Reset form cleanly
      setItems([])
      setSelectedCompanies([])
      setNotes('')
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  const handleViewPO = async (id) => {
    try {
      const full = await api.purchase.getPOById(id)
      if (full) {
        setCopiedWA(false)
        setViewPO(full)
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    }
  }

  const handleDeletePO = async (id, poNumber) => {
    if (!window.confirm(`Delete Purchase Order ${poNumber}?`)) return
    try {
      await api.purchase.deletePO(id)
      fetchPOs()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    }
  }

  const copyForWhatsApp = () => {
    if (!viewPO) return
    const lines = [
      `*PURCHASE ORDER: ${viewPO.po_number}*`,
      `Supplier: ${viewPO.supplier_name || 'N/A'}`,
      `Date: ${viewPO.created_at ? new Date(viewPO.created_at).toLocaleDateString() : ''}`,
      `-------------------------`,
      ...(viewPO.items || []).map((it, idx) => `${idx + 1}. ${it.product_name} — *${it.qty} Pack${it.qty > 1 ? 's' : ''}*`),
      `-------------------------`,
      `Total Packs: ${(viewPO.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0)}`
    ]
    navigator.clipboard.writeText(lines.join('\n'))
    setCopiedWA(true)
    setTimeout(() => setCopiedWA(false), 2500)
  }

  const printSlip = () => {
    if (!viewPO) return
    const win = window.open('', '_blank', 'width=420,height=650')
    if (!win) return
    const rowsHtml = (viewPO.items || []).map((it, idx) => `
      <tr>
        <td style="padding:4px 6px;border-bottom:1px solid #ddd;">${idx + 1}</td>
        <td style="padding:4px 6px;border-bottom:1px solid #ddd;font-weight:600;">${it.product_name}</td>
        <td style="padding:4px 6px;border-bottom:1px solid #ddd;text-align:right;font-weight:700;">${it.qty}</td>
      </tr>
    `).join('')
    win.document.write(`
      <html>
        <head><title>${viewPO.po_number}</title></head>
        <body style="font-family:Arial,sans-serif;padding:14px;max-width:360px;margin:0 auto;">
          <h3 style="margin:0 0 2px 0;text-align:center;">PURCHASE ORDER</h3>
          <p style="margin:0 0 8px 0;text-align:center;font-size:12px;color:#555;">
            ${viewPO.po_number} | ${viewPO.supplier_name || ''} | ${viewPO.created_at ? new Date(viewPO.created_at).toLocaleDateString() : ''}
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:5px 6px;text-align:left;border-bottom:2px solid #333;">#</th>
                <th style="padding:5px 6px;text-align:left;border-bottom:2px solid #333;">Product Name</th>
                <th style="padding:5px 6px;text-align:right;border-bottom:2px solid #333;">Qty</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <p style="text-align:right;font-weight:700;font-size:13px;margin-top:10px;">
            Total Packs: ${(viewPO.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0)}
          </p>
          <script>window.onload = function(){ window.print(); }</script>
        </body>
      </html>
    `)
    win.document.close()
  }

  const filteredCompaniesModal = useMemo(() => {
    const q = companyQuery.trim().toLowerCase()
    if (!q) return allCompanies
    return allCompanies.filter(c => c.name.toLowerCase().includes(q))
  }, [allCompanies, companyQuery])

  const supplierOpts = [{ value: '', label: 'Select Supplier...' }, ...suppliers.map(s => ({ value: String(s.id), label: s.name }))]

  const poCols = [
    { key: 'po_number', label: 'PO #', mono: true, render: v => <span className="font-mono font-bold text-[#003c90] text-[12px]">{v}</span> },
    { key: 'supplier_name', label: 'Supplier', render: v => <span className="text-[12px] font-semibold">{v || '—'}</span> },
    { key: 'item_count', label: 'Items', render: v => <span className="text-[12px] font-mono">{v || 0}</span> },
    { key: 'total_packs', label: 'Total Packs', render: v => <span className="text-[12px] font-mono font-bold text-[#003c90]">{v || 0}</span> },
    { key: 'total_amount', label: 'Est. Amount', render: v => <span className="text-[12px] font-mono font-semibold">PKR {fmt(v || 0)}</span> },
    { key: 'status', label: 'Status', render: s => s === 'pending' ? <Badge label="SAVED" type="warning" /> : s === 'received' ? <Badge label="RECEIVED" type="success" /> : <Badge label="CANCELLED" type="error" /> },
    { key: 'created_at', label: 'Date', render: v => <span className="text-[11px] text-[#737784]">{v ? new Date(v).toLocaleDateString() : '-'}</span> },
    {
      key: 'id',
      label: 'Actions',
      render: (id, row) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleViewPO(id)}
            className="px-2.5 py-1 bg-[#003c90] text-white rounded text-[11px] font-semibold hover:bg-[#002d6b] flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[14px]">visibility</span>
            View Slip
          </button>
          <button
            type="button"
            onClick={() => handleDeletePO(id, row.po_number)}
            className="p-1 text-[#737784] hover:text-[#ba1a1a] rounded"
            title="Delete PO"
          >
            <span className="material-symbols-outlined text-[16px]">delete</span>
          </button>
        </div>
      )
    }
  ]

  return (
    <div className="flex flex-col h-full bg-[#f7f9fb]">
      <PageHeader
        title="Purchase Orders (Smart Projection)"
        subtitle="Generate company-wise purchase orders from sales history — saved independently without affecting stock or billing"
        actions={
          <Btn type="button" variant="primary" onClick={openCompanyPicker}>
            <span className="material-symbols-outlined text-[16px]">factory</span>
            Select Manufacturers (F2)
          </Btn>
        }
      />

      <div className="p-5 space-y-4 flex-1 overflow-auto">
        {msg && (
          <div className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-semibold ${
            msg.type === 'error' ? 'bg-red-50 text-[#ba1a1a] border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            <span className="material-symbols-outlined text-[18px]">{msg.type === 'error' ? 'error' : 'check_circle'}</span>
            {msg.text}
            <button className="ml-auto" onClick={() => setMsg(null)}>
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        )}

        {/* ── Configuration Bar ── */}
        <Card>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-12 gap-3 items-end">
              <div className="col-span-3">
                <Select
                  label="Supplier"
                  value={supplierId}
                  onChange={e => setSupplierId(e.target.value)}
                  options={supplierOpts}
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-[#434653] mb-1 uppercase tracking-wide">
                  Sales Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#c3c6d5] rounded bg-[#f7f9fb] text-[12px] focus:border-[#003c90] outline-none"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-[#434653] mb-1 uppercase tracking-wide">
                  Sales End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#c3c6d5] rounded bg-[#f7f9fb] text-[12px] focus:border-[#003c90] outline-none"
                />
              </div>

              <div className="col-span-1">
                <label className="block text-[11px] font-semibold text-[#434653] mb-1 uppercase tracking-wide">
                  Proj. Days
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={projDays}
                  onChange={e => handleProjDaysChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#c3c6d5] rounded bg-white text-[12px] font-bold text-[#003c90] text-center focus:border-[#003c90] outline-none"
                />
              </div>

              <div className="col-span-2 flex gap-1 pb-0.5">
                {[7, 15, 30].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => applyDatePreset(d)}
                    className={`flex-1 py-1.5 rounded text-[11px] font-bold border transition-colors ${
                      periodDays === d
                        ? 'bg-[#003c90] text-white border-[#003c90]'
                        : 'bg-white text-[#434653] border-[#c3c6d5] hover:border-[#003c90]'
                    }`}
                  >
                    {d}D
                  </button>
                ))}
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-[#434653] mb-1 uppercase tracking-wide">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Optional remarks..."
                  className="w-full px-2.5 py-1.5 border border-[#c3c6d5] rounded bg-[#f7f9fb] text-[12px] focus:border-[#003c90] outline-none"
                />
              </div>
            </div>

            {/* Selected Manufacturers / Supplier Quick Load */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#eceef0]">
              <button
                type="button"
                onClick={openCompanyPicker}
                className="px-3 py-1.5 rounded-lg bg-[#003c90] text-white text-[11.5px] font-bold hover:bg-[#002d6b] flex items-center gap-1.5 shadow-sm"
              >
                <span className="material-symbols-outlined text-[15px]">add_business</span>
                Manufacturers (F2)
              </button>

              {supplierCompanies.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadSupplierCompanies}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 text-[#003c90] border border-blue-200 text-[11.5px] font-bold hover:bg-blue-100 flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[14px]">bolt</span>
                  Load Supplier's Companies ({supplierCompanies.length})
                </button>
              )}

              {selectedCompanies.length === 0 ? (
                <span className="text-[12px] text-[#737784] italic ml-1">
                  Press <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono font-bold">F2</kbd> to select one or multiple manufacturers and auto-generate order quantities
                </span>
              ) : (
                selectedCompanies.map(c => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-[#003c90] text-[11px] font-bold"
                  >
                    {c}
                    <button
                      type="button"
                      onClick={() => removeSelectedCompany(c)}
                      className="hover:text-[#ba1a1a] leading-none"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}

              {selectedCompanies.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setSelectedCompanies([]); setItems([]) }}
                  className="text-[11px] font-semibold text-[#ba1a1a] hover:underline ml-auto"
                >
                  Clear All
                </button>
              )}
            </div>
          </div>
        </Card>

        {/* ── Projection Grid ── */}
        <Card>
          <div className="px-4 py-3 border-b border-[#c3c6d5] flex flex-wrap items-center justify-between gap-3 bg-white">
            <div className="flex items-center gap-3">
              <h3 className="text-[14px] font-bold text-[#003c90]">
                Order Projection List ({displayedItems.length}{items.length !== displayedItems.length ? ` of ${items.length}` : ''})
              </h3>
              <div className="inline-flex rounded-lg border border-[#c3c6d5] overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setOnlyToOrder(false)}
                  className={`px-3 py-1 ${!onlyToOrder ? 'bg-[#003c90] text-white' : 'bg-white text-[#434653] hover:bg-slate-50'}`}
                >
                  Show All
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyToOrder(true)}
                  className={`px-3 py-1 ${onlyToOrder ? 'bg-[#003c90] text-white' : 'bg-white text-[#434653] hover:bg-slate-50'}`}
                >
                  Need to Order (&gt; 0)
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={gridSearch}
                onChange={e => setGridSearch(e.target.value)}
                placeholder="Filter loaded items..."
                className="w-44 px-2.5 py-1 border border-[#c3c6d5] rounded text-[12px] focus:border-[#003c90] outline-none"
              />
              <div className="relative">
                <input
                  type="text"
                  value={extraSearch}
                  onChange={e => handleExtraSearch(e.target.value)}
                  placeholder="+ Add extra item..."
                  className="w-48 px-2.5 py-1 border border-[#c3c6d5] rounded text-[12px] focus:border-[#003c90] outline-none"
                />
                {extraResults.length > 0 && (
                  <div className="absolute right-0 top-full mt-1 w-72 bg-white border border-[#c3c6d5] rounded-lg shadow-xl z-50 max-h-56 overflow-y-auto">
                    {extraResults.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addExtraProduct(p)}
                        className="w-full px-3 py-2 text-left hover:bg-[#f2f4f6] border-b border-[#eceef0] last:border-0 text-[12px] flex justify-between items-center"
                      >
                        <span className="font-semibold truncate pr-2">{p.name}</span>
                        <span className="text-[11px] font-mono text-[#003c90] shrink-0">Stock: {p.stock || 0}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            {loadingGrid ? (
              <div className="flex items-center justify-center py-12 gap-2 text-[#003c90] text-[13px] font-semibold">
                <div className="w-6 h-6 border-3 border-[#003c90]/20 border-t-[#003c90] rounded-full animate-spin" />
                Calculating sales projection...
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-[#f2f4f6] border-b border-[#c3c6d5]">
                  <tr>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase w-9">#</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase">Product Name</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-right">Sold ({periodDays}d)</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-right">Proj. ({projDays || 0}d)</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-right">Suggested</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#003c90] uppercase text-right">Order (Packs)</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-right">Stock in Hand</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-center">Pcs/Pack</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase">Manufacturer</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-right">Last Price</th>
                    <th className="px-2.5 py-2 text-[10.5px] font-bold text-[#434653] uppercase text-right">Amount</th>
                    <th className="px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eceef0] bg-white">
                  {displayedItems.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-10 text-center text-[12.5px] text-[#737784]">
                        {items.length === 0
                          ? 'No items loaded yet. Press F2 to select manufacturers or add items manually.'
                          : 'No items match the current filter.'}
                      </td>
                    </tr>
                  ) : (
                    displayedItems.map((item, idx) => {
                      const isOutWithSales = item.stock_pcs <= 0 && item.sold_pcs > 0
                      const isLow = item.stock_pcs > 0 && item.stock_pcs < item.projected_pcs
                      const lineAmount = (parseFloat(item.order_qty) || 0) * (parseFloat(item.purchase_price) || 0)

                      return (
                        <tr
                          key={item.product_id}
                          className={`hover:bg-[#f7f9fb] group ${
                            isOutWithSales ? 'bg-red-50/40' : (parseFloat(item.order_qty) || 0) > 0 ? '' : 'opacity-70'
                          }`}
                        >
                          <td className="px-2.5 py-1.5 text-[11px] font-mono text-[#737784]">{idx + 1}</td>
                          <td className="px-2.5 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[12px] font-semibold text-slate-800">{item.product_name}</span>
                              {isOutWithSales && (
                                <span className="px-1.5 py-0.2 bg-red-100 text-red-700 text-[9.5px] font-bold rounded">OUT</span>
                              )}
                              {!isOutWithSales && isLow && (
                                <span className="px-1.5 py-0.2 bg-amber-100 text-amber-700 text-[9.5px] font-bold rounded">LOW</span>
                              )}
                            </div>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-[12px] text-slate-700">
                            {Math.round(item.sold_pcs)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-[12px] text-slate-600">
                            {item.projected_pcs}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded font-mono text-[11.5px] font-bold ${
                              item.suggested_packs > 0 ? 'bg-blue-100 text-[#003c90]' : 'bg-slate-100 text-slate-500'
                            }`}>
                              {item.suggested_packs}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={item.order_qty}
                              onChange={e => updateOrderQty(item.product_id, e.target.value)}
                              className={`w-16 px-2 py-1 text-right border rounded text-[12px] font-mono font-bold outline-none ${
                                (parseFloat(item.order_qty) || 0) > 0
                                  ? 'border-[#003c90] bg-blue-50/40 text-[#003c90]'
                                  : 'border-[#c3c6d5] bg-white text-slate-600'
                              }`}
                            />
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <span className={`text-[11.5px] font-mono font-semibold ${
                              item.stock_pcs <= 0 ? 'text-red-600' : 'text-green-700'
                            }`}>
                              {Math.round(item.stock_pcs)} <span className="text-[10px] text-slate-400">({formatStockPacks(item.stock_pcs, item.pcs_in_pack)})</span>
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-center font-mono text-[11.5px] text-slate-600">
                            {item.pcs_in_pack}
                          </td>
                          <td className="px-2.5 py-1.5 text-[11px] text-slate-600 max-w-[140px] truncate" title={item.company_name}>
                            {item.company_name}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.purchase_price}
                              onChange={e => updatePurchasePrice(item.product_id, e.target.value)}
                              className="w-20 px-1.5 py-1 text-right border border-[#c3c6d5] rounded text-[11.5px] font-mono focus:border-[#003c90] outline-none"
                            />
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-[12px] font-bold text-slate-800">
                            {fmt(lineAmount)}
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeRow(item.product_id)}
                              className="opacity-0 group-hover:opacity-100 text-[#737784] hover:text-[#ba1a1a]"
                              title="Remove row"
                            >
                              <span className="material-symbols-outlined text-[16px]">close</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          {/* ── Summary & Save Footer ── */}
          <div className="px-4 py-3 bg-[#f2f4f6] border-t border-[#c3c6d5] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-6 text-[12.5px]">
              <div>
                <span className="text-[#737784]">Items to Order:</span>{' '}
                <strong className="text-slate-900 font-mono">{summary.orderCount}</strong>
              </div>
              <div>
                <span className="text-[#737784]">Total Packs:</span>{' '}
                <strong className="text-[#003c90] font-mono">{summary.totalPacks}</strong>
              </div>
              <div>
                <span className="text-[#737784]">Estimated Total:</span>{' '}
                <strong className="text-[15px] text-[#003c90] font-mono">PKR {fmt(summary.grandTotal)}</strong>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Btn
                type="button"
                variant="outline"
                disabled={submitting || summary.orderCount === 0}
                onClick={() => handleSavePO(false)}
              >
                <span className="material-symbols-outlined text-[16px]">save</span>
                Save PO
              </Btn>
              <Btn
                type="button"
                variant="primary"
                disabled={submitting || summary.orderCount === 0}
                onClick={() => handleSavePO(true)}
              >
                <span className="material-symbols-outlined text-[16px]">assignment_turned_in</span>
                Save & View Slip
              </Btn>
            </div>
          </div>
        </Card>

        {/* ── Saved Purchase Orders List ── */}
        <Card>
          <div className="px-4 py-3 border-b border-[#c3c6d5] flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-[#003c90]">Saved Purchase Orders</h3>
            <span className="text-[11px] text-[#737784]">Click "View Slip" to open compact photo/WhatsApp view</span>
          </div>
          {loadingPOs ? (
            <div className="flex items-center justify-center py-10">
              <div className="w-7 h-7 border-4 border-[#003c90]/20 border-t-[#003c90] rounded-full animate-spin" />
            </div>
          ) : (
            <Table columns={poCols} data={pos} emptyMsg="No purchase orders saved yet" />
          )}
        </Card>
      </div>

      {/* ── Manufacturer Multi-Select Modal (F2) ── */}
      {showCompanyModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden border border-[#c3c6d5]">
            <div className="px-4 py-3 bg-[#003c90] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">factory</span>
                <h3 className="text-[14px] font-bold">Select Manufacturers / Companies</h3>
              </div>
              <button type="button" onClick={() => setShowCompanyModal(false)} className="hover:opacity-80">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex gap-2">
                <input
                  ref={companySearchRef}
                  type="text"
                  value={companyQuery}
                  onChange={e => setCompanyQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && tempCompanies.length > 0) {
                      e.preventDefault()
                      confirmCompanySelection()
                    }
                  }}
                  placeholder="Type manufacturer name to search..."
                  className="flex-1 px-3 py-2 border border-[#c3c6d5] rounded-lg text-[13px] focus:border-[#003c90] outline-none"
                />
                {supplierCompanies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTempCompanies(Array.from(new Set([...tempCompanies, ...supplierCompanies])))}
                    className="px-3 py-1.5 bg-blue-50 text-[#003c90] border border-blue-200 rounded-lg text-[11px] font-bold hover:bg-blue-100"
                  >
                    + Supplier Linked ({supplierCompanies.length})
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto border border-[#eceef0] rounded-lg divide-y divide-[#eceef0]">
                {filteredCompaniesModal.length === 0 ? (
                  <div className="p-6 text-center text-[12px] text-[#737784]">No manufacturers found</div>
                ) : (
                  filteredCompaniesModal.map(c => {
                    const checked = tempCompanies.includes(c.name)
                    return (
                      <label
                        key={c.name}
                        className={`flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-[#f7f9fb] ${
                          checked ? 'bg-blue-50/60' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTempCompany(c.name)}
                            className="w-4 h-4 accent-[#003c90]"
                          />
                          <span className="text-[12.5px] font-semibold text-slate-800">{c.name}</span>
                        </div>
                        <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                          {c.product_count} items
                        </span>
                      </label>
                    )
                  })
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[12px] font-semibold text-[#003c90]">
                  {tempCompanies.length} selected
                </span>
                <div className="flex gap-2">
                  <Btn type="button" variant="outline" size="sm" onClick={() => setTempCompanies([])}>
                    Clear
                  </Btn>
                  <Btn type="button" variant="primary" size="sm" onClick={confirmCompanySelection}>
                    Load Products (Enter)
                  </Btn>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Compact View Slip Modal (Photo / WhatsApp Ready) ── */}
      {viewPO && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-[#c3c6d5]">
            <div className="px-4 py-3 bg-[#003c90] text-white flex items-center justify-between">
              <div>
                <h3 className="text-[14px] font-bold">{viewPO.po_number} — Order Slip</h3>
                <p className="text-[11px] text-blue-100">
                  {viewPO.supplier_name || 'Supplier'} • {viewPO.created_at ? new Date(viewPO.created_at).toLocaleDateString() : ''}
                </p>
              </div>
              <button type="button" onClick={() => setViewPO(null)} className="hover:opacity-80">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] text-[#737784] font-semibold uppercase">
                  Compact Photo / WhatsApp View
                </span>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slipShowPrices}
                    onChange={e => setSlipShowPrices(e.target.checked)}
                    className="accent-[#003c90]"
                  />
                  Show Prices
                </label>
              </div>

              <div className="border border-slate-300 rounded-lg overflow-hidden max-h-[55vh] overflow-y-auto bg-white">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 w-8">#</th>
                      <th className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700">Product Name</th>
                      <th className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 text-right w-20">Order Qty</th>
                      {slipShowPrices && (
                        <th className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 text-right w-20">Amount</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(viewPO.items || []).map((it, idx) => (
                      <tr key={it.id || idx}>
                        <td className="px-2.5 py-1 text-[11px] font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-2.5 py-1 text-[12px] font-semibold text-slate-900">{it.product_name}</td>
                        <td className="px-2.5 py-1 text-[12.5px] font-mono font-bold text-[#003c90] text-right">
                          {it.qty}
                        </td>
                        {slipShowPrices && (
                          <td className="px-2.5 py-1 text-[11.5px] font-mono text-slate-700 text-right">
                            {fmt((Number(it.qty) || 0) * (Number(it.purchase_price) || 0))}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex items-center justify-between text-[12px] font-bold text-slate-800 px-1">
                <span>Total Items: {(viewPO.items || []).length}</span>
                <span className="text-[#003c90]">
                  Total Packs: {(viewPO.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0)}
                </span>
              </div>

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={copyForWhatsApp}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">{copiedWA ? 'check' : 'content_copy'}</span>
                  {copiedWA ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}
                </button>
                <button
                  type="button"
                  onClick={printSlip}
                  className="py-2 px-3 rounded-lg bg-[#003c90] hover:bg-[#002d6b] text-white text-[12px] font-bold flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">print</span>
                  Print
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
