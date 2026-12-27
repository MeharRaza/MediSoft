import { useState, useEffect, useMemo } from 'react'
import { api } from '../../lib/api'
import { PageHeader, Card, Btn, Input, Select, Table, Modal, SearchInput, fmt } from '../../components/ui'

const emptyForm = () => ({ name: '', phone: '', address: '', opening_balance: '', discount_percent: '' })

// Smooth Enter/Tab keyboard navigation inside modal forms with required-field check before advancing/submitting
function handleFormEnterNavigation(e) {
  if (e.key !== 'Enter') return
  const el = e.target
  if (!el || !['INPUT', 'SELECT'].includes(el.tagName)) return

  e.preventDefault()
  const form = e.currentTarget

  // Validate current field if required before moving forward
  const val = (el.value || '').trim()
  const isInvalidNumber = el.type === 'number' && el.required && !(parseFloat(val) > 0)
  if ((el.required && !val) || isInvalidNumber) {
    el.reportValidity()
    el.focus()
    return
  }

  const fields = Array.from(form.querySelectorAll('input:not([disabled]), select:not([disabled])'))
  const idx = fields.indexOf(el)
  if (idx >= 0 && idx < fields.length - 1) {
    const next = fields[idx + 1]
    next.focus()
    if (typeof next.select === 'function') next.select()
    return
  }

  // On last field: validate all required fields in the form before submitting
  if (!form.checkValidity()) {
    form.reportValidity()
    const firstInvalid = fields.find(f => !f.checkValidity())
    if (firstInvalid) firstInvalid.focus()
    return
  }
  form.requestSubmit()
}

