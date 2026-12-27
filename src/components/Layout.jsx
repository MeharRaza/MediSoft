import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useState, useEffect, useMemo } from 'react'
import { useAuthStore } from '../store/authStore'
import { api } from '../lib/api'
import { Modal, Btn, Input } from './ui'
import KeyboardShortcutsHelp from './KeyboardShortcutsHelp'
import { THEME_PRESETS, getSavedThemeColor, applyThemeColor, getSavedSidebarStyle, applySidebarStyle, getSavedSurfaceStyle, applySurfaceStyle } from '../lib/theme'

const navItems = [
  {
    label: 'Sales', icon: 'receipt_long',
    children: [
      { label: 'Fast Billing', path: '/sales/billing', icon: 'point_of_sale' },
      { label: 'Sales History', path: '/sales/history', icon: 'history' },
      { label: 'Sales Return', path: '/sales/return', icon: 'undo' },
      { label: 'Quotations', path: '/sales/quotations', icon: 'request_quote' },
      { label: 'Customers', path: '/sales/customers', icon: 'people' },
    ]
  },
  {
    label: 'Purchase', icon: 'shopping_cart',
    children: [
      { label: 'Purchase Entry', path: '/purchase/entry', icon: 'add_shopping_cart' },
      { label: 'Purchase History', path: '/purchase/history', icon: 'history' },
      { label: 'Purchase Return', path: '/purchase/return', icon: 'keyboard_return' },
      { label: 'Suppliers', path: '/purchase/suppliers', icon: 'local_shipping' },
      { label: 'Purchase Orders', path: '/purchase/orders', icon: 'assignment' },
    ]
  },
  {
    label: 'Inventory', icon: 'inventory_2',
    children: [
      { label: 'Products', path: '/inventory/products', icon: 'medication' },
      { label: 'Stock Adjustment', path: '/inventory/adjustment', icon: 'tune' },
      { label: 'Stock Transfer', path: '/inventory/transfer', icon: 'swap_horiz' },
      { label: 'Batch & Expiry', path: '/inventory/batches', icon: 'event_busy' },
    ]
  },
  {
    label: 'Accounts', icon: 'account_balance_wallet',
    children: [
      { label: 'Overview', path: '/accounts/dashboard', icon: 'dashboard' },
      { label: 'Vouchers', path: '/accounts/vouchers', icon: 'receipt' },
      { label: 'Ledger', path: '/accounts/ledger', icon: 'menu_book' },
      { label: 'Recovery', path: '/accounts/recovery', icon: 'currency_exchange' },
    ]
  },
  {
    label: 'HRM', icon: 'badge',
    children: [
      { label: 'Employees', path: '/hrm/employees', icon: 'manage_accounts' },
      { label: 'Payroll', path: '/hrm/payroll', icon: 'payments' },
      { label: 'Leaves', path: '/hrm/leaves', icon: 'event_note' },
    ]
  },
  {
    label: 'Reports', icon: 'bar_chart',
    children: [
      { label: 'Sales Report', path: '/reports/sales', icon: 'trending_up' },
      { label: 'Purchase Report', path: '/reports/purchase', icon: 'trending_down' },
      { label: 'Stock Report', path: '/reports/stock', icon: 'inventory' },
      { label: 'Profit & Loss', path: '/reports/pl', icon: 'monitoring' },
      { label: 'Expenses', path: '/reports/expenses', icon: 'payments' },
      { label: 'Expiry Report', path: '/reports/expiry', icon: 'event_busy' },
    ]
  },
  {
    label: 'Settings', icon: 'settings',
    children: [
      { label: 'Company', path: '/settings/company', icon: 'business' },
      { label: 'Invoice Print', path: '/settings/invoice', icon: 'receipt_long' },
      { label: 'Users & Cashiers', path: '/settings/users', icon: 'group' },
      { label: 'Branches', path: '/settings/branches', icon: 'store' },
      { label: 'Terminals & LAN', path: '/settings/terminals', icon: 'lan' },
    ]
  },
]

