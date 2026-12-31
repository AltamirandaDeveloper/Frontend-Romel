import { useState, useEffect, useRef, Fragment } from 'react'
import { supabase } from '../../config/supabaseClient'
import {
  CCard,
  CCardBody,
  CTabs,
  CTabList,
  CTab,
  CTabContent,
  CTabPanel,
  CTable,
  CTableHead,
  CTableRow,
  CTableHeaderCell,
  CTableBody,
  CTableDataCell,
  CButton,
  CModal,
  CModalHeader,
  CModalTitle,
  CModalBody,
  CModalFooter,
  CForm,
  CFormInput,
  CFormSelect,
  CFormTextarea,
  CBadge,
  CListGroup,
  CListGroupItem,
} from '@coreui/react'
import CIcon from '@coreui/icons-react'
import {
  cilPlus,
  cilCheckCircle,
  cilMoney,
  cilTrash,
  cilInfo,
  cilCloudDownload,
  cilHistory,
  cilChevronBottom,
  cilChevronTop,
} from '@coreui/icons'
import AlertMessage from '../../components/ui/AlertMessage'

// Importaciones para generar PDF
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

// Importación de Esquemas Zod
import {
  createDeliverySchema,
  settlementItemSchema,
  createExpenseSchema,
} from '../../schemas/sales.schema'

