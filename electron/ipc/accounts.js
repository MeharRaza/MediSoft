const db = require('../database')

module.exports = (ipcMain) => {

  ipcMain.handle('accounts:getAccounts', () =>
    db.prepare('SELECT * FROM accounts WHERE is_active=1 ORDER BY code').all()
  )

  ipcMain.handle('accounts:createAccount', (_, data) => {
    const r = db.prepare(`INSERT INTO accounts (code,name,type,parent_id) VALUES (?,?,?,?)`)
      .run(data.code||null, data.name, data.type, data.parent_id||null)
    return { id: r.lastInsertRowid, success: true }
  })

  ipcMain.handle('accounts:getLedger', (_, filters = {}) => {
    let q = `SELECT ve.*, v.voucher_no, v.type as voucher_type, v.date, v.description as voucher_desc,
        a.name as account_name, a.code as account_code
      FROM voucher_entries ve
      JOIN vouchers v ON v.id=ve.voucher_id
      JOIN accounts a ON a.id=ve.account_id
      WHERE 1=1`
    const params = []
    if (filters.account_id)  { q += ' AND ve.account_id=?'; params.push(filters.account_id) }
    if (filters.from_date)   { q += ' AND v.date>=?';       params.push(filters.from_date) }
    if (filters.to_date)     { q += ' AND v.date<=?';       params.push(filters.to_date) }
    if (filters.voucher_type){ q += ' AND v.type=?';        params.push(filters.voucher_type) }
    q += ' ORDER BY v.date DESC, v.id DESC'
    return db.prepare(q).all(...params)
  })

  ipcMain.handle('accounts:createVoucher', (_, data) => {
    const create = db.transaction(() => {
      const last = db.prepare(`SELECT voucher_no FROM vouchers ORDER BY id DESC LIMIT 1`).get()
      const num = last ? parseInt(last.voucher_no.replace('VCH-', '')) + 1 : 1
      const vNo = `VCH-${String(num).padStart(5, '0')}`
      const r = db.prepare(`INSERT INTO vouchers (voucher_no,type,date,description,total,user_id) VALUES (?,?,?,?,?,?)`)
        .run(vNo, data.type, data.date, data.description||null, data.total||0, data.user_id||1)
      const vId = r.lastInsertRowid
      let totalDebit = 0, totalCredit = 0
      for (const entry of data.entries) {
        db.prepare(`INSERT INTO voucher_entries (voucher_id,account_id,debit,credit,description) VALUES (?,?,?,?,?)`)
          .run(vId, entry.account_id, entry.debit||0, entry.credit||0, entry.description||null)
        totalDebit  += entry.debit||0
        totalCredit += entry.credit||0
        // Update account balance
        const net = (entry.debit||0) - (entry.credit||0)
        db.prepare('UPDATE accounts SET balance=balance+? WHERE id=?').run(net, entry.account_id)
      }
      return { id: vId, voucher_no: vNo, balanced: Math.abs(totalDebit - totalCredit) < 0.01 }
    })
    return create()
  })

  ipcMain.handle('accounts:getVouchers', (_, filters = {}) => {
    let q = `SELECT v.*, u.full_name as user_name FROM vouchers v LEFT JOIN users u ON u.id=v.user_id WHERE 1=1`
    const params = []
    if (filters.type)      { q += ' AND v.type=?';    params.push(filters.type) }
    if (filters.from_date) { q += ' AND v.date>=?';   params.push(filters.from_date) }
    if (filters.to_date)   { q += ' AND v.date<=?';   params.push(filters.to_date) }
    if (filters.search)    { q += ' AND (v.voucher_no LIKE ? OR v.description LIKE ?)'; params.push(`%${filters.search}%`, `%${filters.search}%`) }
    q += ' ORDER BY v.id DESC'
    return db.prepare(q).all(...params)
  })

  ipcMain.handle('accounts:getRecoveries', () =>
    db.prepare(`SELECT r.*, c.name as customer_name FROM recoveries r
      LEFT JOIN customers c ON c.id=r.customer_id WHERE r.amount > 0 ORDER BY r.id DESC`).all()
  )

  ipcMain.handle('accounts:createRecovery', (_, data) => {
    const rec = db.transaction(() => {
      const r = db.prepare(`INSERT INTO recoveries (customer_id,amount,payment_method,notes) VALUES (?,?,?,?)`)
        .run(data.customer_id, data.amount, data.payment_method||'cash', data.notes||null)
      // Reduce customer balance
      db.prepare('UPDATE customers SET balance=balance-? WHERE id=?').run(data.amount, data.customer_id)
      return { id: r.lastInsertRowid }
    })
    return rec()
  })

  ipcMain.handle('accounts:addCustomerLoan', (_, data) => {
    if (!data.customer_id) throw new Error('Valid customer is required.')
    const items = Array.isArray(data.items) && data.items.length > 0
      ? data.items
          .map(it => ({ item: (it.item || '').trim(), amount: Math.abs(parseFloat(it.amount) || 0) }))
          .filter(it => it.amount > 0)
      : [{ item: (data.notes || 'Manual loan / udhar added').trim(), amount: Math.abs(parseFloat(data.amount) || 0) }].filter(it => it.amount > 0)

    if (items.length === 0) throw new Error('Please enter at least one item with a valid amount.')

    const totalAdded = items.reduce((sum, it) => sum + it.amount, 0)
    const tx = db.transaction(() => {
      const insertStmt = db.prepare(`INSERT INTO recoveries (customer_id,amount,payment_method,notes) VALUES (?,?,?,?)`)
      for (const it of items) {
        insertStmt.run(data.customer_id, -it.amount, 'loan', it.item || 'Manual loan / udhar')
      }
      db.prepare('UPDATE customers SET balance=balance+? WHERE id=?').run(totalAdded, data.customer_id)
      return { success: true, totalAdded, count: items.length }
    })
    return tx()
  })

  ipcMain.handle('accounts:getCustomerLedger', (_, customerId) => {
    const customer = db.prepare('SELECT * FROM customers WHERE id=?').get(customerId)
    if (!customer) return null

    const sales = db.prepare(`
      SELECT id, invoice_no as ref, payment_method, grand_total, paid_amount, notes, created_at
      FROM sales
      WHERE customer_id = ? AND status != 'voided'
        AND (payment_method = 'credit' OR paid_amount < grand_total)
    `).all(customerId).map(s => {
      const due = s.payment_method === 'credit'
        ? Number(s.grand_total || 0)
        : Math.max(0, Number(s.grand_total || 0) - Number(s.paid_amount || 0))
      return {
        id: `sale-${s.id}`,
        date: s.created_at,
        type: 'Credit Sale',
        ref: s.ref,
        notes: s.notes || (s.payment_method === 'credit' ? 'Credit invoice' : `Partial paid (${s.paid_amount})`),
        debit: due,
        credit: 0
      }
    }).filter(x => x.debit > 0)

    const recs = db.prepare(`
      SELECT id, amount, payment_method, notes, created_at
      FROM recoveries
      WHERE customer_id = ?
    `).all(customerId).map(r => {
      const amt = Number(r.amount || 0)
      if (amt < 0) {
        return {
          id: `rec-${r.id}`,
          date: r.created_at,
          type: 'Loan Added',
          ref: 'UDHAR',
          notes: r.notes || 'Manual loan added',
          debit: Math.abs(amt),
          credit: 0
        }
      }
      return {
        id: `rec-${r.id}`,
        date: r.created_at,
        type: 'Payment Received',
        ref: (r.payment_method || 'cash').toUpperCase(),
        notes: r.notes || 'Recovery payment',
        debit: 0,
        credit: amt
      }
    })

    const returns = db.prepare(`
      SELECT id, total, notes, created_at
      FROM sale_returns
      WHERE customer_id = ?
    `).all(customerId).map(rt => ({
      id: `ret-${rt.id}`,
      date: rt.created_at,
      type: 'Sale Return',
      ref: `RET-${rt.id}`,
      notes: rt.notes || 'Medicine returned',
      debit: 0,
      credit: Number(rt.total || 0)
    }))

    const entries = [...sales, ...recs, ...returns].sort((a, b) => new Date(a.date) - new Date(b.date))
    let running = Number(customer.opening_balance || 0)
    const timeline = entries.map(e => {
      running = running + e.debit - e.credit
      return { ...e, balance: running }
    })

    return { customer, opening_balance: Number(customer.opening_balance || 0), entries: timeline.reverse() }
  })

  ipcMain.handle('accounts:getDashboard', () => {
    const totalAssets      = db.prepare(`SELECT COALESCE(SUM(balance),0) as t FROM accounts WHERE type='asset'`).get().t
    const totalLiabilities = db.prepare(`SELECT COALESCE(SUM(balance),0) as t FROM accounts WHERE type='liability'`).get().t
    const totalIncome      = db.prepare(`SELECT COALESCE(SUM(balance),0) as t FROM accounts WHERE type='income'`).get().t
    const totalExpense     = db.prepare(`SELECT COALESCE(SUM(balance),0) as t FROM accounts WHERE type='expense'`).get().t
    const pendingReceivable= db.prepare(`SELECT COALESCE(SUM(balance),0) as t FROM customers WHERE balance>0`).get().t
    const pendingPayable   = db.prepare(`SELECT COALESCE(SUM(balance),0) as t FROM suppliers WHERE balance>0`).get().t
    const recentVouchers   = db.prepare(`SELECT * FROM vouchers ORDER BY id DESC LIMIT 10`).all()
    return { totalAssets, totalLiabilities, totalIncome, totalExpense, pendingReceivable, pendingPayable, recentVouchers }
  })
}