export default function Customers() {
  const [customers, setCustomers] = useState([])
  const [loading, setLoading]     = useState(true)
  const [search, setSearch]       = useState('')
  const [balanceFilter, setBalanceFilter] = useState('all') // 'all' | 'due' | 'clear'
  const [msg, setMsg]             = useState(null)

  // Add / Edit Customer Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm]           = useState(emptyForm())
  const [submitting, setSubmitting] = useState(false)

  // Receive Payment (Recovery) Modal
  const [payModal, setPayModal] = useState(null) // customer object
  const [payForm, setPayForm]   = useState({ amount: '', payment_method: 'cash', notes: '' })
  const [paying, setPaying]     = useState(false)

  // Add Manual Loan (Udhar / Khata Items) Modal
  const [loanModal, setLoanModal] = useState(null) // customer object
  const [loanItems, setLoanItems] = useState([{ item: '', amount: '' }])
  const [addingLoan, setAddingLoan] = useState(false)

  // Customer Ledger / Statement Modal
  const [ledgerData, setLedgerData] = useState(null)
  const [loadingLedger, setLoadingLedger] = useState(false)
  const [copiedWA, setCopiedWA] = useState(false)

  useEffect(() => { fetchCustomers() }, [])

  const fetchCustomers = async () => {
    setLoading(true)
    try {
      const d = await api.sales.getCustomers()
      setCustomers(Array.isArray(d) ? d : [])
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    } finally {
      setLoading(false)
    }
  }

  const openAdd = () => {
    setEditingId(null)
    setForm(emptyForm())
    setModalOpen(true)
  }

  const openEdit = (c) => {
    setEditingId(c.id)
    setForm({
      name: c.name || '',
      phone: c.phone || '',
      address: c.address || '',
      opening_balance: c.opening_balance ?? '',
      discount_percent: c.discount_percent ?? ''
    })
    setModalOpen(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return
    setSubmitting(true)
    setMsg(null)
    const payload = {
      name: form.name.trim(),
      phone: form.phone,
      address: form.address,
      opening_balance: parseFloat(form.opening_balance) || 0,
      discount_percent: parseFloat(form.discount_percent) || 0
    }
    try {
      if (editingId) {
        await api.sales.updateCustomer({ id: editingId, ...payload })
        setMsg({ type: 'success', text: 'Customer updated.' })
      } else {
        await api.sales.createCustomer(payload)
        setMsg({ type: 'success', text: 'Customer added.' })
      }
      setModalOpen(false)
      fetchCustomers()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete customer "${c.name}"?`)) return
    try {
      await api.sales.deleteCustomer(c.id)
      setMsg({ type: 'success', text: 'Customer deleted.' })
      fetchCustomers()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    }
  }

  // Receive Payment (Recovery)
  const openPayModal = (c) => {
    setPayModal(c)
    setPayForm({
      amount: Number(c.balance || 0) > 0 ? String(Number(c.balance || 0)) : '',
      payment_method: 'cash',
      notes: ''
    })
  }

  const handleReceivePayment = async (e) => {
    e.preventDefault()
    const amt = parseFloat(payForm.amount)
    if (!payModal || !amt || amt <= 0) {
      setMsg({ type: 'error', text: 'Please enter a valid payment amount.' })
      return
    }
    setPaying(true)
    setMsg(null)
    try {
      await api.accounts.createRecovery({
        customer_id: payModal.id,
        amount: amt,
        payment_method: payForm.payment_method,
        notes: payForm.notes || 'Payment received from Customers page'
      })
      setMsg({ type: 'success', text: `PKR ${fmt(amt)} received from ${payModal.name}. Balance updated!` })
      const paidCustomerId = payModal.id
      setPayModal(null)
      await fetchCustomers()
      if (ledgerData?.customer?.id === paidCustomerId) {
        const updatedLedger = await api.accounts.getCustomerLedger(paidCustomerId)
        if (updatedLedger) setLedgerData(updatedLedger)
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setPaying(false)
    }
  }

  // Add Manual Loan (Udhar / Khata Items)
  const openLoanModal = (c) => {
    setLoanModal(c)
    setLoanItems([{ item: '', amount: '' }])
  }

  const updateLoanItem = (idx, field, val) => {
    setLoanItems(prev => prev.map((row, i) => i === idx ? { ...row, [field]: val } : row))
  }

  const loanTotalToAdd = useMemo(
    () => loanItems.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0),
    [loanItems]
  )

  const handleAddLoan = async (e) => {
    e.preventDefault()
    const validItems = loanItems
      .map(r => ({ item: r.item.trim(), amount: parseFloat(r.amount) || 0 }))
      .filter(r => r.amount > 0)

    if (!loanModal || validItems.length === 0) {
      setMsg({ type: 'error', text: 'Please enter an item name and valid amount.' })
      return
    }
    if (validItems.some(r => !r.item)) {
      setMsg({ type: 'error', text: 'Please enter the item name (e.g. Sooper Biscuit) for each row.' })
      return
    }

    setAddingLoan(true)
    setMsg(null)
    try {
      const targetId = loanModal.id
      const targetName = loanModal.name
      await api.accounts.addCustomerLoan({
        customer_id: targetId,
        items: validItems
      })
      setMsg({ type: 'success', text: `Added ${validItems.length} item(s) (PKR ${fmt(loanTotalToAdd)}) to ${targetName}'s khata.` })
      setLoanModal(null)
      await fetchCustomers()
      if (ledgerData?.customer?.id === targetId) {
        const updatedLedger = await api.accounts.getCustomerLedger(targetId)
        if (updatedLedger) setLedgerData(updatedLedger)
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setAddingLoan(false)
    }
  }

  // Open Ledger Modal
  const openLedger = async (c) => {
    setLoadingLedger(true)
    setCopiedWA(false)
    setLedgerData({ customer: c, entries: [], opening_balance: c.opening_balance || 0 })
    try {
      const res = await api.accounts.getCustomerLedger(c.id)
      if (res) setLedgerData(res)
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setLoadingLedger(false)
    }
  }

  const copyLedgerWhatsApp = () => {
    if (!ledgerData?.customer) return
    const c = ledgerData.customer
    const recent = (ledgerData.entries || []).slice(0, 10)
    const lines = [
      `*CUSTOMER LOAN STATEMENT*`,
      `Customer: ${c.name}${c.phone ? ` (${c.phone})` : ''}`,
      `*Total Balance Due: PKR ${fmt(c.balance || 0)}*`,
      `-------------------------`,
      ...recent.map(e => {
        const dt = e.date ? new Date(e.date).toLocaleDateString() : ''
        const amtStr = e.debit > 0 ? `+PKR ${fmt(e.debit)} (${e.type})` : `-PKR ${fmt(e.credit)} (${e.type})`
        return `• ${dt}: ${amtStr} [${e.ref}]`
      }),
      `-------------------------`,
      `Harmain Medical Store`
    ]
    navigator.clipboard.writeText(lines.join('\n'))
    setCopiedWA(true)
    setTimeout(() => setCopiedWA(false), 2500)
  }

  const printLedger = () => {
    if (!ledgerData?.customer) return
    const c = ledgerData.customer
    const win = window.open('', '_blank', 'width=520,height=700')
    if (!win) return
    const rowsHtml = (ledgerData.entries || []).map(e => `
      <tr>
        <td style="padding:5px;border-bottom:1px solid #ddd;">${e.date ? new Date(e.date).toLocaleDateString() : ''}</td>
        <td style="padding:5px;border-bottom:1px solid #ddd;">${e.type} (${e.ref})</td>
        <td style="padding:5px;border-bottom:1px solid #ddd;text-align:right;color:#b91c1c;">${e.debit > 0 ? fmt(e.debit) : '—'}</td>
        <td style="padding:5px;border-bottom:1px solid #ddd;text-align:right;color:#15803d;">${e.credit > 0 ? fmt(e.credit) : '—'}</td>
        <td style="padding:5px;border-bottom:1px solid #ddd;text-align:right;font-weight:700;">${fmt(e.balance)}</td>
      </tr>
    `).join('')
    win.document.write(`
      <html>
        <head><title>Ledger - ${c.name}</title></head>
        <body style="font-family:Arial,sans-serif;padding:18px;">
          <h2 style="margin:0 0 4px 0;">Customer Loan Statement</h2>
          <p style="margin:0 0 12px 0;font-size:13px;color:#444;">
            <strong>${c.name}</strong> ${c.phone ? `• ${c.phone}` : ''} <br/>
            Current Balance Due: <strong style="color:#b91c1c;">PKR ${fmt(c.balance || 0)}</strong>
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:6px;text-align:left;border-bottom:2px solid #333;">Date</th>
                <th style="padding:6px;text-align:left;border-bottom:2px solid #333;">Details</th>
                <th style="padding:6px;text-align:right;border-bottom:2px solid #333;">Loan (+)</th>
                <th style="padding:6px;text-align:right;border-bottom:2px solid #333;">Paid (-)</th>
                <th style="padding:6px;text-align:right;border-bottom:2px solid #333;">Balance</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload=function(){window.print();}</script>
        </body>
      </html>
    `)
    win.document.close()
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return customers.filter(c => {
      const bal = Number(c.balance || 0)
      if (balanceFilter === 'due' && bal <= 0) return false
      if (balanceFilter === 'clear' && bal > 0) return false
      if (q && !(c.name || '').toLowerCase().includes(q) && !(c.phone || '').includes(q)) return false
      return true
    })
  }, [customers, search, balanceFilter])

  const totalBalance = customers.reduce((s, c) => s + Math.max(Number(c.balance || 0), 0), 0)
  const dueCount = customers.filter(c => Number(c.balance || 0) > 0).length

  const columns = [
    {
      key: 'name',
      label: 'Customer',
      render: (v, row) => (
        <div>
          <span className="text-[13px] font-semibold text-slate-900">{v}</span>
          {row.address && <p className="text-[10.5px] text-[#737784] truncate max-w-[200px]">{row.address}</p>}
        </div>
      )
    },
    { key: 'phone', label: 'Phone', render: v => <span className="text-[12px] font-mono">{v || '—'}</span> },
    {
      key: 'balance',
      label: 'Loan Balance',
      right: true,
      render: (_, row) => {
        const b = Number(row.balance || 0)
        return (
          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[12px] font-mono font-bold ${
            b > 0 ? 'bg-red-100 text-[#ba1a1a]' : 'bg-green-100 text-green-700'
          }`}>
            PKR {fmt(b)}
          </span>
        )
      }
    },
    { key: 'discount_percent', label: 'Disc%', right: true, render: v => <span className="text-[12px] font-mono">{v || 0}%</span> },
    {
      key: 'id',
      label: 'Loan & Account Actions',
      render: (_, row) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => openPayModal(row)}
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1"
            title="Receive Loan Payment"
          >
            <span className="material-symbols-outlined text-[14px]">payments</span>
            Receive
          </button>
          <button
            type="button"
            onClick={() => openLoanModal(row)}
            className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1"
            title="Add Manual Loan / Udhar"
          >
            <span className="material-symbols-outlined text-[14px]">add_card</span>
            + Loan
          </button>
          <button
            type="button"
            onClick={() => openLedger(row)}
            className="px-2.5 py-1 rounded bg-[#003c90] hover:bg-[#002d6b] text-white text-[11px] font-bold flex items-center gap-1"
            title="View Full Loan Ledger"
          >
            <span className="material-symbols-outlined text-[14px]">receipt_long</span>
            Ledger
          </button>
          <Btn size="sm" variant="outline" onClick={() => openEdit(row)} title="Edit Customer">
            <span className="material-symbols-outlined text-[14px]">edit</span>
          </Btn>
          <Btn size="sm" variant="danger" onClick={() => handleDelete(row)} title="Delete Customer">
            <span className="material-symbols-outlined text-[14px]">delete</span>
          </Btn>
        </div>
      )
    }
  ]

  return (
    <div className="flex flex-col h-full bg-[#f7f9fb]">
      <PageHeader
        title="Customers & Loan Management"
        subtitle="Manage customer accounts, udhar balances, payments, and full loan ledgers in one place"
        actions={
          <Btn variant="primary" onClick={openAdd}>
            <span className="material-symbols-outlined text-[16px]">person_add</span>
            Add Customer
          </Btn>
        }
      />

      <div className="p-5 space-y-4 flex-1 overflow-auto">
        {msg && (
          <div className={`flex items-center gap-2 px-4 py-3 rounded-lg text-[13px] font-semibold ${
            msg.type === 'error' ? 'bg-red-50 text-[#ba1a1a] border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            <span className="material-symbols-outlined text-[18px]">{msg.type === 'error' ? 'error' : 'check_circle'}</span>
            {msg.text}
            <button className="ml-auto" onClick={() => setMsg(null)}>
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4">
          <Card className="p-4 flex items-center gap-3">
            <div className="p-2 bg-blue-50 rounded-lg">
              <span className="material-symbols-outlined text-[20px] text-[#003c90]">group</span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#737784] uppercase">Total Customers</p>
              <p className="text-[22px] font-bold text-[#003c90]">{customers.length}</p>
            </div>
          </Card>

          <Card className="p-4 flex items-center gap-3">
            <div className="p-2 bg-red-50 rounded-lg">
              <span className="material-symbols-outlined text-[20px] text-[#ba1a1a]">account_balance_wallet</span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#737784] uppercase">Total Outstanding Loan</p>
              <p className="text-[22px] font-bold text-[#ba1a1a]">PKR {fmt(totalBalance)}</p>
            </div>
          </Card>

          <Card className="p-4 flex items-center gap-3">
            <div className="p-2 bg-amber-50 rounded-lg">
              <span className="material-symbols-outlined text-[20px] text-amber-600">credit_score</span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#737784] uppercase">Customers With Loan Due</p>
              <p className="text-[22px] font-bold text-amber-700">{dueCount}</p>
            </div>
          </Card>
        </div>

        <Card>
          <div className="px-5 py-3 border-b border-[#c3c6d5] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <SearchInput value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or phone..." className="w-64" />
              <div className="inline-flex rounded-lg border border-[#c3c6d5] overflow-hidden text-[11.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setBalanceFilter('all')}
                  className={`px-3 py-1.5 ${balanceFilter === 'all' ? 'bg-[#003c90] text-white' : 'bg-white text-[#434653] hover:bg-slate-50'}`}
                >
                  All ({customers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceFilter('due')}
                  className={`px-3 py-1.5 ${balanceFilter === 'due' ? 'bg-[#ba1a1a] text-white' : 'bg-white text-[#434653] hover:bg-slate-50'}`}
                >
                  Loan Due ({dueCount})
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceFilter('clear')}
                  className={`px-3 py-1.5 ${balanceFilter === 'clear' ? 'bg-emerald-600 text-white' : 'bg-white text-[#434653] hover:bg-slate-50'}`}
                >
                  Clear ({customers.length - dueCount})
                </button>
              </div>
            </div>
            <Btn variant="outline" size="sm" onClick={fetchCustomers}>
              <span className="material-symbols-outlined text-[14px]">refresh</span>
              Refresh
            </Btn>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-4 border-[#003c90]/20 border-t-[#003c90] rounded-full animate-spin" />
            </div>
          ) : (
            <Table columns={columns} data={filtered} emptyMsg="No customers found" />
          )}
        </Card>
      </div>

      {/* Add / Edit Customer Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Customer' : 'Add Customer'}>
        <form onSubmit={handleSubmit} onKeyDown={handleFormEnterNavigation} className="space-y-4">
          <Input label="Full Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required autoFocus />
          <Input label="Phone" type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="0300-1234567" />
          <Input label="Address" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Opening Balance" type="number" value={form.opening_balance} onChange={e => setForm({ ...form, opening_balance: e.target.value })} placeholder="0.00" />
            <Input label="Discount %" type="number" value={form.discount_percent} onChange={e => setForm({ ...form, discount_percent: e.target.value })} placeholder="0" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#c3c6d5]">
            <Btn type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Btn>
            <Btn type="submit" variant="primary" disabled={submitting}>
              {submitting && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              <span className="material-symbols-outlined text-[16px]">{editingId ? 'save' : 'person_add'}</span>
              {editingId ? 'Save Changes' : 'Add Customer'}
            </Btn>
          </div>
        </form>
      </Modal>

      {/* Receive Payment Modal */}
      <Modal open={!!payModal} onClose={() => setPayModal(null)} title={`Receive Payment — ${payModal?.name || ''}`} zIndex="z-[60]">
        {payModal && (
          <form onSubmit={handleReceivePayment} onKeyDown={handleFormEnterNavigation} className="space-y-4">
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-slate-600 uppercase">Current Loan Due</p>
                <p className="text-[20px] font-bold font-mono text-[#ba1a1a]">PKR {fmt(payModal.balance || 0)}</p>
              </div>
              {Number(payModal.balance || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setPayForm(f => ({ ...f, amount: String(Number(payModal.balance || 0)) }))}
                  className="px-3 py-1.5 bg-white border border-red-300 rounded text-[11px] font-bold text-[#ba1a1a] hover:bg-red-100"
                >
                  Fill Full Balance
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#434653] mb-1 uppercase tracking-wide">Amount Received (PKR) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                autoFocus
                value={payForm.amount}
                onChange={e => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full px-3 py-2 border border-[#c3c6d5] rounded bg-white text-[16px] font-bold font-mono text-right text-emerald-700 focus:border-[#003c90] outline-none"
              />
            </div>

            <Select
              label="Payment Method"
              value={payForm.payment_method}
              onChange={e => setPayForm({ ...payForm, payment_method: e.target.value })}
              options={[
                { value: 'cash', label: 'Cash' },
                { value: 'bank', label: 'Bank Transfer / JazzCash / EasyPaisa' },
                { value: 'cheque', label: 'Cheque' }
              ]}
            />

            <Input
              label="Notes (Optional)"
              value={payForm.notes}
              onChange={e => setPayForm({ ...payForm, notes: e.target.value })}
              placeholder="e.g. Received cash at counter"
            />

            <div className="flex justify-end gap-2 pt-3 border-t border-[#c3c6d5]">
              <Btn type="button" variant="outline" onClick={() => setPayModal(null)}>Cancel</Btn>
              <Btn type="submit" variant="primary" disabled={paying}>
                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                {paying ? 'Saving...' : 'Confirm Payment'}
              </Btn>
            </div>
          </form>
        )}
      </Modal>

      {/* Add Manual Loan / Khata Items Modal */}
      <Modal open={!!loanModal} onClose={() => setLoanModal(null)} title={`Add Khata Item (Udhar) — ${loanModal?.name || ''}`} zIndex="z-[60]">
        {loanModal && (
          <form onSubmit={handleAddLoan} onKeyDown={handleFormEnterNavigation} className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-slate-600 uppercase">Previous Balance</p>
                <p className="text-[18px] font-bold font-mono text-amber-800">PKR {fmt(loanModal.balance || 0)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold text-slate-600 uppercase">New Total After Add</p>
                <p className="text-[18px] font-bold font-mono text-[#ba1a1a]">
                  PKR {fmt((Number(loanModal.balance) || 0) + loanTotalToAdd)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-[#434653] uppercase tracking-wide">
                  Items Taken on Udhar (e.g. Sooper Biscuit — 50)
                </label>
                <button
                  type="button"
                  onClick={() => setLoanItems(prev => [...prev, { item: '', amount: '' }])}
                  className="text-[11px] font-bold text-[#003c90] hover:underline flex items-center gap-0.5"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                  Add Another Item
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {loanItems.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      autoFocus={idx === 0}
                      value={row.item}
                      onChange={e => updateLoanItem(idx, 'item', e.target.value)}
                      placeholder="Item name (e.g. Sooper Biscuit)"
                      className="flex-1 px-3 py-2 border border-[#c3c6d5] rounded bg-white text-[13px] focus:border-[#003c90] outline-none"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={row.amount}
                      onChange={e => updateLoanItem(idx, 'amount', e.target.value)}
                      placeholder="Price"
                      className="w-28 px-3 py-2 border border-[#c3c6d5] rounded bg-white text-[13px] font-bold font-mono text-right text-[#ba1a1a] focus:border-[#003c90] outline-none"
                    />
                    {loanItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLoanItems(prev => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-[#737784] hover:text-[#ba1a1a]"
                        title="Remove row"
                      >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#c3c6d5]">
              <span className="text-[12.5px] font-bold text-slate-700">
                Adding: <span className="text-[#ba1a1a] font-mono">PKR {fmt(loanTotalToAdd)}</span>
              </span>
              <div className="flex gap-2">
                <Btn type="button" variant="outline" onClick={() => setLoanModal(null)}>Cancel</Btn>
                <Btn type="submit" variant="danger" disabled={addingLoan}>
                  <span className="material-symbols-outlined text-[16px]">add_card</span>
                  {addingLoan ? 'Adding...' : 'Add to Khata'}
                </Btn>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Customer Ledger / Loan Statement Modal */}
      <Modal
        open={!!ledgerData}
        onClose={() => setLedgerData(null)}
        title={`Loan Ledger — ${ledgerData?.customer?.name || ''}`}
        width="max-w-3xl"
      >
        {ledgerData && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <p className="text-[14px] font-bold text-slate-900">{ledgerData.customer?.name}</p>
                <p className="text-[11.5px] text-[#737784]">
                  Phone: {ledgerData.customer?.phone || '—'} • Opening Balance: PKR {fmt(ledgerData.opening_balance || 0)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10.5px] font-bold text-[#737784] uppercase">Net Balance Due</p>
                <p className={`text-[20px] font-bold font-mono ${Number(ledgerData.customer?.balance || 0) > 0 ? 'text-[#ba1a1a]' : 'text-green-700'}`}>
                  PKR {fmt(ledgerData.customer?.balance || 0)}
                </p>
              </div>
            </div>

            {loadingLedger ? (
              <div className="flex items-center justify-center py-10">
                <div className="w-7 h-7 border-4 border-[#003c90]/20 border-t-[#003c90] rounded-full animate-spin" />
              </div>
            ) : (
              <div className="border border-[#c3c6d5] rounded-lg overflow-hidden max-h-[50vh] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#f2f4f6] border-b border-[#c3c6d5]">
                    <tr>
                      <th className="px-3 py-2 text-[10.5px] font-bold text-[#434653] uppercase">Date</th>
                      <th className="px-3 py-2 text-[10.5px] font-bold text-[#434653] uppercase">Type / Ref</th>
                      <th className="px-3 py-2 text-[10.5px] font-bold text-[#434653] uppercase">Item / Details</th>
                      <th className="px-3 py-2 text-[10.5px] font-bold text-[#ba1a1a] uppercase text-right">Loan (+)</th>
                      <th className="px-3 py-2 text-[10.5px] font-bold text-green-700 uppercase text-right">Paid (-)</th>
                      <th className="px-3 py-2 text-[10.5px] font-bold text-[#003c90] uppercase text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eceef0] bg-white">
                    {(ledgerData.entries || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[12px] text-[#737784]">
                          No credit bills or loan payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      ledgerData.entries.map(e => (
                        <tr key={e.id} className="hover:bg-[#f7f9fb]">
                          <td className="px-3 py-1.5 text-[11px] text-slate-600 whitespace-nowrap">
                            {e.date ? new Date(e.date).toLocaleDateString() : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-[11.5px]">
                            <span className={`font-bold ${e.debit > 0 ? 'text-[#ba1a1a]' : 'text-emerald-700'}`}>{e.type}</span>
                            <span className="text-[10.5px] font-mono text-[#737784] ml-1.5">[{e.ref}]</span>
                          </td>
                          <td className="px-3 py-1.5 text-[11px] text-slate-600">{e.notes || '—'}</td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11.5px] font-semibold text-[#ba1a1a]">
                            {e.debit > 0 ? fmt(e.debit) : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11.5px] font-semibold text-emerald-700">
                            {e.credit > 0 ? fmt(e.credit) : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[12px] font-bold text-slate-900">
                            {fmt(e.balance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[12px]">
              <div className="flex items-center gap-4">
                <span>
                  Total Udhar (+):{' '}
                  <strong className="font-mono text-[#ba1a1a]">
                    PKR {fmt((ledgerData.entries || []).reduce((s, e) => s + (e.debit || 0), 0))}
                  </strong>
                </span>
                <span>
                  Total Paid (-):{' '}
                  <strong className="font-mono text-emerald-700">
                    PKR {fmt((ledgerData.entries || []).reduce((s, e) => s + (e.credit || 0), 0))}
                  </strong>
                </span>
              </div>
              <div>
                Net Total Due:{' '}
                <strong className="text-[14px] font-mono text-[#003c90]">
                  PKR {fmt(ledgerData.customer?.balance || 0)}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#c3c6d5]">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openLoanModal(ledgerData.customer)}
                  className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[12px] font-bold flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">add_card</span>
                  + Add Khata Item
                </button>
                <button
                  type="button"
                  onClick={() => openPayModal(ledgerData.customer)}
                  className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">payments</span>
                  Receive Payment
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={copyLedgerWhatsApp}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">{copiedWA ? 'check' : 'content_copy'}</span>
                  {copiedWA ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}
                </button>
                <Btn type="button" variant="primary" onClick={printLedger}>
                  <span className="material-symbols-outlined text-[16px]">print</span>
                  Print Statement
                </Btn>
                <Btn type="button" variant="outline" onClick={() => setLedgerData(null)}>Close</Btn>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