const Sales = () => {
  const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://backend-implantacion.onrender.com'

  const getLocalDateTimeValue = (date = new Date()) => {
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    return localDate.toISOString().slice(0, 16)
  }

  const getLocalDateKey = (value) => {
    if (!value) return ''
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return String(value).slice(0, 10)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const parseDateKey = (dateKey) => {
    const [year, month, day] = dateKey.split('-').map(Number)
    return new Date(year, month - 1, day)
  }

  const formatDateFromKey = (dateKey) => {
    if (!dateKey) return '-'
    return parseDateKey(dateKey).toLocaleDateString()
  }

  const formatTime = (value) => {
    if (!value) return '-'
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return '-'
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }

  const getMaxDate = () => getLocalDateKey(new Date())

  const getDateKeyWithOffset = (daysOffset = 0) => {
    const d = new Date()
    d.setDate(d.getDate() + daysOffset)
    return getLocalDateKey(d)
  }

  // Estados principales
  const [activeTab, setActiveTab] = useState(1)
  const [deliveries, setDeliveries] = useState([])
  const [stores, setStores] = useState([])
  const [bags, setBags] = useState([])
  const [expenses, setExpenses] = useState([])
  const [alertData, setAlertData] = useState(null)

  // Estados de errores para cada formulario
  const [expenseErrors, setExpenseErrors] = useState({})
  const [deliveryErrors, setDeliveryErrors] = useState({})
  const [settlementErrors, setSettlementErrors] = useState({})

  // Desplegables (cliente + día)
  const [expandedPendingGroups, setExpandedPendingGroups] = useState({})
  const [expandedHistoryGroups, setExpandedHistoryGroups] = useState({})

  // Modales adicionales: Historial y Reporte Diario
  const [historyModal, setHistoryModal] = useState(false)
  const [reopenHistoryOnClose, setReopenHistoryOnClose] = useState(false)
  const [historySearch, setHistorySearch] = useState('')
  const [historyDateFilter, setHistoryDateFilter] = useState('')
  const [historyPage, setHistoryPage] = useState(1)

  const [dailyReportModal, setDailyReportModal] = useState(false)
  const [dailyReportDate, setDailyReportDate] = useState(() => getLocalDateKey(new Date()))

  // Función helper centralizada para manejar alertas
  const showAlert = (message, type = 'danger') => {
    setAlertData({ response: { message }, type })
  }

  // Función helper para obtener errores de validación (soporta arrays)
  const getValidationErrors = (schema, payload) => {
    try {
      schema.parse(payload)
      return {}
    } catch (error) {
      if (error?.issues) {
        return error.issues.reduce((acc, issue) => {
          const field = issue.path.join('.')
          acc[field] = issue.message
          return acc
        }, {})
      }
      return {}
    }
  }

  // Auto-cerrar alertas
  useEffect(() => {
    if (alertData) {
      const timer = setTimeout(() => {
        setAlertData(null)
      }, 5000)
      return () => clearTimeout(timer)
    }
  }, [alertData])

  // Lector de código de barras
  const [barcodeInput, setBarcodeInput] = useState('')
  const barcodeBufferRef = useRef('')

  // Modales
  const [addDeliveryModal, setAddDeliveryModal] = useState(false)
  const [settleModal, setSettleModal] = useState(false)
  const [expenseModal, setExpenseModal] = useState(false)
  const [viewModal, setViewModal] = useState(false)

  // Datos seleccionados para Liquidación / Ver detalles
  const [selectedDelivery, setSelectedDelivery] = useState(null)
  const [deliveryDetails, setDeliveryDetails] = useState([])
  const [invoiceHistory, setInvoiceHistory] = useState([])
  const [settlementData, setSettlementData] = useState({})

  // ESTADOS DE PAGO
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [amountCash, setAmountCash] = useState('')
  const [amountTransfer, setAmountTransfer] = useState('')
  const [paymentDate, setPaymentDate] = useState(() => getLocalDateTimeValue())
  const [paymentNotes, setPaymentNotes] = useState('')
  const [receiptFile, setReceiptFile] = useState(null)

  const [selectedExpense, setSelectedExpense] = useState(null)
  const [isUploading, setIsUploading] = useState(false)

  // Formulario nueva Nota de Entrega
  const [newDeliveryStore, setNewDeliveryStore] = useState('')
  const [searchClientCode, setSearchClientCode] = useState('')
  const [pendingClientSearch, setPendingClientSearch] = useState('')
  const [foundStore, setFoundStore] = useState(null)
  const [deliveryItems, setDeliveryItems] = useState([])
  const [bagSearchTerm, setBagSearchTerm] = useState('')
  const [activeBagSearchIndex, setActiveBagSearchIndex] = useState(null)
  const filteredBags = bags.filter((bag) =>
    bag.model_name?.toLowerCase().includes(bagSearchTerm.trim().toLowerCase()),
  )

  // Formulario nuevo Gasto (`expenses`)
  const [newExpense, setNewExpense] = useState({ amount: '', description: '' })
  const [deliveryPage, setDeliveryPage] = useState(1)
  const [expensePage, setExpensePage] = useState(1)
  const itemsPerPage = 10

  // Helpers de negocio
  const getPaymentMethodLabel = (method) => {
    switch (method) {
      case 'Bank_Transfer':
        return 'Transferencia Bancaria'
      case 'mix':
        return 'Mixto (Efectivo y Transferencia)'
      case 'Cash':
      default:
        return 'Efectivo'
    }
  }

  const getLatestInvoice = (del) => {
    if (!del?.invoices || del.invoices.length === 0) return null
    return [...del.invoices].sort((a, b) => {
      const dateDiff = new Date(b.date_billing || 0) - new Date(a.date_billing || 0)
      if (dateDiff !== 0) return dateDiff
      return (b.id_invoices || 0) - (a.id_invoices || 0)
    })[0]
  }

  const isDeliveryPending = (del) => !del.invoices || del.invoices.length === 0

  const getInvoicePaymentBreakdown = (invoice) => {
    if (!invoice) return { cash: 0, transfer: 0, total: 0 }
    const total = Number(invoice.amount_total) || 0
    let cash = Number(invoice.amount_cash) || 0
    let transfer = Number(invoice.amount_transfer) || 0

    if (cash === 0 && transfer === 0 && total > 0 && invoice.payment_status !== 'returned') {
      if (invoice.payment_method === 'Cash') cash = total
      else if (invoice.payment_method === 'Bank_Transfer') transfer = total
    }

    return { cash, transfer, total }
  }

  const getPaymentBreakdownText = (invoice) => {
    if (!invoice) return 'Sin liquidar'
    if (invoice.payment_status === 'returned') return 'Devolución total'
    const { cash, transfer } = getInvoicePaymentBreakdown(invoice)
    const parts = []
    if (cash > 0) parts.push(`Efec: $${cash.toFixed(2)}`)
    if (transfer > 0) parts.push(`Transf: $${transfer.toFixed(2)}`)
    if (parts.length > 0) return parts.join(' | ')
    return getPaymentMethodLabel(invoice.payment_method)
  }

  const getStatusMeta = (del) => {
    const latestInvoice = getLatestInvoice(del)
    if (!latestInvoice) return { status: 'pending', color: 'warning', label: 'Pendiente' }
    if (latestInvoice.payment_status === 'returned') {
      return { status: 'returned', color: 'dark', label: 'Devuelto' }
    }
    return { status: 'paid', color: 'success', label: 'Pagado' }
  }

  const getGroupStoreLabel = (store) => {
    if (!store) return 'Sin local'
    return `${store.code_customer || ''} - Local ${store.number_store || ''}`.trim()
  }

  const getGroupEmployeeLabel = (groupDeliveries) => {
    const names = Array.from(
      new Set(
        groupDeliveries
          .map((del) => `${del.users?.first_name || ''} ${del.users?.last_name || ''}`.trim())
          .filter(Boolean),
      ),
    )
    return names.length > 0 ? names.join(', ') : '-'
  }

  const getDeliveryItemsList = (del, includeSettlement = false) => {
    const details = del.delivery_details || []
    if (details.length === 0) return ['Sin artículos registrados']
    return details.map((det) => {
      const name = det.bags?.model_name || `Bolso #${det.bag_id}`
      if (includeSettlement) {
        return `${name}: Ent. ${det.delivered_quantity || 0} | Vend. ${det.sold_quantity || 0} | Dev. ${det.returned_quantity || 0}`
      }
      return `${name} (x${det.delivered_quantity || 0})`
    })
  }

  const groupDeliveriesByClientAndDate = (list) => {
    const groupsMap = new Map()

    list.forEach((del) => {
      const dateKey = getLocalDateKey(del.date_delivery)
      const storeKey = del.id_store ?? del.stores?.code_customer ?? `unknown-${del.delivery_id}`
      const groupKey = `${storeKey}_${dateKey}`

      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, {
          groupKey,
          dateKey,
          store: del.stores,
          id_store: del.id_store,
          deliveries: [],
        })
      }

      groupsMap.get(groupKey).deliveries.push(del)
    })

    return Array.from(groupsMap.values()).map((group) => ({
      ...group,
      deliveries: [...group.deliveries].sort((a, b) => a.delivery_id - b.delivery_id),
    }))
  }

  const togglePendingGroup = (groupKey) => {
    setExpandedPendingGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }))
  }

  const toggleHistoryGroup = (groupKey) => {
    setExpandedHistoryGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }))
  }

  // SEPARACIÓN: Pendientes (lista principal) vs Cobradas/Devueltas (Historial)
  const pendingDeliveries = deliveries.filter(isDeliveryPending)
  const settledDeliveries = deliveries.filter((del) => !isDeliveryPending(del))

  const pendingSearchQuery = pendingClientSearch.trim().toLowerCase()
  const groupedPendingDeliveries = groupDeliveriesByClientAndDate(pendingDeliveries).filter(
    (group) => {
      if (!pendingSearchQuery) return true
      const storeText = `${group.store?.code_customer || ''} local ${group.store?.number_store || ''}`
      return storeText.toLowerCase().includes(pendingSearchQuery)
    },
  )

  const filteredSettledDeliveries = settledDeliveries.filter((del) => {
    if (historyDateFilter && getLocalDateKey(del.date_delivery) !== historyDateFilter) {
      return false
    }

    const query = historySearch.trim().toLowerCase()
    if (!query) return true

    const storeText = `${del.stores?.code_customer || ''} local ${del.stores?.number_store || ''}`.toLowerCase()
    const userText = `${del.users?.first_name || ''} ${del.users?.last_name || ''}`.toLowerCase()
    const idText = `#${del.delivery_id}`

    return storeText.includes(query) || userText.includes(query) || idText.includes(query)
  })

  const groupedHistoryDeliveries = groupDeliveriesByClientAndDate(filteredSettledDeliveries)

  const deliveryTotalPages = Math.max(1, Math.ceil(groupedPendingDeliveries.length / itemsPerPage))
  const historyTotalPages = Math.max(1, Math.ceil(groupedHistoryDeliveries.length / itemsPerPage))
  const expenseTotalPages = Math.max(1, Math.ceil(expenses.length / itemsPerPage))

  const paginatedPendingGroups = groupedPendingDeliveries.slice(
    (deliveryPage - 1) * itemsPerPage,
    deliveryPage * itemsPerPage,
  )
  const paginatedHistoryGroups = groupedHistoryDeliveries.slice(
    (historyPage - 1) * itemsPerPage,
    historyPage * itemsPerPage,
  )
  const paginatedExpenses = expenses.slice(
    (expensePage - 1) * itemsPerPage,
    expensePage * itemsPerPage,
  )

  // Datos en vivo para el modal de Reporte Diario
  const computeDayStats = (dateKey) => {
    const dayDeliveries = deliveries
      .filter((del) => dateKey && getLocalDateKey(del.date_delivery) === dateKey)
      .sort((a, b) => a.delivery_id - b.delivery_id)

    const dayExpenses = expenses
      .filter((exp) => dateKey && getLocalDateKey(exp.expense_date) === dateKey)
      .sort((a, b) => a.expense_id - b.expense_id)

    let paid = 0
    let pending = 0
    let returned = 0
    let totalSales = 0
    let totalCash = 0
    let totalTransfer = 0

    dayDeliveries.forEach((del) => {
      const latestInvoice = getLatestInvoice(del)
      if (!latestInvoice) {
        pending++
      } else if (latestInvoice.payment_status === 'returned') {
        returned++
      } else {
        paid++
        const { cash, transfer, total } = getInvoicePaymentBreakdown(latestInvoice)
        totalSales += total
        totalCash += cash
        totalTransfer += transfer
      }
    })

    const totalExpenses = dayExpenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0)
    const netBalance = totalSales - totalExpenses

    return {
      dateKey,
      dayDeliveries,
      dayExpenses,
      paid,
      pending,
      returned,
      totalSales,
      totalCash,
      totalTransfer,
      totalExpenses,
      netBalance,
    }
  }

  const dailyReportStats = computeDayStats(dailyReportDate)

  // Carga de datos iniciales
  const fetchDeliveries = async () => {
    const { data, error } = await supabase
      .from('delivery_notes')
      .select(
        '*, stores(code_customer, number_store), users(first_name, last_name), invoices(*), delivery_details(detail_id, bag_id, delivered_quantity, sold_quantity, returned_quantity, bags(model_name, sale_price))',
      )
      .order('delivery_id', { ascending: false })

    if (error) showAlert(error.message, 'danger')
    else setDeliveries(data || [])
  }

  const fetchStores = async () => {
    const { data } = await supabase.from('stores').select('*')
    setStores(data || [])
  }

  const fetchBags = async () => {
    const { data } = await supabase.from('bags').select('*').eq('status', 'active')
    setBags(data || [])
  }

  const fetchExpenses = async () => {
    const { data, error } = await supabase
      .from('expenses')
      .select('*, users(first_name, last_name)')
      .order('expense_id', { ascending: false })

    if (error) showAlert(error.message, 'danger')
    else setExpenses(data || [])
  }

  useEffect(() => {
    fetchDeliveries()
    fetchStores()
    fetchBags()
    fetchExpenses()
  }, [])

  useEffect(() => {
    if (deliveryPage > deliveryTotalPages) setDeliveryPage(deliveryTotalPages)
  }, [deliveryPage, deliveryTotalPages])

  useEffect(() => {
    setHistoryPage(1)
  }, [historySearch, historyDateFilter])

  useEffect(() => {
    if (historyPage > historyTotalPages) setHistoryPage(historyTotalPages)
  }, [historyPage, historyTotalPages])

  useEffect(() => {
    if (expensePage > expenseTotalPages) setExpensePage(expenseTotalPages)
  }, [expensePage, expenseTotalPages])

  const uploadReceiptToBackend = async (file) => {
    const formData = new FormData()
    formData.append('file', file)

    const response = await fetch(`${API_BASE_URL}/upload`, {
      method: 'POST',
      body: formData,
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || 'Fallo al subir el comprobante de pago')
    }

    const data = await response.json()
    return data.url
  }

  const processBarcodeScan = (scannedCode) => {
    const trimmedCode = scannedCode?.trim().replace(/\//g, '-')
    if (!trimmedCode) return

    const foundBag = bags.find(
      (bag) => String(bag.code_bar || '').trim().toLowerCase() === trimmedCode.toLowerCase(),
    )

    if (foundBag) {
      setDeliveryItems((prevItems) => {
        const existingItemIndex = prevItems.findIndex(
          (item) => Number(item.bag_id) === foundBag.bag_id,
        )
        const currentQtyInCart =
          existingItemIndex >= 0 ? Number(prevItems[existingItemIndex].quantity || 0) : 0

        if (currentQtyInCart + 1 > foundBag.warehouse_stock) {
          showAlert(
            `Stock insuficiente en almacén para ${foundBag.model_name}. Disponibles: ${foundBag.warehouse_stock}`,
            'danger',
          )
          return prevItems
        }

        if (existingItemIndex >= 0) {
          const updated = [...prevItems]
          updated[existingItemIndex].quantity = currentQtyInCart + 1
          return updated
        }

        return [...prevItems, { bag_id: foundBag.bag_id, quantity: 1 }]
      })
    } else {
      showAlert(`No se encontró ningún bolso con el código: ${trimmedCode}`, 'warning')
    }

    barcodeBufferRef.current = ''
    setBarcodeInput('')
  }

  useEffect(() => {
    if (!addDeliveryModal) {
      barcodeBufferRef.current = ''
      setBarcodeInput('')
      return
    }

    const handleGlobalBarcodeKeydown = (event) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) {
        return
      }

      if (event.key === 'Enter') {
        event.preventDefault()
        processBarcodeScan(barcodeBufferRef.current)
        return
      }

      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const nextValue = `${barcodeBufferRef.current}${event.key}`
        barcodeBufferRef.current = nextValue
        setBarcodeInput(nextValue)
      }
    }

    window.addEventListener('keydown', handleGlobalBarcodeKeydown)
    return () => window.removeEventListener('keydown', handleGlobalBarcodeKeydown)
  }, [addDeliveryModal, bags])

  const handleAddItemToDelivery = () => {
    setDeliveryItems([...deliveryItems, { bag_id: '', quantity: '' }])
  }

  const handleItemChange = (index, field, value) => {
    const updated = [...deliveryItems]
    updated[index][field] = value
    setDeliveryItems(updated)
  }

  const handleRemoveItem = (index) => {
    setDeliveryItems(deliveryItems.filter((_, i) => i !== index))
  }

  // CREAR NOTA DE ENTREGA (CON VALIDACIÓN ZOD Y CONTROL DE STOCK)
  const handleCreateDeliveryNote = async () => {
    const payload = {
      id_store: newDeliveryStore || '',
      items: deliveryItems,
    }

    const validationErrors = getValidationErrors(createDeliverySchema, payload)
    if (Object.keys(validationErrors).length > 0) {
      setDeliveryErrors(validationErrors)
      return
    }

    const itemTotals = {}
    for (const item of deliveryItems) {
      const bagId = Number(item.bag_id)
      const qty = Number(item.quantity)
      itemTotals[bagId] = (itemTotals[bagId] || 0) + qty
    }

    for (const [bagIdStr, qty] of Object.entries(itemTotals)) {
      const bagId = Number(bagIdStr)
      const bag = bags.find((b) => b.bag_id === bagId)
      if (!bag) {
        showAlert('Uno de los productos seleccionados no existe', 'danger')
        return
      }
      if (qty > bag.warehouse_stock) {
        showAlert(
          `Stock insuficiente para ${bag.model_name}. Solicitado: ${qty}, Disponible en almacén: ${bag.warehouse_stock}`,
          'danger',
        )
        return
      }
    }

    setIsUploading(true)
    try {
      const storedUser = JSON.parse(
        sessionStorage.getItem('user') || localStorage.getItem('userInfo') || '{}',
      )
      const internalUserId = storedUser.id_user

      if (!internalUserId) {
        showAlert('Sesión no válida o expirada. Por favor vuelva a iniciar sesión.', 'danger')
        setIsUploading(false)
        return
      }

      const { data: deliveryNote, error: noteError } = await supabase
        .from('delivery_notes')
        .insert([
          {
            id_store: Number(newDeliveryStore),
            id_user: internalUserId,
            date_delivery: getLocalDateTimeValue(),
          },
        ])
        .select()
        .single()

      if (noteError) throw noteError

      for (const [bagIdStr, qty] of Object.entries(itemTotals)) {
        const bagId = Number(bagIdStr)
        const bag = bags.find((b) => b.bag_id === bagId)

        await supabase.from('delivery_details').insert([
          {
            delivery_id: deliveryNote.delivery_id,
            bag_id: bagId,
            delivered_quantity: qty,
            sold_quantity: 0,
            returned_quantity: 0,
          },
        ])

        await supabase
          .from('bags')
          .update({
            warehouse_stock: bag.warehouse_stock - qty,
            consigned_stock: bag.consigned_stock + qty,
          })
          .eq('bag_id', bagId)
      }

      setAddDeliveryModal(false)
      setSearchClientCode('')
      setNewDeliveryStore('')
      setFoundStore(null)
      setDeliveryItems([])
      setDeliveryErrors({})
      fetchDeliveries()
      fetchBags()
      showAlert('Nota de entrega registrada y stock actualizado con éxito', 'success')
    } catch (error) {
      showAlert(error.message, 'danger')
    } finally {
      setIsUploading(false)
    }
  }

  const openSettleModal = async (delivery, fromHistory = false) => {
    if (fromHistory) {
      setHistoryModal(false)
      setReopenHistoryOnClose(true)
    } else {
      setReopenHistoryOnClose(false)
    }

    setSelectedDelivery(delivery)

    const [{ data: detailsData }, { data: invoicesData }] = await Promise.all([
      supabase
        .from('delivery_details')
        .select(
          '*, bags(model_name, sale_price, investment_cost, consigned_stock, warehouse_stock, total_stock)',
        )
        .eq('delivery_id', delivery.delivery_id),
      supabase
        .from('invoices')
        .select('*')
        .eq('delivery_id', delivery.delivery_id)
        .order('date_billing', { ascending: false }),
    ])

    setDeliveryDetails(detailsData || [])
    setInvoiceHistory(invoicesData || [])

    const initialSettlement = {}
    detailsData?.forEach((det) => {
      initialSettlement[det.detail_id] = {
        sold: '',
        returned: '',
        bag_id: det.bag_id,
        delivered: det.delivered_quantity,
      }
    })
    setSettlementData(initialSettlement)
    setSettlementErrors({})
    setPaymentMethod('Cash')

    setAmountCash('')
    setAmountTransfer('')

    setPaymentDate(getLocalDateTimeValue())
    setPaymentNotes('')
    setReceiptFile(null)
    setSettleModal(true)
  }

  const closeSettleModal = () => {
    setSettleModal(false)
    setSettlementErrors({})
    if (reopenHistoryOnClose) {
      setReopenHistoryOnClose(false)
      setHistoryModal(true)
    }
  }

  const handleSettlementChange = (detailId, field, value) => {
    setSettlementData({
      ...settlementData,
      [detailId]: { ...settlementData[detailId], [field]: value },
    })
  }

  const calculatedTotal = deliveryDetails.reduce((sum, det) => {
    const sold = Number(settlementData[det.detail_id]?.sold) || 0
    return sum + sold * Number(det.bags?.sale_price || 0)
  }, 0)

  // LIQUIDAR NOTA DE ENTREGA (CON VALIDACIÓN DE ERRORES EN TABLA)
  const handleConfirmSettlement = async () => {
    if (invoiceHistory.length > 0) {
      showAlert('Esta entrega ya tiene facturas registradas.', 'warning')
      return
    }

    let amountTotal = 0
    let hasErrors = false
    const newSettlementErrors = {}

    for (const det of deliveryDetails) {
      const detailId = det.detail_id
      const info = settlementData[detailId] || {}

      const itemValidation = settlementItemSchema.safeParse({
        sold: info.sold,
        returned: info.returned,
        delivered: Number(det.delivered_quantity),
      })

      if (!itemValidation.success) {
        newSettlementErrors[detailId] = itemValidation.error.issues[0].message
        hasErrors = true
      } else {
        amountTotal += Number(info.sold || 0) * Number(det.bags?.sale_price || 0)
      }
    }

    if (hasErrors) {
      setSettlementErrors(newSettlementErrors)
      showAlert('Por favor, corrija los errores en las cantidades.', 'warning')
      return
    }

    setSettlementErrors({})

    if (paymentMethod === 'mix') {
      const cashVal = Number(amountCash) || 0
      const transVal = Number(amountTransfer) || 0
      if (Math.abs(cashVal + transVal - amountTotal) > 0.01) {
        showAlert(
          `Los montos no coinciden. El total a liquidar es $${amountTotal.toFixed(
            2,
          )}, pero la suma de Efectivo ($${cashVal}) y Transferencia ($${transVal}) es $${(
            cashVal + transVal
          ).toFixed(2)}.`,
          'danger',
        )
        return
      }
    }

    if (
      (paymentMethod === 'Bank_Transfer' || paymentMethod === 'mix') &&
      !receiptFile &&
      amountTotal > 0
    ) {
      showAlert('Debe adjuntar el comprobante de pago de la transferencia', 'warning')
      return
    }

    setIsUploading(true)
    try {
      let receiptUrl = null
      if ((paymentMethod === 'Bank_Transfer' || paymentMethod === 'mix') && receiptFile) {
        receiptUrl = await uploadReceiptToBackend(receiptFile)
      }

      const storedUser = JSON.parse(
        sessionStorage.getItem('user') || localStorage.getItem('userInfo') || '{}',
      )
      const internalUserId = storedUser.id_user

      if (!internalUserId) {
        showAlert('Sesión no válida o expirada. Por favor vuelva a iniciar sesión.', 'danger')
        setIsUploading(false)
        return
      }

      const isReturned = amountTotal === 0
      const finalPaymentStatus = isReturned ? 'returned' : 'paid'

      let finalAmountCash = 0
      let finalAmountTransfer = 0

      if (paymentMethod === 'Cash') {
        finalAmountCash = amountTotal
      } else if (paymentMethod === 'Bank_Transfer') {
        finalAmountTransfer = amountTotal
      } else if (paymentMethod === 'mix') {
        finalAmountCash = Number(amountCash) || 0
        finalAmountTransfer = Number(amountTransfer) || 0
      }

      const invoicePayload = {
        delivery_id: selectedDelivery.delivery_id,
        id_user: internalUserId,
        date_billing: getLocalDateTimeValue(),
        amount_total: amountTotal,
        amount_cash: finalAmountCash,
        amount_transfer: finalAmountTransfer,
        payment_method: paymentMethod,
        payment_receipt_url: receiptUrl,
        payment_status: finalPaymentStatus,
        payment_date: paymentDate || getLocalDateTimeValue(),
        notes:
          paymentNotes.trim() ||
          `Liquidación #${selectedDelivery.delivery_id} - ${
            isReturned ? 'Devolución total de mercancía' : getPaymentMethodLabel(paymentMethod)
          }`,
      }

      const { data: createdInvoice, error: invoiceError } = await supabase
        .from('invoices')
        .insert([invoicePayload])
        .select()
        .single()

      if (invoiceError) {
        const fallbackPayload = { ...invoicePayload }
        delete fallbackPayload.payment_status
        delete fallbackPayload.payment_date
        delete fallbackPayload.notes

        const { data: fallbackInvoice, error: fallbackError } = await supabase
          .from('invoices')
          .insert([fallbackPayload])
          .select()
          .single()

        if (fallbackError) throw fallbackError
        setInvoiceHistory([fallbackInvoice])
      } else {
        setInvoiceHistory([createdInvoice])
      }

      for (const det of deliveryDetails) {
        const detailId = det.detail_id
        const info = settlementData[detailId]
        const sold = Number(info.sold) || 0
        const returned = Number(info.returned) || 0

        await supabase
          .from('delivery_details')
          .update({
            sold_quantity: sold,
            returned_quantity: returned,
          })
          .eq('detail_id', Number(detailId))

        const bag = bags.find((b) => b.bag_id === det.bag_id)
        if (bag) {
          await supabase
            .from('bags')
            .update({
              total_stock: bag.total_stock - sold,
              consigned_stock: bag.consigned_stock - (sold + returned),
              warehouse_stock: bag.warehouse_stock + returned,
            })
            .eq('bag_id', det.bag_id)
        }
      }

      setReopenHistoryOnClose(false)
      setSettleModal(false)
      fetchDeliveries()
      fetchBags()
      showAlert('Liquidación procesada y enviada al Historial con éxito', 'success')
    } catch (error) {
      showAlert(error.message, 'danger')
    } finally {
      setIsUploading(false)
    }
  }

  // GUARDAR GASTO
  const handleSaveExpense = async () => {
    const validationErrors = getValidationErrors(createExpenseSchema, newExpense)
    if (Object.keys(validationErrors).length > 0) {
      setExpenseErrors(validationErrors)
      return
    }

    try {
      const storedUser = JSON.parse(
        sessionStorage.getItem('user') || localStorage.getItem('userInfo') || '{}',
      )
      const internalUserId = storedUser.id_user

      if (!internalUserId) {
        showAlert('Sesión no válida o expirada. Vuelva a iniciar sesión.', 'danger')
        return
      }

      const { error } = await supabase.from('expenses').insert([
        {
          id_user: internalUserId,
          amount: Number(newExpense.amount),
          description: newExpense.description.trim(),
          expense_date: getLocalDateTimeValue(),
        },
      ])

      if (error) throw error

      setExpenseModal(false)
      setNewExpense({ amount: '', description: '' })
      setExpenseErrors({})
      fetchExpenses()
      showAlert('Gasto registrado correctamente', 'success')
    } catch (error) {
      showAlert(error.message, 'danger')
    }
  }

  const getWeeklyDateKeys = () => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const dayOfWeek = today.getDay()
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1
    const monday = new Date(today)
    monday.setDate(today.getDate() - diffToMonday)

    const keys = []
    for (let d = new Date(monday); d <= today; d.setDate(d.getDate() + 1)) {
      keys.push(getLocalDateKey(d))
    }
    return keys
  }

  const downloadReportPDF = (reportType, selectedDate = getMaxDate()) => {
    if (reportType === 'daily' && !selectedDate) {
      showAlert('Selecciona una fecha válida para generar el reporte.', 'warning')
      return
    }

    const doc = new jsPDF({ orientation: 'landscape' })
    const dateKeys = reportType === 'weekly' ? getWeeklyDateKeys() : [selectedDate]
    const statsList = dateKeys.map((dk) => computeDayStats(dk))

    const summaryColumn = [
      'Fecha',
      'Pagadas',
      'Pendientes',
      'Devueltas',
      'Efectivo',
      'Transf.',
      'Ingresos',
      'Gastos',
      'Total Neto',
    ]

    let grandTotalSales = 0
    let grandTotalCash = 0
    let grandTotalTransfer = 0
    let grandTotalExpenses = 0
    let grandNetTotal = 0
    let totalPending = 0
    let totalPaid = 0
    let totalReturned = 0

    const summaryRows = statsList.map((day) => {
      grandTotalSales += day.totalSales
      grandTotalCash += day.totalCash
      grandTotalTransfer += day.totalTransfer
      grandTotalExpenses += day.totalExpenses
      grandNetTotal += day.netBalance
      totalPaid += day.paid
      totalPending += day.pending
      totalReturned += day.returned

      return [
        formatDateFromKey(day.dateKey),
        day.paid.toString(),
        day.pending.toString(),
        day.returned.toString(),
        `$${day.totalCash.toFixed(2)}`,
        `$${day.totalTransfer.toFixed(2)}`,
        `$${day.totalSales.toFixed(2)}`,
        `$${day.totalExpenses.toFixed(2)}`,
        `$${day.netBalance.toFixed(2)}`,
      ]
    })

    doc.setFontSize(16)
    const pdfTitle =
      reportType === 'weekly'
        ? 'Reporte Semanal (Lun - Hoy) de Ventas y Gastos'
        : 'Reporte Diario de Ventas y Gastos'
    doc.text(pdfTitle, 14, 18)

    doc.setFontSize(10)
    doc.setTextColor(100)
    const periodLabel =
      reportType === 'weekly'
        ? `Periodo evaluado: ${formatDateFromKey(dateKeys[0])} al ${formatDateFromKey(
            dateKeys[dateKeys.length - 1],
          )}`
        : `Fecha evaluada: ${formatDateFromKey(selectedDate)}`
    doc.text(periodLabel, 14, 25)

    autoTable(doc, {
      head: [summaryColumn],
      body: summaryRows,
      startY: 31,
      theme: 'grid',
      headStyles: { fillColor: [41, 128, 185], textColor: 255 },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      foot: [
        [
          'Totales',
          totalPaid.toString(),
          totalPending.toString(),
          totalReturned.toString(),
          `$${grandTotalCash.toFixed(2)}`,
          `$${grandTotalTransfer.toFixed(2)}`,
          `$${grandTotalSales.toFixed(2)}`,
          `$${grandTotalExpenses.toFixed(2)}`,
          `$${grandNetTotal.toFixed(2)}`,
        ],
      ],
      footStyles: { fillColor: [52, 73, 94], textColor: 255, fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 2.5 },
    })

    // Detalle completo: pendientes, pagadas y devueltas
    const allReportDeliveries = statsList.flatMap((day) => day.dayDeliveries)
    const detailStartY = (doc.lastAutoTable?.finalY || 50) + 10

    doc.setFontSize(12)
    doc.setTextColor(40)
    doc.text('Detalle de Notas de Entrega (Pendientes, Pagadas y Devueltas)', 14, detailStartY)

    const detailColumns = [
      '# Nota',
      'Fecha / Hora',
      'Local / Cliente',
      'Empleado',
      'Artículos',
      'Estado',
      'Método / Desglose',
      'Total',
    ]

    const detailRows =
      allReportDeliveries.length > 0
        ? allReportDeliveries.map((del) => {
            const latestInvoice = getLatestInvoice(del)
            const statusMeta = getStatusMeta(del)
            const settled = Boolean(latestInvoice)
            const itemsText = getDeliveryItemsList(del, settled).join('\n')
            const totalText = !latestInvoice
              ? '-'
              : latestInvoice.payment_status === 'returned'
              ? '$0.00'
              : `$${(Number(latestInvoice.amount_total) || 0).toFixed(2)}`

            return [
              `#${del.delivery_id}`,
              `${formatDateFromKey(getLocalDateKey(del.date_delivery))}\n${formatTime(
                del.date_delivery,
              )}`,
              getGroupStoreLabel(del.stores),
              `${del.users?.first_name || ''} ${del.users?.last_name || ''}`.trim() || '-',
              itemsText,
              statusMeta.label,
              getPaymentBreakdownText(latestInvoice),
              totalText,
            ]
          })
        : [['-', '-', 'Sin notas registradas en el periodo seleccionado', '-', '-', '-', '-', '-']]

    autoTable(doc, {
      head: [detailColumns],
      body: detailRows,
      startY: detailStartY + 4,
      theme: 'grid',
      headStyles: { fillColor: [52, 73, 94], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 249, 250] },
      styles: { fontSize: 8, cellPadding: 2, valign: 'middle' },
    })

    // Detalle de gastos del periodo (si existen)
    const allReportExpenses = statsList.flatMap((day) => day.dayExpenses)
    if (allReportExpenses.length > 0) {
      let expensesStartY = (doc.lastAutoTable?.finalY || 100) + 10
      if (expensesStartY > 175) {
        doc.addPage()
        expensesStartY = 18
      }

      doc.setFontSize(12)
      doc.setTextColor(40)
      doc.text('Detalle de Gastos Operativos', 14, expensesStartY)

      autoTable(doc, {
        head: [['Fecha / Hora', 'Registrado por', 'Descripción', 'Monto']],
        body: allReportExpenses.map((exp) => [
          `${formatDateFromKey(getLocalDateKey(exp.expense_date))} ${formatTime(exp.expense_date)}`,
          `${exp.users?.first_name || ''} ${exp.users?.last_name || ''}`.trim() || '-',
          exp.description || '-',
          `$${(Number(exp.amount) || 0).toFixed(2)}`,
        ]),
        startY: expensesStartY + 4,
        theme: 'grid',
        headStyles: { fillColor: [183, 149, 11], textColor: 255 },
        styles: { fontSize: 8, cellPadding: 2 },
      })
    }

    const fileName =
      reportType === 'weekly'
        ? 'Reporte_Semanal_Ventas.pdf'
        : `Reporte_Diario_${selectedDate}.pdf`
    doc.save(fileName)
  }

  return (
    <div className="p-3">
      <CTabs activeItem={activeTab} onActiveItemChange={(idx) => setActiveTab(idx)}>
        <CTabList variant="underline" className="mb-3">
          <CTab item={1} onClick={() => setActiveTab(1)}>
            Notas de Entrega / Ventas
          </CTab>
          <CTab item={2} onClick={() => setActiveTab(2)}>
            Gastos Operativos
          </CTab>
        </CTabList>
        <CTabContent>
          {/* TAB 1: NOTAS DE ENTREGA PENDIENTES */}
          <CTabPanel item={1} className={activeTab === 1 ? 'd-block' : 'd-none'}>
            <div className="d-flex justify-content-between mb-3 flex-wrap gap-2">
              <div className="d-flex gap-2 align-items-center flex-wrap">
                <CFormInput
                  type="search"
                  aria-label="Buscar notas por cliente o local"
                  placeholder="Buscar cliente o local..."
                  value={pendingClientSearch}
                  onChange={(event) => {
                    setPendingClientSearch(event.target.value)
                    setDeliveryPage(1)
                  }}
                  style={{ width: 'min(280px, 100%)' }}
                />
                <CButton
                  color="info"
                  className="text-white shadow-sm text-nowrap"
                  onClick={() => {
                    if (!dailyReportDate) setDailyReportDate(getMaxDate())
                    setDailyReportModal(true)
                  }}
                >
                  <CIcon icon={cilCloudDownload} className="me-1" />
                  Reporte Diario
                </CButton>

                <CButton
                  color="dark"
                  variant="outline"
                  className="shadow-sm text-nowrap"
                  onClick={() => setHistoryModal(true)}
                >
                  <CIcon icon={cilHistory} className="me-1" />
                  Historial
                </CButton>

                <CButton
                  color="success"
                  className="text-white shadow-sm text-nowrap"
                  onClick={() => downloadReportPDF('weekly')}
                >
                  <CIcon icon={cilCloudDownload} className="me-1" />
                  Reporte Semanal
                </CButton>
              </div>
              <CButton
                color="primary"
                onClick={() => setAddDeliveryModal(true)}
                className="shadow-sm text-nowrap"
              >
                <CIcon icon={cilPlus} className="me-1" /> Nuevo Pedido
              </CButton>
            </div>

            <CCard className="shadow-sm border-0">
              <CCardBody>
                <CTable hover responsive align="middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell>Local / Cliente</CTableHeaderCell>
                      <CTableHeaderCell>Empleado</CTableHeaderCell>
                      <CTableHeaderCell>Fecha Entrega</CTableHeaderCell>
                      <CTableHeaderCell>Acciones</CTableHeaderCell>
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {paginatedPendingGroups.length === 0 ? (
                      <CTableRow>
                        <CTableDataCell colSpan={4} className="text-center text-muted py-4">
                          No hay notas de entrega pendientes por cobrar.
                        </CTableDataCell>
                      </CTableRow>
                    ) : (
                      paginatedPendingGroups.map((group) => {
                        const isMultiple = group.deliveries.length > 1
                        const isExpanded = Boolean(expandedPendingGroups[group.groupKey])
                        const singleDelivery = group.deliveries[0]

                        return (
                          <Fragment key={group.groupKey}>
                            <CTableRow>
                              <CTableDataCell>
                                <div className="d-flex align-items-center gap-2 flex-wrap">
                                  <strong>{getGroupStoreLabel(group.store)}</strong>
                                  {isMultiple && (
                                    <CBadge color="info" className="text-white">
                                      {group.deliveries.length} pedidos
                                    </CBadge>
                                  )}
                                </div>
                                {!isMultiple && (
                                  <div className="small text-muted mt-1">
                                    #{singleDelivery.delivery_id} ·{' '}
                                    {getDeliveryItemsList(singleDelivery).join(', ')}
                                  </div>
                                )}
                              </CTableDataCell>
                              <CTableDataCell>
                                {getGroupEmployeeLabel(group.deliveries)}
                              </CTableDataCell>
                              <CTableDataCell>{formatDateFromKey(group.dateKey)}</CTableDataCell>
                              <CTableDataCell>
                                <div className="d-flex flex-column align-items-start gap-2">
                                  <CBadge color="warning">
                                    {isMultiple
                                      ? `Pendiente (${group.deliveries.length})`
                                      : 'Pendiente'}
                                  </CBadge>
                                  {isMultiple ? (
                                    <CButton
                                      color="primary"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => togglePendingGroup(group.groupKey)}
                                    >
                                      <CIcon
                                        icon={isExpanded ? cilChevronTop : cilChevronBottom}
                                        className="me-1"
                                      />
                                      {isExpanded
                                        ? 'Ocultar pedidos'
                                        : `Ver pedidos (${group.deliveries.length})`}
                                    </CButton>
                                  ) : (
                                    <CButton
                                      color="success"
                                      size="sm"
                                      className="text-white"
                                      onClick={() => openSettleModal(singleDelivery)}
                                    >
                                      <CIcon icon={cilCheckCircle} className="me-1" /> Liquidar /
                                      Cobrar
                                    </CButton>
                                  )}
                                </div>
                              </CTableDataCell>
                            </CTableRow>

                            {isMultiple && isExpanded && (
                              <CTableRow style={{ backgroundColor: '#f8f9fa' }}>
                                <CTableDataCell colSpan={4} className="p-3">
                                  <div className="border rounded bg-white p-2">
                                    <CTable small hover responsive align="middle" className="mb-0">
                                      <CTableHead>
                                        <CTableRow>
                                          <CTableHeaderCell># Nota</CTableHeaderCell>
                                          <CTableHeaderCell>Hora</CTableHeaderCell>
                                          <CTableHeaderCell>Empleado</CTableHeaderCell>
                                          <CTableHeaderCell>Artículos pedidos</CTableHeaderCell>
                                          <CTableHeaderCell>Acción</CTableHeaderCell>
                                        </CTableRow>
                                      </CTableHead>
                                      <CTableBody>
                                        {group.deliveries.map((del) => (
                                          <CTableRow key={del.delivery_id}>
                                            <CTableDataCell className="fw-semibold">
                                              #{del.delivery_id}
                                            </CTableDataCell>
                                            <CTableDataCell>
                                              {formatTime(del.date_delivery)}
                                            </CTableDataCell>
                                            <CTableDataCell>
                                              {del.users?.first_name} {del.users?.last_name}
                                            </CTableDataCell>
                                            <CTableDataCell>
                                              {getDeliveryItemsList(del).map((line, idx) => (
                                                <div key={idx} className="small">
                                                  {line}
                                                </div>
                                              ))}
                                            </CTableDataCell>
                                            <CTableDataCell>
                                              <CButton
                                                color="success"
                                                size="sm"
                                                className="text-white text-nowrap"
                                                onClick={() => openSettleModal(del)}
                                              >
                                                <CIcon icon={cilCheckCircle} className="me-1" />{' '}
                                                Liquidar / Cobrar
                                              </CButton>
                                            </CTableDataCell>
                                          </CTableRow>
                                        ))}
                                      </CTableBody>
                                    </CTable>
                                  </div>
                                </CTableDataCell>
                              </CTableRow>
                            )}
                          </Fragment>
                        )
                      })
                    )}
                  </CTableBody>
                </CTable>

                <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
                  <small className="text-muted">
                    Mostrando {paginatedPendingGroups.length} de {groupedPendingDeliveries.length}{' '}
                    registros ({pendingDeliveries.length} notas pendientes)
                  </small>
                  <div className="d-flex gap-2">
                    <CButton
                      size="sm"
                      color="secondary"
                      variant="outline"
                      onClick={() => setDeliveryPage((page) => Math.max(1, page - 1))}
                      disabled={deliveryPage === 1}
                    >
                      Anterior
                    </CButton>
                    {Array.from({ length: deliveryTotalPages }, (_, index) => index + 1).map(
                      (page) => (
                        <CButton
                          key={page}
                          size="sm"
                          color={page === deliveryPage ? 'primary' : 'light'}
                          onClick={() => setDeliveryPage(page)}
                        >
                          {page}
                        </CButton>
                      ),
                    )}
                    <CButton
                      size="sm"
                      color="secondary"
                      variant="outline"
                      onClick={() =>
                        setDeliveryPage((page) => Math.min(deliveryTotalPages, page + 1))
                      }
                      disabled={deliveryPage === deliveryTotalPages}
                    >
                      Siguiente
                    </CButton>
                  </div>
                </div>
              </CCardBody>
            </CCard>
          </CTabPanel>

          {/* TAB 2: GASTOS */}
          <CTabPanel item={2} className={activeTab === 2 ? 'd-block' : 'd-none'}>
            <div className="d-flex justify-content-end mb-3">
              <CButton
                color="warning"
                className="text-white shadow-sm"
                onClick={() => setExpenseModal(true)}
              >
                <CIcon icon={cilMoney} className="me-1" /> Registrar Gasto
              </CButton>
            </div>

            <CCard className="shadow-sm border-0">
              <CCardBody>
                <CTable striped hover responsive align="middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell>Registrado por</CTableHeaderCell>
                      <CTableHeaderCell>Monto</CTableHeaderCell>
                      <CTableHeaderCell>Detalle</CTableHeaderCell>
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {paginatedExpenses.map((exp) => (
                      <CTableRow key={exp.expense_id}>
                        <CTableDataCell>
                          {exp.users?.first_name} {exp.users?.last_name}
                        </CTableDataCell>
                        <CTableDataCell className="fw-bold text-danger">
                          ${exp.amount}
                        </CTableDataCell>
                        <CTableDataCell>
                          <CButton
                            color="info"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedExpense(exp)
                              setViewModal(true)
                            }}
                          >
                            <CIcon icon={cilInfo} className="me-1" /> Ver descripción
                          </CButton>
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>

                <div className="d-flex justify-content-between align-items-center mt-3">
                  <small className="text-muted">
                    Mostrando {paginatedExpenses.length} de {expenses.length} gastos
                  </small>
                  <div className="d-flex gap-2">
                    <CButton
                      size="sm"
                      color="secondary"
                      variant="outline"
                      onClick={() => setExpensePage((page) => Math.max(1, page - 1))}
                      disabled={expensePage === 1}
                    >
                      Anterior
                    </CButton>
                    {Array.from({ length: expenseTotalPages }, (_, index) => index + 1).map(
                      (page) => (
                        <CButton
                          key={page}
                          size="sm"
                          color={page === expensePage ? 'primary' : 'light'}
                          onClick={() => setExpensePage(page)}
                        >
                          {page}
                        </CButton>
                      ),
                    )}
                    <CButton
                      size="sm"
                      color="secondary"
                      variant="outline"
                      onClick={() =>
                        setExpensePage((page) => Math.min(expenseTotalPages, page + 1))
                      }
                      disabled={expensePage === expenseTotalPages}
                    >
                      Siguiente
                    </CButton>
                  </div>
                </div>
              </CCardBody>
            </CCard>
          </CTabPanel>
        </CTabContent>
      </CTabs>

      {/* --- MODAL HISTORIAL (VENTAS COBRADAS Y DEVUELTAS) --- */}
      <CModal
        visible={historyModal}
        backdrop="static"
        keyboard={false}
        size="xl"
        scrollable
        onClose={() => setHistoryModal(false)}
      >
        <CModalHeader onClose={() => setHistoryModal(false)}>
          <CModalTitle>Historial de Ventas Liquidadas</CModalTitle>
        </CModalHeader>
        <CModalBody>
          <div className="d-flex gap-2 flex-wrap align-items-end mb-3">
            <div style={{ minWidth: '240px', flex: '1 1 240px' }}>
              <CFormInput
                type="text"
                label="Buscar"
                placeholder="Código cliente, local, empleado o # nota..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </div>
            <div style={{ width: '180px' }}>
              <CFormInput
                type="date"
                label="Fecha de entrega"
                value={historyDateFilter}
                max={getMaxDate()}
                onChange={(e) => setHistoryDateFilter(e.target.value)}
              />
            </div>
            {(historySearch || historyDateFilter) && (
              <CButton
                color="secondary"
                variant="outline"
                onClick={() => {
                  setHistorySearch('')
                  setHistoryDateFilter('')
                }}
              >
                Limpiar
              </CButton>
            )}
          </div>

          <CTable hover responsive align="middle">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Local / Cliente</CTableHeaderCell>
                <CTableHeaderCell>Empleado</CTableHeaderCell>
                <CTableHeaderCell>Fecha Entrega</CTableHeaderCell>
                <CTableHeaderCell>Resumen</CTableHeaderCell>
                <CTableHeaderCell>Acciones</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {paginatedHistoryGroups.length === 0 ? (
                <CTableRow>
                  <CTableDataCell colSpan={5} className="text-center text-muted py-4">
                    No hay notas liquidadas que coincidan con el filtro.
                  </CTableDataCell>
                </CTableRow>
              ) : (
                paginatedHistoryGroups.map((group) => {
                  const isMultiple = group.deliveries.length > 1
                  const isExpanded = Boolean(expandedHistoryGroups[group.groupKey])
                  const singleDelivery = group.deliveries[0]
                  const singleInvoice = getLatestInvoice(singleDelivery)
                  const singleStatus = getStatusMeta(singleDelivery)

                  const groupTotal = group.deliveries.reduce((sum, del) => {
                    const inv = getLatestInvoice(del)
                    return sum + (inv && inv.payment_status !== 'returned' ? Number(inv.amount_total) || 0 : 0)
                  }, 0)

                  const groupPaidCount = group.deliveries.filter(
                    (del) => getStatusMeta(del).status === 'paid',
                  ).length
                  const groupReturnedCount = group.deliveries.length - groupPaidCount

                  return (
                    <Fragment key={group.groupKey}>
                      <CTableRow>
                        <CTableDataCell>
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <strong>{getGroupStoreLabel(group.store)}</strong>
                            {isMultiple && (
                              <CBadge color="secondary">{group.deliveries.length} pedidos</CBadge>
                            )}
                          </div>
                          {!isMultiple && (
                            <div className="small text-muted mt-1">
                              #{singleDelivery.delivery_id} ·{' '}
                              {getDeliveryItemsList(singleDelivery, true).join(' | ')}
                            </div>
                          )}
                        </CTableDataCell>
                        <CTableDataCell>{getGroupEmployeeLabel(group.deliveries)}</CTableDataCell>
                        <CTableDataCell>{formatDateFromKey(group.dateKey)}</CTableDataCell>
                        <CTableDataCell>
                          {isMultiple ? (
                            <div className="small">
                              <div className="fw-bold">Total: ${groupTotal.toFixed(2)}</div>
                              <div className="text-muted">
                                {groupPaidCount > 0 && `${groupPaidCount} pagada(s)`}
                                {groupPaidCount > 0 && groupReturnedCount > 0 && ' · '}
                                {groupReturnedCount > 0 && `${groupReturnedCount} devuelta(s)`}
                              </div>
                            </div>
                          ) : (
                            <div className="small">
                              <div className="fw-bold">
                                ${singleInvoice?.payment_status === 'returned'
                                  ? '0.00'
                                  : (Number(singleInvoice?.amount_total) || 0).toFixed(2)}
                              </div>
                              <div className="text-muted">
                                {getPaymentBreakdownText(singleInvoice)}
                              </div>
                            </div>
                          )}
                        </CTableDataCell>
                        <CTableDataCell>
                          <div className="d-flex flex-column align-items-start gap-2">
                            {isMultiple ? (
                              <>
                                <div className="d-flex gap-1 flex-wrap">
                                  {groupPaidCount > 0 && (
                                    <CBadge color="success">Pagado ({groupPaidCount})</CBadge>
                                  )}
                                  {groupReturnedCount > 0 && (
                                    <CBadge color="dark">Devuelto ({groupReturnedCount})</CBadge>
                                  )}
                                </div>
                                <CButton
                                  color="info"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => toggleHistoryGroup(group.groupKey)}
                                >
                                  <CIcon
                                    icon={isExpanded ? cilChevronTop : cilChevronBottom}
                                    className="me-1"
                                  />
                                  {isExpanded
                                    ? 'Ocultar pedidos'
                                    : `Ver pedidos (${group.deliveries.length})`}
                                </CButton>
                              </>
                            ) : (
                              <>
                                <CBadge color={singleStatus.color}>{singleStatus.label}</CBadge>
                                <CButton
                                  color="info"
                                  size="sm"
                                  className="text-white"
                                  onClick={() => openSettleModal(singleDelivery, true)}
                                >
                                  <CIcon icon={cilCheckCircle} className="me-1" /> Ver historial
                                </CButton>
                              </>
                            )}
                          </div>
                        </CTableDataCell>
                      </CTableRow>

                      {isMultiple && isExpanded && (
                        <CTableRow style={{ backgroundColor: '#f8f9fa' }}>
                          <CTableDataCell colSpan={5} className="p-3">
                            <div className="border rounded bg-white p-2">
                              <CTable small hover responsive align="middle" className="mb-0">
                                <CTableHead>
                                  <CTableRow>
                                    <CTableHeaderCell># Nota</CTableHeaderCell>
                                    <CTableHeaderCell>Hora</CTableHeaderCell>
                                    <CTableHeaderCell>Artículos</CTableHeaderCell>
                                    <CTableHeaderCell>Estado / Pago</CTableHeaderCell>
                                    <CTableHeaderCell>Total</CTableHeaderCell>
                                    <CTableHeaderCell>Acción</CTableHeaderCell>
                                  </CTableRow>
                                </CTableHead>
                                <CTableBody>
                                  {group.deliveries.map((del) => {
                                    const inv = getLatestInvoice(del)
                                    const statusMeta = getStatusMeta(del)

                                    return (
                                      <CTableRow key={del.delivery_id}>
                                        <CTableDataCell className="fw-semibold">
                                          #{del.delivery_id}
                                        </CTableDataCell>
                                        <CTableDataCell>
                                          {formatTime(del.date_delivery)}
                                        </CTableDataCell>
                                        <CTableDataCell>
                                          {getDeliveryItemsList(del, true).map((line, idx) => (
                                            <div key={idx} className="small">
                                              {line}
                                            </div>
                                          ))}
                                        </CTableDataCell>
                                        <CTableDataCell>
                                          <CBadge color={statusMeta.color} className="me-1">
                                            {statusMeta.label}
                                          </CBadge>
                                          <div className="small text-muted mt-1">
                                            {getPaymentBreakdownText(inv)}
                                          </div>
                                        </CTableDataCell>
                                        <CTableDataCell className="fw-semibold">
                                          $
                                          {inv?.payment_status === 'returned'
                                            ? '0.00'
                                            : (Number(inv?.amount_total) || 0).toFixed(2)}
                                        </CTableDataCell>
                                        <CTableDataCell>
                                          <CButton
                                            color="info"
                                            size="sm"
                                            className="text-white text-nowrap"
                                            onClick={() => openSettleModal(del, true)}
                                          >
                                            <CIcon icon={cilCheckCircle} className="me-1" /> Ver
                                            historial
                                          </CButton>
                                        </CTableDataCell>
                                      </CTableRow>
                                    )
                                  })}
                                </CTableBody>
                              </CTable>
                            </div>
                          </CTableDataCell>
                        </CTableRow>
                      )}
                    </Fragment>
                  )
                })
              )}
            </CTableBody>
          </CTable>

          <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
            <small className="text-muted">
              Mostrando {paginatedHistoryGroups.length} de {groupedHistoryDeliveries.length}{' '}
              registros ({filteredSettledDeliveries.length} notas liquidadas)
            </small>
            <div className="d-flex gap-2">
              <CButton
                size="sm"
                color="secondary"
                variant="outline"
                onClick={() => setHistoryPage((page) => Math.max(1, page - 1))}
                disabled={historyPage === 1}
              >
                Anterior
              </CButton>
              {Array.from({ length: historyTotalPages }, (_, index) => index + 1).map((page) => (
                <CButton
                  key={page}
                  size="sm"
                  color={page === historyPage ? 'primary' : 'light'}
                  onClick={() => setHistoryPage(page)}
                >
                  {page}
                </CButton>
              ))}
              <CButton
                size="sm"
                color="secondary"
                variant="outline"
                onClick={() => setHistoryPage((page) => Math.min(historyTotalPages, page + 1))}
                disabled={historyPage === historyTotalPages}
              >
                Siguiente
              </CButton>
            </div>
          </div>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" onClick={() => setHistoryModal(false)}>
            Cerrar
          </CButton>
        </CModalFooter>
      </CModal>

      {/* --- MODAL REPORTE DIARIO (CON FILTRO DE FECHA Y TODAS LAS VENTAS) --- */}
      <CModal
        visible={dailyReportModal}
        backdrop="static"
        keyboard={false}
        size="xl"
        scrollable
        onClose={() => setDailyReportModal(false)}
      >
        <CModalHeader onClose={() => setDailyReportModal(false)}>
          <CModalTitle>Reporte Diario de Ventas y Gastos</CModalTitle>
        </CModalHeader>
        <CModalBody>
          <div className="d-flex justify-content-between align-items-end flex-wrap gap-2 mb-3">
            <div className="d-flex align-items-end gap-2 flex-wrap">
              <div style={{ width: '190px' }}>
                <CFormInput
                  type="date"
                  label="Fecha del reporte"
                  value={dailyReportDate}
                  max={getMaxDate()}
                  onChange={(e) => setDailyReportDate(e.target.value)}
                />
              </div>
              <CButton
                color="secondary"
                variant="outline"
                onClick={() => setDailyReportDate(getMaxDate())}
              >
                Hoy
              </CButton>
              <CButton
                color="secondary"
                variant="outline"
                onClick={() => setDailyReportDate(getDateKeyWithOffset(-1))}
              >
                Ayer
              </CButton>
            </div>

            <CButton
              color="info"
              className="text-white"
              disabled={!dailyReportDate}
              onClick={() => downloadReportPDF('daily', dailyReportDate)}
            >
              <CIcon icon={cilCloudDownload} className="me-1" />
              Descargar PDF
            </CButton>
          </div>

          {/* Resumen rápido del día */}
          <div className="row g-2 mb-3">
            <div className="col-6 col-md-2">
              <div className="border rounded p-2 text-center bg-light">
                <div className="small text-muted">Pagadas</div>
                <div className="fw-bold text-success fs-5">{dailyReportStats.paid}</div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="border rounded p-2 text-center bg-light">
                <div className="small text-muted">Pendientes</div>
                <div className="fw-bold text-warning fs-5">{dailyReportStats.pending}</div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="border rounded p-2 text-center bg-light">
                <div className="small text-muted">Devueltas</div>
                <div className="fw-bold text-dark fs-5">{dailyReportStats.returned}</div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="border rounded p-2 text-center bg-light">
                <div className="small text-muted">Ingresos</div>
                <div className="fw-bold text-primary fs-6">
                  ${dailyReportStats.totalSales.toFixed(2)}
                </div>
                <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                  Efec: ${dailyReportStats.totalCash.toFixed(2)} | Transf: $
                  {dailyReportStats.totalTransfer.toFixed(2)}
                </div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="border rounded p-2 text-center bg-light">
                <div className="small text-muted">Gastos</div>
                <div className="fw-bold text-danger fs-5">
                  ${dailyReportStats.totalExpenses.toFixed(2)}
                </div>
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="border rounded p-2 text-center bg-light">
                <div className="small text-muted">Total Neto</div>
                <div className="fw-bold fs-5">${dailyReportStats.netBalance.toFixed(2)}</div>
              </div>
            </div>
          </div>

          <h6 className="fw-bold mb-2">
            Notas de entrega del {formatDateFromKey(dailyReportDate)} (todas)
          </h6>
          <CTable bordered hover responsive align="middle" className="mb-3">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell># Nota</CTableHeaderCell>
                <CTableHeaderCell>Hora</CTableHeaderCell>
                <CTableHeaderCell>Local / Cliente</CTableHeaderCell>
                <CTableHeaderCell>Empleado</CTableHeaderCell>
                <CTableHeaderCell>Artículos</CTableHeaderCell>
                <CTableHeaderCell>Estado</CTableHeaderCell>
                <CTableHeaderCell>Método / Desglose</CTableHeaderCell>
                <CTableHeaderCell>Total</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {dailyReportStats.dayDeliveries.length === 0 ? (
                <CTableRow>
                  <CTableDataCell colSpan={8} className="text-center text-muted py-3">
                    No se registraron notas de entrega en esta fecha.
                  </CTableDataCell>
                </CTableRow>
              ) : (
                dailyReportStats.dayDeliveries.map((del) => {
                  const inv = getLatestInvoice(del)
                  const statusMeta = getStatusMeta(del)
                  const settled = Boolean(inv)

                  return (
                    <CTableRow key={del.delivery_id}>
                      <CTableDataCell className="fw-semibold">#{del.delivery_id}</CTableDataCell>
                      <CTableDataCell>{formatTime(del.date_delivery)}</CTableDataCell>
                      <CTableDataCell>{getGroupStoreLabel(del.stores)}</CTableDataCell>
                      <CTableDataCell>
                        {del.users?.first_name} {del.users?.last_name}
                      </CTableDataCell>
                      <CTableDataCell>
                        {getDeliveryItemsList(del, settled).map((line, idx) => (
                          <div key={idx} className="small">
                            {line}
                          </div>
                        ))}
                      </CTableDataCell>
                      <CTableDataCell>
                        <CBadge color={statusMeta.color}>{statusMeta.label}</CBadge>
                      </CTableDataCell>
                      <CTableDataCell className="small">
                        {getPaymentBreakdownText(inv)}
                      </CTableDataCell>
                      <CTableDataCell className="fw-semibold">
                        {!inv
                          ? '-'
                          : inv.payment_status === 'returned'
                          ? '$0.00'
                          : `$${(Number(inv.amount_total) || 0).toFixed(2)}`}
                      </CTableDataCell>
                    </CTableRow>
                  )
                })
              )}
            </CTableBody>
          </CTable>

          <h6 className="fw-bold mb-2">Gastos del {formatDateFromKey(dailyReportDate)}</h6>
          <CTable bordered hover responsive align="middle" className="mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Hora</CTableHeaderCell>
                <CTableHeaderCell>Registrado por</CTableHeaderCell>
                <CTableHeaderCell>Descripción</CTableHeaderCell>
                <CTableHeaderCell>Monto</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {dailyReportStats.dayExpenses.length === 0 ? (
                <CTableRow>
                  <CTableDataCell colSpan={4} className="text-center text-muted py-3">
                    No se registraron gastos en esta fecha.
                  </CTableDataCell>
                </CTableRow>
              ) : (
                dailyReportStats.dayExpenses.map((exp) => (
                  <CTableRow key={exp.expense_id}>
                    <CTableDataCell>{formatTime(exp.expense_date)}</CTableDataCell>
                    <CTableDataCell>
                      {exp.users?.first_name} {exp.users?.last_name}
                    </CTableDataCell>
                    <CTableDataCell>{exp.description}</CTableDataCell>
                    <CTableDataCell className="fw-bold text-danger">
                      ${(Number(exp.amount) || 0).toFixed(2)}
                    </CTableDataCell>
                  </CTableRow>
                ))
              )}
            </CTableBody>
          </CTable>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" onClick={() => setDailyReportModal(false)}>
            Cerrar
          </CButton>
        </CModalFooter>
      </CModal>

      {/* --- MODAL CREAR NOTA DE ENTREGA --- */}
      <CModal
        visible={addDeliveryModal}
        backdrop="static"
        keyboard={false}
        onClose={() => {
          setAddDeliveryModal(false)
          setSearchClientCode('')
          setNewDeliveryStore('')
          setFoundStore(null)
          setDeliveryItems([])
          setDeliveryErrors({})
          setBagSearchTerm('')
          setActiveBagSearchIndex(null)
        }}
        size="lg"
      >
        <CModalHeader
          onClose={() => {
            setAddDeliveryModal(false)
            setSearchClientCode('')
            setNewDeliveryStore('')
            setFoundStore(null)
            setDeliveryItems([])
            setDeliveryErrors({})
            setBagSearchTerm('')
            setActiveBagSearchIndex(null)
          }}
        >
          <CModalTitle>Crear Nota de Entrega (Consignación)</CModalTitle>
        </CModalHeader>
        <CModalBody>
          <CForm>
            <div className="mb-4 position-relative">
              <CFormInput
                type="text"
                label="Código de Cliente"
                placeholder="Ej: Barinas-36"
                value={searchClientCode}
                invalid={Boolean(deliveryErrors.id_store)}
                onChange={(e) => {
                  setSearchClientCode(e.target.value)
                  setNewDeliveryStore('')
                  setFoundStore(null)
                  if (deliveryErrors.id_store) setDeliveryErrors({ ...deliveryErrors, id_store: '' })
                }}
              />
              {deliveryErrors.id_store && (
                <div className="text-danger small mt-1">{deliveryErrors.id_store}</div>
              )}

              {searchClientCode && !newDeliveryStore && (
                <CListGroup
                  className="position-absolute w-100 shadow-sm"
                  style={{ zIndex: 1000, maxHeight: '200px', overflowY: 'auto' }}
                >
                  {stores
                    .filter((st) =>
                      st.code_customer?.toLowerCase().includes(searchClientCode.toLowerCase()),
                    )
                    .map((st) => (
                      <CListGroupItem
                        component="button"
                        type="button"
                        key={st.id_store}
                        onClick={() => {
                          setSearchClientCode(st.code_customer)
                          setNewDeliveryStore(st.id_store)
                          setFoundStore(st)
                          setDeliveryErrors({ ...deliveryErrors, id_store: '' })
                        }}
                      >
                        <strong>{st.code_customer}</strong> - Local {st.number_store}
                      </CListGroupItem>
                    ))}
                  {stores.filter((st) =>
                    st.code_customer?.toLowerCase().includes(searchClientCode.toLowerCase()),
                  ).length === 0 && (
                    <CListGroupItem>No se encontraron clientes con ese código</CListGroupItem>
                  )}
                </CListGroup>
              )}

              {newDeliveryStore && foundStore && (
                <div className="text-success mt-1 small">
                  <CIcon icon={cilCheckCircle} className="me-1" />
                  Cliente seleccionado: {foundStore.code_customer} (Local {foundStore.number_store})
                </div>
              )}
            </div>

            <div className="mb-4 p-3 bg-light border rounded">
              <CFormInput
                type="text"
                label="Escanear Código de Barras"
                placeholder="Pase el lector por el código..."
                value={barcodeInput}
                onChange={(e) => {
                  setBarcodeInput(e.target.value)
                  barcodeBufferRef.current = e.target.value
                }}
              />
              <small className="text-muted">
                El artículo se agregará automáticamente al escanear.
              </small>
            </div>

            <h6 className="fw-bold">Artículos a entregar</h6>
            {deliveryErrors.items && (
              <div className="text-danger small mb-2">{deliveryErrors.items}</div>
            )}

            {deliveryItems.map((item, index) => (
              <div key={index} className="mb-2">
                <div className="d-flex gap-2 align-items-end">
                  <div className="w-100 position-relative">
                    <CFormInput
                      type="text"
                      label="Bolso"
                      placeholder="Buscar bolso por nombre..."
                      value={
                        activeBagSearchIndex === index
                          ? bagSearchTerm
                          : bags.find((bag) => String(bag.bag_id) === String(item.bag_id))
                              ?.model_name || ''
                      }
                      invalid={Boolean(deliveryErrors[`items.${index}.bag_id`])}
                      onFocus={() => {
                        setBagSearchTerm('')
                        setActiveBagSearchIndex(index)
                      }}
                      onBlur={() => setActiveBagSearchIndex(null)}
                      onChange={(e) => {
                        setBagSearchTerm(e.target.value)
                        setActiveBagSearchIndex(index)
                        handleItemChange(index, 'bag_id', '')
                      }}
                    />
                    {activeBagSearchIndex === index && (
                      <CListGroup
                        className="position-absolute w-100 shadow-sm"
                        style={{
                          top: '100%',
                          zIndex: 1000,
                          maxHeight: '200px',
                          overflowY: 'auto',
                        }}
                      >
                        {filteredBags.map((bag) => (
                          <CListGroupItem
                            component="button"
                            type="button"
                            key={bag.bag_id}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              handleItemChange(index, 'bag_id', bag.bag_id)
                              setBagSearchTerm('')
                              setActiveBagSearchIndex(null)
                              if (deliveryErrors[`items.${index}.bag_id`]) {
                                setDeliveryErrors({
                                  ...deliveryErrors,
                                  [`items.${index}.bag_id`]: '',
                                })
                              }
                            }}
                          >
                            {bag.model_name} (Almacén: {bag.warehouse_stock})
                          </CListGroupItem>
                        ))}
                        {filteredBags.length === 0 && (
                          <CListGroupItem>No se encontraron bolsos con ese nombre</CListGroupItem>
                        )}
                      </CListGroup>
                    )}
                  </div>
                  <div className="w-100">
                    <CFormInput
                      type="number"
                      min="1"
                      step="1"
                      label="Cantidad"
                      value={item.quantity}
                      invalid={Boolean(deliveryErrors[`items.${index}.quantity`])}
                      onChange={(e) => {
                        handleItemChange(index, 'quantity', e.target.value)
                        if (deliveryErrors[`items.${index}.quantity`]) {
                          setDeliveryErrors({ ...deliveryErrors, [`items.${index}.quantity`]: '' })
                        }
                      }}
                    />
                  </div>
                  <CButton color="danger" size="sm" onClick={() => handleRemoveItem(index)}>
                    <CIcon icon={cilTrash} className="text-white" />
                  </CButton>
                </div>
                {deliveryErrors[`items.${index}.bag_id`] && (
                  <div className="text-danger small">{deliveryErrors[`items.${index}.bag_id`]}</div>
                )}
                {deliveryErrors[`items.${index}.quantity`] && (
                  <div className="text-danger small">
                    {deliveryErrors[`items.${index}.quantity`]}
                  </div>
                )}
              </div>
            ))}
            <CButton
              color="dark"
              size="sm"
              onClick={handleAddItemToDelivery}
              className="mt-2 text-white"
            >
              + Agregar otro artículo
            </CButton>
          </CForm>
        </CModalBody>
        <CModalFooter>
          <CButton color="primary" onClick={handleCreateDeliveryNote} disabled={isUploading}>
            {isUploading ? 'Procesando...' : 'Guardar Pedido'}
          </CButton>
          <CButton
            color="secondary"
            onClick={() => {
              setAddDeliveryModal(false)
              setSearchClientCode('')
              setNewDeliveryStore('')
              setFoundStore(null)
              setDeliveryItems([])
              setDeliveryErrors({})
              setBagSearchTerm('')
              setActiveBagSearchIndex(null)
            }}
          >
            Cancelar
          </CButton>
        </CModalFooter>
      </CModal>

      {/* --- MODAL LIQUIDACIÓN / VER HISTORIAL --- */}
      <CModal
        visible={settleModal}
        backdrop="static"
        keyboard={false}
        onClose={closeSettleModal}
        size="lg"
      >
        <CModalHeader onClose={closeSettleModal} className="bg-success text-white">
          <CModalTitle>
            {invoiceHistory.length > 0 ? 'Historial de Liquidación' : 'Liquidar Nota de Entrega'}
          </CModalTitle>
        </CModalHeader>
        <CModalBody>
          {selectedDelivery && (
            <div>
              <p className="text-muted">
                {invoiceHistory.length > 0
                  ? `Consultando historial de la entrega #${selectedDelivery.delivery_id}`
                  : `Procesando liquidación para entrega #${selectedDelivery.delivery_id}`}
              </p>

              {invoiceHistory.length > 0 && (
                <div className="mb-4 border rounded p-3 bg-light">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h6 className="fw-bold mb-0">Historial de facturación</h6>
                    <CBadge
                      color={invoiceHistory[0].payment_status === 'returned' ? 'dark' : 'success'}
                    >
                      {invoiceHistory[0].payment_status === 'returned' ? 'Devuelta' : 'Pagada'}
                    </CBadge>
                  </div>
                  {invoiceHistory.map((invoice) => (
                    <div key={invoice.id_invoices} className="border rounded p-2 mb-2 bg-white">
                      <div className="d-flex justify-content-between align-items-center">
                        <strong>Factura #{invoice.id_invoices}</strong>
                        <CBadge
                          color={
                            invoice.payment_status === 'paid'
                              ? 'success'
                              : invoice.payment_status === 'partial'
                              ? 'warning'
                              : invoice.payment_status === 'returned'
                              ? 'dark'
                              : 'secondary'
                          }
                        >
                          {invoice.payment_status === 'returned'
                            ? 'Devuelto'
                            : invoice.payment_status || 'paid'}
                        </CBadge>
                      </div>
                      <div className="small text-muted mt-1">
                        <div>Total: ${invoice.amount_total}</div>

                        {Number(invoice.amount_cash) > 0 || Number(invoice.amount_transfer) > 0 ? (
                          <>
                            {Number(invoice.amount_cash) > 0 && (
                              <div>Efectivo: ${invoice.amount_cash}</div>
                            )}
                            {Number(invoice.amount_transfer) > 0 && (
                              <div>Transferencia: ${invoice.amount_transfer}</div>
                            )}
                          </>
                        ) : (
                          <div>Método: {getPaymentMethodLabel(invoice.payment_method)}</div>
                        )}

                        {invoice.payment_date && (
                          <div>Fecha: {new Date(invoice.payment_date).toLocaleString()}</div>
                        )}
                        {invoice.notes && <div className="mt-1">Nota: {invoice.notes}</div>}
                      </div>
                      {invoice.payment_receipt_url && (
                        <a
                          href={invoice.payment_receipt_url}
                          target="_blank"
                          rel="noreferrer"
                          className="small mt-2 d-inline-block"
                        >
                          Ver comprobante
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {invoiceHistory.length > 0 ? (
                <div className="border rounded p-3 bg-light">
                  <p className="mb-0 text-muted">
                    Esta entrega ya fue liquidada y su historial se muestra solo para consulta.
                  </p>
                </div>
              ) : (
                <>
                  <CTable bordered align="middle">
                    <CTableHead>
                      <CTableRow>
                        <CTableHeaderCell>Modelo</CTableHeaderCell>
                        <CTableHeaderCell>Entregado</CTableHeaderCell>
                        <CTableHeaderCell>Vendidos</CTableHeaderCell>
                        <CTableHeaderCell>Devueltos</CTableHeaderCell>
                      </CTableRow>
                    </CTableHead>
                    <CTableBody>
                      {deliveryDetails.map((det) => (
                        <CTableRow key={det.detail_id}>
                          <CTableDataCell>{det.bags?.model_name}</CTableDataCell>
                          <CTableDataCell>
                            <CBadge color="primary">{det.delivered_quantity}</CBadge>
                          </CTableDataCell>
                          <CTableDataCell>
                            <CFormInput
                              type="number"
                              min="0"
                              max={det.delivered_quantity}
                              step="1"
                              placeholder="0"
                              value={settlementData[det.detail_id]?.sold ?? ''}
                              invalid={Boolean(settlementErrors[det.detail_id])}
                              onChange={(e) => {
                                handleSettlementChange(det.detail_id, 'sold', e.target.value)
                                if (settlementErrors[det.detail_id]) {
                                  setSettlementErrors({ ...settlementErrors, [det.detail_id]: '' })
                                }
                              }}
                            />
                          </CTableDataCell>
                          <CTableDataCell>
                            <CFormInput
                              type="number"
                              min="0"
                              max={det.delivered_quantity}
                              step="1"
                              placeholder="0"
                              value={settlementData[det.detail_id]?.returned ?? ''}
                              invalid={Boolean(settlementErrors[det.detail_id])}
                              onChange={(e) => {
                                handleSettlementChange(det.detail_id, 'returned', e.target.value)
                                if (settlementErrors[det.detail_id]) {
                                  setSettlementErrors({ ...settlementErrors, [det.detail_id]: '' })
                                }
                              }}
                            />
                          </CTableDataCell>
                        </CTableRow>
                      ))}
                    </CTableBody>
                  </CTable>

                  {Object.keys(settlementErrors).length > 0 && (
                    <div className="text-danger small text-center mb-3">
                      * Las cantidades de algunos bolsos son incorrectas o están en blanco.
                    </div>
                  )}

                  <div className="mb-3 p-3 bg-light border border-info rounded text-info fw-bold text-center">
                    Total calculado a cobrar: ${calculatedTotal.toFixed(2)}
                  </div>

                  <CFormSelect
                    label="Método de Pago"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="mb-3"
                  >
                    <option value="Cash">Efectivo</option>
                    <option value="Bank_Transfer">Transferencia Bancaria</option>
                    <option value="mix">Mixto (Efectivo y Transferencia)</option>
                  </CFormSelect>

                  {paymentMethod === 'mix' && (
                    <div className="d-flex gap-2 mb-3">
                      <CFormInput
                        type="number"
                        min="0"
                        step="0.01"
                        label="Monto en Efectivo"
                        placeholder="Ej: 50"
                        value={amountCash}
                        onChange={(e) => setAmountCash(e.target.value)}
                      />
                      <CFormInput
                        type="number"
                        min="0"
                        step="0.01"
                        label="Monto en Transferencia"
                        placeholder="Ej: 50"
                        value={amountTransfer}
                        onChange={(e) => setAmountTransfer(e.target.value)}
                      />
                    </div>
                  )}

                  <CFormInput
                    type="datetime-local"
                    label="Fecha de pago"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="mb-3"
                  />

                  <CFormTextarea
                    label="Nota del empleado"
                    rows={3}
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    placeholder="Agregue una observación sobre el pago o la liquidación"
                    className="mb-3"
                  />

                  {(paymentMethod === 'Bank_Transfer' || paymentMethod === 'mix') && (
                    <CFormInput
                      type="file"
                      label="Comprobante de Pago (Transferencia)"
                      accept="image/*, application/pdf"
                      onChange={(e) => setReceiptFile(e.target.files[0])}
                      className="mb-3"
                    />
                  )}
                </>
              )}

              <div className="mt-4 d-flex justify-content-end gap-2">
                {invoiceHistory.length === 0 && (
                  <CButton
                    color="success"
                    className="text-white"
                    onClick={handleConfirmSettlement}
                    disabled={isUploading}
                  >
                    {isUploading ? 'Facturando...' : 'Confirmar Liquidación'}
                  </CButton>
                )}
                <CButton color="secondary" onClick={closeSettleModal}>
                  {invoiceHistory.length > 0 ? 'Cerrar' : 'Cancelar'}
                </CButton>
              </div>
            </div>
          )}
        </CModalBody>
      </CModal>

      {/* --- MODAL DETALLE DE GASTO --- */}
      <CModal
        visible={viewModal}
        backdrop="static"
        keyboard={false}
        onClose={() => setViewModal(false)}
      >
        <CModalHeader onClose={() => setViewModal(false)}>
          <CModalTitle>Detalle del gasto</CModalTitle>
        </CModalHeader>
        <CModalBody>
          {selectedExpense && (
            <div>
              <p className="mb-2">
                <strong>Registrado por:</strong> {selectedExpense.users?.first_name}{' '}
                {selectedExpense.users?.last_name}
              </p>
              <p className="mb-2">
                <strong>Monto:</strong> ${selectedExpense.amount}
              </p>
              <p className="mb-2">
                <strong>Fecha:</strong> {new Date(selectedExpense.expense_date).toLocaleString()}
              </p>
              <div className="border rounded p-3 bg-light">
                <strong>Descripción:</strong>
                <p className="mb-0 mt-2">{selectedExpense.description}</p>
              </div>
            </div>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" onClick={() => setViewModal(false)}>
            Cerrar
          </CButton>
        </CModalFooter>
      </CModal>

      {/* --- MODAL REGISTRAR GASTO --- */}
      <CModal
        visible={expenseModal}
        backdrop="static"
        keyboard={false}
        onClose={() => {
          setExpenseModal(false)
          setExpenseErrors({})
        }}
      >
        <CModalHeader
          onClose={() => {
            setExpenseModal(false)
            setExpenseErrors({})
          }}
        >
          <CModalTitle>Registrar Gasto Administrativo / Extra</CModalTitle>
        </CModalHeader>
        <CModalBody>
          <CForm>
            <CFormInput
              type="number"
              min="0.01"
              step="0.01"
              label="Monto ($)"
              value={newExpense.amount}
              invalid={Boolean(expenseErrors.amount)}
              onChange={(e) => {
                setNewExpense({ ...newExpense, amount: e.target.value })
                if (expenseErrors.amount) setExpenseErrors({ ...expenseErrors, amount: '' })
              }}
              className="mb-2"
            />
            {expenseErrors.amount && (
              <div className="text-danger small mb-2">{expenseErrors.amount}</div>
            )}

            <CFormInput
              label="Descripción (Ej: Gasolina, estacionamiento)"
              value={newExpense.description}
              invalid={Boolean(expenseErrors.description)}
              onChange={(e) => {
                setNewExpense({ ...newExpense, description: e.target.value })
                if (expenseErrors.description)
                  setExpenseErrors({ ...expenseErrors, description: '' })
              }}
              className="mb-2"
            />
            {expenseErrors.description && (
              <div className="text-danger small mb-2">{expenseErrors.description}</div>
            )}
          </CForm>
        </CModalBody>
        <CModalFooter>
          <CButton color="warning" className="text-white" onClick={handleSaveExpense}>
            Guardar Gasto
          </CButton>
          <CButton
            color="secondary"
            onClick={() => {
              setExpenseModal(false)
              setExpenseErrors({})
            }}
          >
            Cancelar
          </CButton>
        </CModalFooter>
      </CModal>

      {/* Alerta flotante superpuesta */}
      <div
        style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 9999,
          minWidth: '300px',
        }}
      >
        {alertData && (
          <AlertMessage
            response={alertData.response}
            type={alertData.type}
            onClose={() => setAlertData(null)}
          />
        )}
      </div>
    </div>
  )
}

export default Sales