export default function Layout() {
  const [openMenu, setOpenMenu] = useState('Sales')
  const [sidebarFocused, setSidebarFocused] = useState(false)
  const [focusedIndex, setFocusedIndex] = useState(0) // Track focused menu item
  const user = useAuthStore(s => s.user)
  const logout = useAuthStore(s => s.logout)
  const navigate = useNavigate()
  const [clock, setClock] = useState(new Date().toLocaleTimeString())
  const [storeName, setStoreName] = useState('MediSoft Pharmacy')
  const [appVersion, setAppVersion] = useState('v1.6.0')
  const [licensePlan, setLicensePlan] = useState(null)

  // Account / Change Credentials Modal State
  const [accountModalOpen, setAccountModalOpen] = useState(false)
  const [credForm, setCredForm] = useState({ username: '', fullName: '', currentPassword: '', newPassword: '', confirmPassword: '' })
  const [credMsg, setCredMsg] = useState(null)
  const [credLoading, setCredLoading] = useState(false)

  // Load Store Name and App Version
  useEffect(() => {
    const loadCompany = () => {
      api.settings.getCompanyInfo().then(c => {
        if (c?.name && c.name.trim()) setStoreName(c.name.trim())
      }).catch(() => {})
    }
    loadCompany()
    window.addEventListener('company-updated', loadCompany)

    if (window.api?.updater?.getVersion) {
      window.api.updater.getVersion().then(v => {
        if (v?.current) setAppVersion('v' + v.current.replace(/^v/, ''))
      }).catch(() => {})
    }

    if (window.api?.license?.getStatus) {
      window.api.license.getStatus().then(lic => {
        if (lic?.license?.plan) setLicensePlan(lic.license.plan)
      }).catch(() => {})
    }

    return () => window.removeEventListener('company-updated', loadCompany)
  }, [])

  const openAccountModal = () => {
    setCredForm({
      username: user?.username || '',
      fullName: user?.full_name || '',
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    })
    setCredMsg(null)
    setAccountModalOpen(true)
  }

  const handleUpdateCredentials = async (e) => {
    e.preventDefault()
    setCredMsg(null)
    if (credForm.newPassword && credForm.newPassword !== credForm.confirmPassword) {
      return setCredMsg({ type: 'error', text: 'New passwords do not match!' })
    }
    setCredLoading(true)
    try {
      const res = await api.settings.changeCredentials({
        userId: user?.id,
        currentPassword: credForm.currentPassword,
        newUsername: credForm.username,
        newPassword: credForm.newPassword,
        newFullName: credForm.fullName
      })
      if (res.success) {
        setCredMsg({ type: 'success', text: 'Credentials updated successfully!' })
        useAuthStore.getState().updateUser({
          username: credForm.username,
          full_name: credForm.fullName
        })
        setTimeout(() => {
          setAccountModalOpen(false)
          setCredMsg(null)
        }, 1200)
      } else {
        setCredMsg({ type: 'error', text: res.message || 'Failed to update credentials.' })
      }
    } catch (err) {
      setCredMsg({ type: 'error', text: err.message })
    } finally {
      setCredLoading(false)
    }
  }

  // Update clock
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000)
    return () => clearInterval(timer)
  }, [])

  // Filter navigation items based on User Rights / Cashier Permissions
  const authorizedNavItems = useMemo(() => {
    if (!user) return navItems
    if (user.role === 'admin' || user.rights?.all) return navItems

    const rights = user.rights || {}

    return navItems.map(group => {
      // Top-level category access
      if (group.label === 'Purchase' && !rights['inventory.purchases']) return null
      if (group.label === 'Accounts' && !rights['reports.financial']) return null
      if (group.label === 'HRM' && !rights['settings.access']) return null
      if (group.label === 'Reports' && !rights['reports.financial']) return null
      if (group.label === 'Settings' && !rights['settings.access']) return null

      // Filter child items
      const filteredChildren = group.children?.filter(child => {
        if (child.path === '/sales/history' && !rights['billing.history']) return false
        if (child.path === '/sales/return' && !rights['billing.returns']) return false
        if (child.path.startsWith('/purchase/') && !rights['inventory.purchases']) return false
        if (child.path.startsWith('/reports/') && !rights['reports.financial']) return false
        if (child.path.startsWith('/settings/') && !rights['settings.access']) return false
        return true
      })

      if (!filteredChildren || filteredChildren.length === 0) return null
      return { ...group, children: filteredChildren }
    }).filter(Boolean)
  }, [user])

  const canAccessLogs = user?.role === 'admin' || Boolean(user?.rights?.all) || Boolean(user?.rights?.['logs.access']) || Boolean(user?.rights?.['logs.view_own']) || Boolean(user?.rights?.['logs.view_all'])

  // Build flat menu list for keyboard navigation
  const flatMenuItems = [
    { label: 'Dashboard', path: '/dashboard', type: 'link' },
    ...authorizedNavItems.flatMap(parent => {
      const items = [{ label: parent.label, type: 'parent', parentLabel: parent.label }]
      if (openMenu === parent.label) {
        items.push(...parent.children.map(child => ({ 
          label: child.label, 
          path: child.path, 
          type: 'child',
          parentLabel: parent.label 
        })))
      }
      return items
    }),
    ...(canAccessLogs ? [{ label: 'Activity Logs', path: '/logs', type: 'link' }] : [])
  ]

  // Keyboard navigation for sidebar
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Alt key activates sidebar navigation
      if (e.key === 'Alt' && !sidebarFocused) {
        e.preventDefault()
        setSidebarFocused(true)
        setFocusedIndex(0)
        return
      }

      // Only process keys when sidebar is focused
      if (!sidebarFocused) return

      if (e.key === 'Escape') {
        e.preventDefault()
        setSidebarFocused(false)
        setOpenMenu('') // Reset open menu when exiting
        return
      }

      // Letter-based navigation when sidebar is focused
      const key = e.key.toLowerCase()
      
      // PRIORITY 1: Check sub-menu shortcuts FIRST (if a menu is already open)
      if (openMenu === 'Sales') {
        const salesMap = {
          'f': '/sales/billing',
          'h': '/sales/history',
          'r': '/sales/return',
          'q': '/sales/quotations',
          'c': '/sales/customers'
        }
        if (salesMap[key]) {
          e.preventDefault()
          navigate(salesMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      if (openMenu === 'Purchase') {
        const purchaseMap = {
          'e': '/purchase/entry',
          'h': '/purchase/history',
          'r': '/purchase/return',
          's': '/purchase/suppliers',
          'o': '/purchase/orders'
        }
        if (purchaseMap[key]) {
          e.preventDefault()
          navigate(purchaseMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      if (openMenu === 'Inventory') {
        const inventoryMap = {
          'p': '/inventory/products',
          'a': '/inventory/adjustment',
          't': '/inventory/transfer',
          'b': '/inventory/batches'
        }
        if (inventoryMap[key]) {
          e.preventDefault()
          navigate(inventoryMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      if (openMenu === 'Accounts') {
        const accountsMap = {
          'o': '/accounts/dashboard',
          'v': '/accounts/vouchers',
          'l': '/accounts/ledger',
          'r': '/accounts/recovery'
        }
        if (accountsMap[key]) {
          e.preventDefault()
          navigate(accountsMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      if (openMenu === 'HRM') {
        const hrmMap = {
          'e': '/hrm/employees',
          'p': '/hrm/payroll',
          'l': '/hrm/leaves'
        }
        if (hrmMap[key]) {
          e.preventDefault()
          navigate(hrmMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      if (openMenu === 'Reports') {
        const reportsMap = {
          's': '/reports/sales',
          'p': '/reports/purchase',
          't': '/reports/stock',
          'l': '/reports/pl',
          'x': '/reports/expenses',
          'e': '/reports/expiry'
        }
        if (reportsMap[key]) {
          e.preventDefault()
          navigate(reportsMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      if (openMenu === 'Settings') {
        const settingsMap = {
          'c': '/settings/company',
          'u': '/settings/users',
          'b': '/settings/branches'
        }
        if (settingsMap[key]) {
          e.preventDefault()
          navigate(settingsMap[key])
          setSidebarFocused(false)
          setOpenMenu('') // Reset open menu
          return
        }
      }
      
      // PRIORITY 2: Main menu letter shortcuts (only if no sub-menu matched)
      if (key === 'd') {
        e.preventDefault()
        navigate('/dashboard')
        setSidebarFocused(false)
        setOpenMenu('') // Reset open menu
        return
      }
      
      // Check if we should open a main menu
      if (key === 'l' && canAccessLogs) {
        e.preventDefault()
        navigate('/logs')
        setSidebarFocused(false)
        return
      }

      const mainMenuMap = {
        's': 'Sales',
        'p': 'Purchase',
        'i': 'Inventory',
        'a': 'Accounts',
        'h': 'HRM',
        'r': 'Reports',
        't': 'Settings'
      }
      
      if (mainMenuMap[key]) {
        e.preventDefault()
        const menuName = mainMenuMap[key]
        // Open the menu and stay in navigation mode for sub-menu selection
        setOpenMenu(menuName)
        return
      }
      
      // Arrow navigation (existing)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusedIndex(prev => (prev + 1) % flatMenuItems.length)
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusedIndex(prev => (prev - 1 + flatMenuItems.length) % flatMenuItems.length)
      }

      if (e.key === 'Enter') {
        e.preventDefault()
        const item = flatMenuItems[focusedIndex]
        if (item.type === 'parent') {
          // Toggle parent menu
          setOpenMenu(openMenu === item.parentLabel ? '' : item.parentLabel)
        } else if (item.type === 'link' || item.type === 'child') {
          // Navigate to page
          navigate(item.path)
          setSidebarFocused(false)
        }
      }

      if (e.key === 'ArrowRight' && flatMenuItems[focusedIndex].type === 'parent') {
        e.preventDefault()
        const item = flatMenuItems[focusedIndex]
        if (openMenu !== item.parentLabel) {
          setOpenMenu(item.parentLabel)
        }
      }

      if (e.key === 'ArrowLeft' && flatMenuItems[focusedIndex].type === 'parent') {
        e.preventDefault()
        const item = flatMenuItems[focusedIndex]
        if (openMenu === item.parentLabel) {
          setOpenMenu('')
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sidebarFocused, focusedIndex, flatMenuItems, openMenu, navigate])

  // Helper to check if menu item is focused
  const isFocused = (index) => sidebarFocused && focusedIndex === index

  return (
    <div className="flex h-screen overflow-hidden bg-[#f7f9fb]">
      {/* Keyboard Shortcuts Help */}
      <KeyboardShortcutsHelp />
      
      {/* Sidebar */}
      <aside className={`medisoft-sidebar w-60 flex flex-col h-screen bg-white border-r shrink-0 z-40 transition-all ${
        sidebarFocused ? 'border-yellow-400 border-r-4 shadow-lg' : 'border-[#c3c6d5]'
      }`}>
        {/* Sidebar Navigation Indicator */}
        {sidebarFocused && (
          <div className="px-3 py-1.5 bg-yellow-100 border-b border-yellow-300 flex items-center justify-between">
            <span className="text-[10px] font-bold text-yellow-800 flex items-center gap-1">
              <span className="material-symbols-outlined text-[14px]">keyboard</span>
              KEYBOARD NAVIGATION
            </span>
            <span className="text-[9px] text-yellow-700">ESC to exit</span>
          </div>
        )}
        
        {/* Logo */}
        <div className="px-5 py-4 border-b border-[#c3c6d5] sidebar-divider">
          <h1 className="sidebar-brand-title text-[18px] font-bold text-[#003c90] truncate" title={storeName} style={{ fontFamily: 'Hanken Grotesk' }}>
            {storeName}
          </h1>
          <p className="sidebar-brand-sub text-[10px] text-[#737784] tracking-widest font-semibold">PHARMACY MANAGEMENT</p>

          {/* Upgrade pill if on Basic / Starter Plan */}
          {licensePlan && (licensePlan.toLowerCase().includes('starter') || licensePlan.toLowerCase().includes('basic')) && (
            <button
              onClick={() => navigate('/settings/terminals')}
              title="Click to view Store Pro multi-counter upgrade"
              className="mt-2.5 w-full px-2.5 py-1.5 bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100 border border-amber-300 text-amber-900 text-[10px] font-bold rounded-lg flex items-center justify-between transition-all shadow-sm group"
            >
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px] text-amber-600">workspace_premium</span>
                Basic Plan
              </span>
              <span className="text-[9px] font-extrabold uppercase text-[#003c90] group-hover:translate-x-0.5 transition-transform flex items-center">
                Upgrade &gt;&gt;
              </span>
            </button>
          )}
        </div>

        {/* Quick Billing */}
        <div className="px-3 py-3 border-b border-[#c3c6d5] sidebar-divider">
          <button
            onClick={() => navigate('/sales/billing')}
            className="sidebar-quick-btn w-full py-2 bg-[#003c90] text-white text-[12px] font-semibold rounded flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition-all"
          >
            <span className="material-symbols-outlined text-[16px]">point_of_sale</span>
            Quick Billing (Alt+S→F)
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-2">
          <NavLink to="/dashboard" className={({ isActive }) =>
            `flex items-center gap-2 px-4 py-2 text-[12px] font-semibold transition-all ${
              isFocused(0) ? 'bg-yellow-100 ring-2 ring-yellow-400 text-slate-900' : ''
            } ${isActive ? 'sidebar-nav-active text-[#003c90] bg-[#003c90]/10 border-r-2 border-[#003c90]' : 'sidebar-nav-item text-[#434653] hover:bg-[#f2f4f6]'}`
          }>
            <span className="material-symbols-outlined text-[18px]">dashboard</span>
            Dashboard
          </NavLink>

          {authorizedNavItems.map((item, parentIdx) => {
            const parentIndex = 1 + authorizedNavItems.slice(0, parentIdx).reduce((sum, prev) => 
              sum + 1 + (openMenu === prev.label ? prev.children.length : 0), 0
            )
            
            return (
              <div key={item.label}>
                <button
                  onClick={() => setOpenMenu(openMenu === item.label ? '' : item.label)}
                  className={`sidebar-nav-item w-full flex items-center justify-between px-4 py-2 text-[12px] font-semibold text-[#434653] hover:bg-[#f2f4f6] transition-colors ${
                    isFocused(parentIndex) ? 'bg-yellow-100 ring-2 ring-yellow-400 text-slate-900' : ''
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                    {item.label}
                  </span>
                  <span className="material-symbols-outlined text-[16px]">
                    {openMenu === item.label ? 'expand_less' : 'expand_more'}
                  </span>
                </button>
                {openMenu === item.label && (
                  <div className="sidebar-submenu bg-[#f7f9fb] border-l-2 border-[#c3c6d5] ml-4">
                    {item.children.map((child, childIdx) => {
                      const childIndex = parentIndex + 1 + childIdx
                      
                      return (
                        <NavLink key={child.path} to={child.path}
                          className={({ isActive }) =>
                            `flex items-center gap-2 px-4 py-2 text-[11px] transition-all ${
                              isFocused(childIndex) ? 'bg-yellow-100 ring-2 ring-yellow-400 text-slate-900' : ''
                            } ${isActive ? 'sidebar-nav-active text-[#003c90] font-bold bg-[#003c90]/10 border-r-2 border-[#003c90]' : 'sidebar-nav-item text-[#434653] hover:bg-[#eceef0] font-medium'}`
                          }
                        >
                          <span className="material-symbols-outlined text-[15px]">{child.icon}</span>
                          {child.label}
                        </NavLink>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}

          {/* Dedicated Activity Logs Section below Settings */}
          {canAccessLogs && (
            <div className="pt-1 mt-1 border-t border-[#c3c6d5]/60 sidebar-divider">
              <NavLink
                to="/logs"
                className={({ isActive }) =>
                  `flex items-center gap-2 px-4 py-2 text-[12px] font-semibold transition-all ${
                    isActive
                      ? 'sidebar-nav-active text-[#003c90] font-bold bg-[#003c90]/10 border-r-2 border-[#003c90]'
                      : 'sidebar-nav-item text-[#434653] hover:bg-[#f2f4f6]'
                  }`
                }
              >
                <span className="material-symbols-outlined text-[18px]">manage_history</span>
                Activity Logs
              </NavLink>
            </div>
          )}
        </nav>

        {/* User info + credentials + logout */}
        <div className="border-t border-[#c3c6d5] sidebar-divider px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex-1 min-w-0 pr-2">
              <p className="sidebar-user-name text-[12px] font-bold text-[#191c1e] truncate">{user?.full_name}</p>
              <p className="sidebar-user-meta text-[10px] text-[#737784] capitalize truncate">@{user?.username} ({user?.role})</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button 
                onClick={openAccountModal} 
                title="Change Username & Password"
                className="sidebar-icon-btn p-1.5 text-[#003c90] hover:bg-[#003c90]/10 rounded transition-colors">
                <span className="material-symbols-outlined text-[18px]">key</span>
              </button>
              <button onClick={logout} title="Sign Out"
                className="sidebar-icon-btn p-1.5 text-[#ba1a1a] hover:bg-red-50 rounded transition-colors">
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <header className="h-11 bg-white border-b border-[#c3c6d5] flex items-center justify-between px-6 shrink-0">
          <div className="flex items-center gap-2 text-[11px] text-[#434653]">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
            System Online
            <span className="text-[#c3c6d5]">|</span>
            <span className="font-semibold text-[#003c90]">Main Branch</span>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-[#434653]">
            <ThemeQuickSwitcher />
            <span className="text-[#c3c6d5]">|</span>
            <span className="font-mono">{clock}</span>
            <span className="text-[#c3c6d5]">|</span>
            <span className="font-semibold text-[#003c90]">{appVersion}</span>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {/* Change Username & Password Modal */}
      <Modal 
        open={accountModalOpen} 
        onClose={() => setAccountModalOpen(false)} 
        title="🔐 Account Security & Credentials"
      >
        <form onSubmit={handleUpdateCredentials} className="space-y-4">
          {credMsg && (
            <div className={`p-3 rounded text-[12px] font-semibold flex items-center gap-2 ${
              credMsg.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'
            }`}>
              <span className="material-symbols-outlined text-[16px]">
                {credMsg.type === 'error' ? 'error' : 'check_circle'}
              </span>
              <span>{credMsg.text}</span>
            </div>
          )}

          <div className="space-y-3">
            <Input 
              label="Full Display Name *" 
              value={credForm.fullName} 
              onChange={e => setCredForm(f => ({ ...f, fullName: e.target.value }))} 
              required 
            />
            
            <Input 
              label="Login Username *" 
              value={credForm.username} 
              onChange={e => setCredForm(f => ({ ...f, username: e.target.value }))} 
              required 
            />

            <Input 
              label="Current Password" 
              type="password" 
              placeholder="Enter current password (if required)" 
              value={credForm.currentPassword} 
              onChange={e => setCredForm(f => ({ ...f, currentPassword: e.target.value }))} 
            />

            <div className="grid grid-cols-2 gap-3">
              <Input 
                label="New Password" 
                type="password" 
                placeholder="Leave blank to keep existing" 
                value={credForm.newPassword} 
                onChange={e => setCredForm(f => ({ ...f, newPassword: e.target.value }))} 
              />
              <Input 
                label="Confirm New Password" 
                type="password" 
                placeholder="Re-type new password" 
                value={credForm.confirmPassword} 
                onChange={e => setCredForm(f => ({ ...f, confirmPassword: e.target.value }))} 
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#c3c6d5]">
            <Btn type="button" variant="outline" onClick={() => setAccountModalOpen(false)}>
              Cancel
            </Btn>
            <Btn type="submit" variant="primary" disabled={credLoading}>
              {credLoading && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              <span className="material-symbols-outlined text-[16px]">save</span>
              Save Credentials
            </Btn>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function ThemeQuickSwitcher() {
  const [open, setOpen] = useState(false)
  const [color, setColor] = useState(getSavedThemeColor())
  const [sidebarStyle, setSidebarStyle] = useState(getSavedSidebarStyle())
  const [surfaceStyle, setSurfaceStyle] = useState(getSavedSurfaceStyle())

  useEffect(() => {
    const onChange = (e) => setColor(e.detail)
    const onSidebar = (e) => setSidebarStyle(e.detail)
    const onSurface = (e) => setSurfaceStyle(e.detail)
    window.addEventListener('medisoft-theme-change', onChange)
    window.addEventListener('medisoft-sidebar-change', onSidebar)
    window.addEventListener('medisoft-surface-change', onSurface)
    return () => {
      window.removeEventListener('medisoft-theme-change', onChange)
      window.removeEventListener('medisoft-sidebar-change', onSidebar)
      window.removeEventListener('medisoft-surface-change', onSurface)
    }
  }, [])

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        title="Change Theme Color"
        className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[#f2f4f6] transition-colors text-[11px] font-semibold text-[#434653]"
      >
        <span className="material-symbols-outlined text-[15px] text-[#003c90]">palette</span>
        <span className="w-2.5 h-2.5 rounded-full border border-black/15" style={{ backgroundColor: color }} />
        <span>Theme</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1.5 w-64 bg-white border border-[#c3c6d5] rounded-xl shadow-xl z-50 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#003c90] uppercase tracking-wide">Theme Color</span>
              <button
                type="button"
                onClick={() => { applyThemeColor('#003c90'); applySidebarStyle('themed'); applySurfaceStyle('dark') }}
                className="text-[10px] font-semibold text-[#737784] hover:text-[#003c90]"
              >
                Reset
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {THEME_PRESETS.map(p => {
                const active = color.toLowerCase() === p.color.toLowerCase()
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { applyThemeColor(p.color); setOpen(false) }}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] font-semibold text-left transition-all ${
                      active ? 'border-[#003c90] bg-[#003c90]/10 text-[#003c90]' : 'border-[#eceef0] hover:border-[#c3c6d5]'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="truncate">{p.name.split(' ').pop()}</span>
                  </button>
                )
              })}
            </div>

            <label className="flex items-center justify-between px-2 py-1.5 rounded-lg border border-[#c3c6d5] text-[11px] font-semibold cursor-pointer hover:border-[#003c90]">
              <span>Custom Color</span>
              <input
                type="color"
                value={color}
                onChange={e => applyThemeColor(e.target.value)}
                className="w-6 h-5 p-0 border-0 bg-transparent cursor-pointer"
              />
            </label>

            <div className="pt-1.5 border-t border-[#eceef0] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-[#737784] uppercase">Screen</span>
                <div className="inline-flex rounded-md border border-[#c3c6d5] overflow-hidden text-[10.5px] font-bold">
                  {[['dark', 'Dark'], ['tinted', 'Tinted'], ['light', 'Light']].map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => applySurfaceStyle(val)}
                      className={`px-2 py-0.5 ${surfaceStyle === val ? 'bg-[#003c90] text-white' : 'bg-white text-[#434653]'}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-[#737784] uppercase">Sidebar</span>
                <div className="inline-flex rounded-md border border-[#c3c6d5] overflow-hidden text-[10.5px] font-bold">
                  <button
                    type="button"
                    onClick={() => applySidebarStyle('themed')}
                    className={`px-2 py-0.5 ${sidebarStyle === 'themed' ? 'bg-[#003c90] text-white' : 'bg-white text-[#434653]'}`}
                  >
                    Colored
                  </button>
                  <button
                    type="button"
                    onClick={() => applySidebarStyle('light')}
                    className={`px-2 py-0.5 ${sidebarStyle === 'light' ? 'bg-[#003c90] text-white' : 'bg-white text-[#434653]'}`}
                  >
                    Light
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
