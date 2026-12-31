import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../config/supabaseClient'
import {
  CRow,
  CCol,
  CCard,
  CCardBody,
  CCardHeader,
  CTable,
  CTableHead,
  CTableRow,
  CTableHeaderCell,
  CTableBody,
  CTableDataCell,
  CBadge,
  CButton,
  CFormSelect,
  CPagination,
  CPaginationItem,
} from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilMoney, cilLayers, cilCart, cilCloudDownload, cilStar } from '@coreui/icons'
import AlertMessage from '../../components/ui/AlertMessage'

const PAGE_SIZE = 5

const MONTH_NAMES = [
  '',
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const XLSX_COLORS = {
  blue: 'FF2F5597',
  blueLight: 'FFDCE6F5',
  green: 'FF1E9E3F',
  greenLight: 'FFDDF3E3',
  orange: 'FFED7D31',
  orangeLight: 'FFFCE4D6',
  gray: 'FFF5F6F8',
  total: 'FFFFF2CC',
  white: 'FFFFFFFF',
  border: 'FFBFBFBF',
}

const CURRENCY_FORMAT = '"COP" #,##0.00'
const INTEGER_FORMAT = '#,##0'

// ---------------------------------------------------------------------------
// Generador de archivos .xlsx sin dependencias externas
// ---------------------------------------------------------------------------

const escapeXml = (value) =>
  String(value === null || value === undefined ? '' : value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const getColumnLetter = (index) => {
  let n = index + 1
  let letters = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    letters = String.fromCharCode(65 + rem) + letters
    n = Math.floor((n - 1) / 26)
  }
  return letters
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

const crc32 = (bytes) => {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

// ZIP sin compresión (suficiente para un .xlsx)
const createZip = (files) => {
  const encoder = new TextEncoder()
  const localParts = []
  const centralParts = []
  let offset = 0

  files.forEach(({ name, content }) => {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(content)
    const crc = crc32(data)

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true)
    local.setUint16(8, 0, true)
    local.setUint16(10, 0, true)
    local.setUint16(12, 0x21, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true)
    local.setUint16(28, 0, true)

    const central = new DataView(new ArrayBuffer(46))
    central.setUint32(0, 0x02014b50, true)
    central.setUint16(4, 20, true)
    central.setUint16(6, 20, true)
    central.setUint16(8, 0x0800, true)
    central.setUint16(10, 0, true)
    central.setUint16(12, 0, true)
    central.setUint16(14, 0x21, true)
    central.setUint32(16, crc, true)
    central.setUint32(20, data.length, true)
    central.setUint32(24, data.length, true)
    central.setUint16(28, nameBytes.length, true)
    central.setUint16(30, 0, true)
    central.setUint16(32, 0, true)
    central.setUint16(34, 0, true)
    central.setUint16(36, 0, true)
    central.setUint32(38, 0, true)
    central.setUint32(42, offset, true)

    localParts.push(new Uint8Array(local.buffer), nameBytes, data)
    centralParts.push(new Uint8Array(central.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  })

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(4, 0, true)
  end.setUint16(6, 0, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  end.setUint16(20, 0, true)

  const parts = [...localParts, ...centralParts, new Uint8Array(end.buffer)]
  const total = parts.reduce((acc, part) => acc + part.length, 0)
  const result = new Uint8Array(total)
  let position = 0
  parts.forEach((part) => {
    result.set(part, position)
    position += part.length
  })
  return result
}

// Registro de estilos: cada combinación distinta de estilo recibe un índice
const createStyleRegistry = () => {
  const fonts = ['<font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font>']
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ]
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>']
  const numFmts = []
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  const cache = {}

  const indexOf = (list, xml) => {
    const found = list.indexOf(xml)
    if (found !== -1) return found
    list.push(xml)
    return list.length - 1
  }

  const side = (name, style, color) =>
    `<${name} style="${style}"><color rgb="${color}"/></${name}>`

  const getStyleIndex = (style) => {
    if (!style) return 0
    const key = JSON.stringify(style)
    if (cache[key] !== undefined) return cache[key]

    const fontXml = `<font>${style.bold ? '<b/>' : ''}${style.italic ? '<i/>' : ''}<sz val="${
      style.size || 11
    }"/><color rgb="${style.color || 'FF000000'}"/><name val="Calibri"/></font>`
    const fontId = indexOf(fonts, fontXml)

    const fillId = style.fill
      ? indexOf(
          fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="${style.fill}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0

    let borderId = 0
    if (style.border) {
      const thinColor = XLSX_COLORS.border
      const topStyle = style.border === 'total' ? 'medium' : 'thin'
      const topColor = style.border === 'total' ? XLSX_COLORS.green : thinColor
      borderId = indexOf(
        borders,
        `<border>${side('left', 'thin', thinColor)}${side('right', 'thin', thinColor)}${side(
          'top',
          topStyle,
          topColor,
        )}${side('bottom', 'thin', thinColor)}<diagonal/></border>`,
      )
    }

    let numFmtId = 0
    if (style.numFmt) {
      const fmtXml = `<numFmt numFmtId="@@" formatCode="${escapeXml(style.numFmt)}"/>`
      const fmtIndex = indexOf(numFmts, fmtXml)
      numFmtId = 164 + fmtIndex
    }

    const alignment = `<alignment horizontal="${style.halign || 'general'}" vertical="${
      style.valign || 'center'
    }"${style.wrap ? ' wrapText="1"' : ''}${style.indent ? ` indent="${style.indent}"` : ''}/>`

    xfs.push(
      `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${alignment}</xf>`,
    )
    cache[key] = xfs.length - 1
    return cache[key]
  }

  const toXml = () => {
    const numFmtsXml = numFmts.length
      ? `<numFmts count="${numFmts.length}">${numFmts
          .map((xml, i) => xml.replace('@@', String(164 + i)))
          .join('')}</numFmts>`
      : ''
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      numFmtsXml +
      `<fonts count="${fonts.length}">${fonts.join('')}</fonts>` +
      `<fills count="${fills.length}">${fills.join('')}</fills>` +
      `<borders count="${borders.length}">${borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    )
  }

  return { getStyleIndex, toXml }
}

// spec = { sheetName, columnWidths, rows: [{ height, cells: [{ v, s }] }], merges, freezeRows }
const buildXlsxBytes = (spec) => {
  const styles = createStyleRegistry()

  const rowsXml = spec.rows
    .map((row, rowIndex) => {
      const rowNumber = rowIndex + 1
      const cellsXml = (row.cells || [])
        .map((cell, colIndex) => {
          if (!cell) return ''
          const ref = `${getColumnLetter(colIndex)}${rowNumber}`
          const styleIndex = styles.getStyleIndex(cell.s)
          const value = cell.v
          if (value === null || value === undefined || value === '') {
            return `<c r="${ref}" s="${styleIndex}"/>`
          }
          if (typeof value === 'number' && Number.isFinite(value)) {
            return `<c r="${ref}" s="${styleIndex}"><v>${value}</v></c>`
          }
          return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
            value,
          )}</t></is></c>`
        })
        .join('')
      const heightAttr = row.height ? ` ht="${row.height}" customHeight="1"` : ''
      return `<row r="${rowNumber}"${heightAttr}>${cellsXml}</row>`
    })
    .join('')

  const colsXml = (spec.columnWidths || []).length
    ? `<cols>${spec.columnWidths
        .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
        .join('')}</cols>`
    : ''

  const paneXml = spec.freezeRows
    ? `<pane ySplit="${spec.freezeRows}" topLeftCell="A${
        spec.freezeRows + 1
      }" activePane="bottomLeft" state="frozen"/>`
    : ''

  const mergesXml = (spec.merges || []).length
    ? `<mergeCells count="${spec.merges.length}">${spec.merges
        .map((ref) => `<mergeCell ref="${ref}"/>`)
        .join('')}</mergeCells>`
    : ''

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${paneXml}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    mergesXml +
    '</worksheet>'

  const safeSheetName = escapeXml(
    String(spec.sheetName || 'Hoja1')
      .replace(/[:\\/?*[\]]/g, ' ')
      .slice(0, 31),
  )

  return createZip([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/></sheets>` +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>',
    },
    { name: 'xl/styles.xml', content: styles.toXml() },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ])
}

const downloadXlsx = (spec, fileName) => {
  const bytes = buildXlsxBytes(spec)
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', fileName)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// Hoja "Estadísticas generales": título + 3 tablas independientes
const buildGeneralSheetSpec = ({ title, sales, cash, transfer, metrics, bestSellingBag }) => {
  const rows = []
  const merges = []

  const titleStyle = {
    bold: true,
    size: 16,
    color: XLSX_COLORS.white,
    fill: XLSX_COLORS.blue,
    halign: 'center',
  }
  rows.push({ height: 30, cells: [{ v: title, s: titleStyle }, { v: '', s: titleStyle }] })
  merges.push('A1:B1')

  const addSection = (sectionTitle, color, lightColor, data) => {
    rows.push({ cells: [] })

    const sectionStyle = {
      bold: true,
      size: 12,
      color: XLSX_COLORS.white,
      fill: color,
      halign: 'left',
      indent: 1,
    }
    rows.push({
      height: 22,
      cells: [
        { v: sectionTitle, s: sectionStyle },
        { v: '', s: sectionStyle },
      ],
    })
    merges.push(`A${rows.length}:B${rows.length}`)

    const headLeft = { bold: true, fill: lightColor, border: 'thin', halign: 'left' }
    const headRight = { ...headLeft, halign: 'right' }
    rows.push({ cells: [{ v: 'Métrica', s: headLeft }, { v: 'Valor', s: headRight }] })

    data.forEach(([label, value, format], idx) => {
      const base = { border: 'thin', fill: idx % 2 === 1 ? XLSX_COLORS.gray : undefined }
      rows.push({
        cells: [
          { v: label, s: { ...base, halign: 'left' } },
          { v: value, s: { ...base, halign: 'right', numFmt: format } },
        ],
      })
    })
  }

  addSection('Facturación', XLSX_COLORS.blue, XLSX_COLORS.blueLight, [
    ['Facturación Total', sales, CURRENCY_FORMAT],
    ['Facturación Efectivo', cash, CURRENCY_FORMAT],
    ['Facturación Transferencia', transfer, CURRENCY_FORMAT],
  ])
  addSection('Inventario y Entregas', XLSX_COLORS.green, XLSX_COLORS.greenLight, [
    ['Notas de Entrega Activas', metrics.activeDeliveriesCount, INTEGER_FORMAT],
    ['Total Stock Almacén', metrics.totalWarehouseStock, INTEGER_FORMAT],
    ['Total Stock Consignado', metrics.totalConsignedStock, INTEGER_FORMAT],
    ['Clientes Totales', metrics.totalStoresCount, INTEGER_FORMAT],
  ])
  addSection('Bolso Más Vendido', XLSX_COLORS.orange, XLSX_COLORS.orangeLight, [
    ['Modelo', bestSellingBag.name, undefined],
    ['Cantidad Vendida', bestSellingBag.qty, INTEGER_FORMAT],
  ])

  return { sheetName: 'Estadísticas', columnWidths: [38, 30], rows, merges }
}

// Hoja "Línea CA / Carla": título + una tabla con totales
const buildCASheetSpec = ({ periodLabel, caStats }) => {
  const rows = []
  const merges = []
  const colCount = 7
  const fillRow = (cell) => Array.from({ length: colCount }, (_, i) => (i === 0 ? cell : { ...cell, v: '' }))

  const titleStyle = {
    bold: true,
    size: 16,
    color: XLSX_COLORS.white,
    fill: XLSX_COLORS.green,
    halign: 'center',
  }
  rows.push({ height: 30, cells: fillRow({ v: 'Desglose Línea Especial (CA / Carla)', s: titleStyle }) })
  merges.push('A1:G1')

  rows.push({
    cells: fillRow({
      v: `Periodo: ${periodLabel}`,
      s: { italic: true, color: 'FF595959', halign: 'center' },
    }),
  })
  merges.push('A2:G2')

  rows.push({ cells: [] })

  const headerBase = {
    bold: true,
    color: XLSX_COLORS.white,
    fill: XLSX_COLORS.green,
    border: 'thin',
    wrap: true,
  }
  const headers = [
    'Modelo',
    'Código de Barras',
    'Stock Actual',
    'Unidades Vendidas',
    'Inversión Actual (COP)',
    'Ganancia Proyectada (COP)',
    'Ganancia Realizada (COP)',
  ]
  rows.push({
    height: 24,
    cells: headers.map((h, i) => ({
      v: h,
      s: { ...headerBase, halign: i <= 1 ? 'left' : 'center' },
    })),
  })

  const alignOf = (i) => (i <= 1 ? 'left' : i <= 3 ? 'center' : 'right')
  const formatOf = (i) => (i === 2 || i === 3 ? INTEGER_FORMAT : i >= 4 ? CURRENCY_FORMAT : undefined)

  caStats.breakdown.forEach((b, idx) => {
    const values = [b.model, b.code, b.stock, b.sold, b.investment, b.expectedProfit, b.realizedProfit]
    rows.push({
      cells: values.map((v, i) => ({
        v,
        s: {
          border: 'thin',
          fill: idx % 2 === 1 ? XLSX_COLORS.gray : undefined,
          halign: alignOf(i),
          numFmt: formatOf(i),
        },
      })),
    })
  })

  const totals = [
    'TOTALES',
    '',
    '',
    caStats.totalSold,
    caStats.totalInvestment,
    caStats.totalExpectedProfit,
    caStats.totalRealizedProfit,
  ]
  rows.push({
    height: 22,
    cells: totals.map((v, i) => ({
      v,
      s: {
        bold: true,
        fill: XLSX_COLORS.total,
        border: 'total',
        halign: alignOf(i),
        numFmt: formatOf(i),
      },
    })),
  })

  return {
    sheetName: 'Línea CA - Carla',
    columnWidths: [42, 20, 14, 18, 24, 26, 26],
    rows,
    merges,
    freezeRows: 4,
  }
}

// Muestra solo la fecha (YYYY-MM-DD) sin desfase por zona horaria
const formatDate = (dateValue) => {
  if (!dateValue) return ''
  const match = String(dateValue).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (match) {
    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
    ).toLocaleDateString()
  }
  const parsed = new Date(dateValue)
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString()
}

const TablePagination = ({ currentPage, totalItems, onPageChange }) => {
  const totalPages = Math.ceil(totalItems / PAGE_SIZE)
  if (totalPages <= 1) return null

  const startItem = (currentPage - 1) * PAGE_SIZE + 1
  const endItem = Math.min(currentPage * PAGE_SIZE, totalItems)

  const windowStart = Math.max(1, Math.min(currentPage - 2, totalPages - 4))
  const windowEnd = Math.min(totalPages, windowStart + 4)
  const pages = []
  for (let i = windowStart; i <= windowEnd; i++) pages.push(i)

  return (
    <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center mt-3 gap-2">
      <small className="text-muted">
        Mostrando {startItem}–{endItem} de {totalItems}
      </small>
      <CPagination className="mb-0" size="sm">
        <CPaginationItem
          disabled={currentPage === 1}
          onClick={() => onPageChange(currentPage - 1)}
          style={{ cursor: currentPage === 1 ? 'default' : 'pointer' }}
        >
          Anterior
        </CPaginationItem>
        {pages.map((page) => (
          <CPaginationItem
            key={page}
            active={page === currentPage}
            onClick={() => onPageChange(page)}
            style={{ cursor: 'pointer' }}
          >
            {page}
          </CPaginationItem>
        ))}
        <CPaginationItem
          disabled={currentPage === totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          style={{ cursor: currentPage === totalPages ? 'default' : 'pointer' }}
        >
          Siguiente
        </CPaginationItem>
      </CPagination>
    </div>
  )
}

const Dashboard = () => {
  const [metrics, setMetrics] = useState({
    totalSalesAmount: 0,
    totalCashSales: 0,
    totalTransferSales: 0,
    activeDeliveriesCount: 0,
    totalWarehouseStock: 0,
    totalConsignedStock: 0,
    totalStoresCount: 0,
  })

  const [allInvoices, setAllInvoices] = useState([])
  const [recentInvoices, setRecentInvoices] = useState([])
  const [lowStockBags, setLowStockBags] = useState([])
  const [alertData, setAlertData] = useState(null)

  const [bestSellingBag, setBestSellingBag] = useState({ name: 'N/A', qty: 0 })
  const [caStats, setCaStats] = useState({
    breakdown: [],
    totalInvestment: 0,
    totalExpectedProfit: 0,
    totalSold: 0,
    totalRealizedProfit: 0,
  })

  const [caPage, setCaPage] = useState(1)
  const [lowStockPage, setLowStockPage] = useState(1)
  const requestIdRef = useRef(0)

  const [selectedMonth, setSelectedMonth] = useState(String(new Date().getMonth() + 1))
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()))

  const availableYears = Array.from({ length: 6 }, (_, index) =>
    String(new Date().getFullYear() - index),
  )

  const getYearMonthFromValue = (dateValue) => {
    if (!dateValue) return null

    const dateString = String(dateValue)
    const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (match) {
      return {
        year: Number(match[1]),
        month: Number(match[2]),
      }
    }

    const parsedDate = new Date(dateValue)
    if (Number.isNaN(parsedDate.getTime())) return null

    return {
      year: parsedDate.getFullYear(),
      month: parsedDate.getMonth() + 1,
    }
  }

  const matchesSelectedPeriod = (dateValue) => {
    const parsedDate = getYearMonthFromValue(dateValue)
    if (!parsedDate) return false

    return parsedDate.year === Number(selectedYear) && parsedDate.month === Number(selectedMonth)
  }

  const fetchDashboardData = async () => {
    const requestId = ++requestIdRef.current
    try {
      // 1. Obtener Facturas / Ventas totales (Consulta limpia sin joins a malls)
      const { data: invoices, error: invError } = await supabase
        .from('invoices')
        .select('*')
        .order('date_billing', { ascending: false })

      if (invError) throw invError
      if (requestId !== requestIdRef.current) return

      const periodInvoices = (invoices || []).filter((inv) =>
        matchesSelectedPeriod(inv.date_billing),
      )

      setAllInvoices(periodInvoices)
      setRecentInvoices(periodInvoices.slice(0, 5) || [])

      let totalSales = 0
      let totalCash = 0
      let totalTransfer = 0

      periodInvoices.forEach((inv) => {
        const amount = Number(inv.amount_total) || 0
        totalSales += amount

        const method = (inv.payment_method || '').toLowerCase()
        if (method === 'cash' || method === 'efectivo') {
          totalCash += amount
        } else {
          totalTransfer += amount
        }
      })

      // 2. Notas de entrega activas
      const activeDeliveriesCount = periodInvoices.length

      // 3. Inventario de bolsos
      const { data: bags, error: bagError } = await supabase.from('bags').select('*')

      if (bagError) throw bagError
      if (requestId !== requestIdRef.current) return

      const activeBags = bags?.filter((b) => (b.status || '').toLowerCase() === 'active') || []
      const warehouseStock = activeBags.reduce(
        (acc, curr) => acc + Number(curr.warehouse_stock || 0),
        0,
      )
      const consignedStock = activeBags.reduce(
        (acc, curr) => acc + Number(curr.consigned_stock || 0),
        0,
      )

      const lowStock = activeBags.filter((b) => Number(b.warehouse_stock || 0) <= 5) || []
      setLowStockBags(lowStock)
      setLowStockPage(1)

      // 4. Conteo de tiendas (Sin consultar malls)
      const { count: storesCount } = await supabase
        .from('stores')
        .select('*', { count: 'exact', head: true })

      if (requestId !== requestIdRef.current) return

      setMetrics({
        totalSalesAmount: totalSales,
        totalCashSales: totalCash,
        totalTransferSales: totalTransfer,
        activeDeliveriesCount: activeDeliveriesCount || 0,
        totalWarehouseStock: warehouseStock,
        totalConsignedStock: consignedStock,
        totalStoresCount: storesCount || 0,
      })

      // 5. Calcular ventas generales y mapa de ventas por código
      const { data: deliveryDetails, error: detailsError } = await supabase
        .from('delivery_details')
        .select('sold_quantity, delivery_notes(date_delivery), bags(model_name, code_bar)')

      if (detailsError) throw detailsError
      if (requestId !== requestIdRef.current) return

      let bestBag = { name: 'N/A', qty: 0 }
      const salesByCode = {}

      if (deliveryDetails) {
        const salesMap = {}
        deliveryDetails.forEach((d) => {
          const deliveryDate = d.delivery_notes?.date_delivery
          if (!matchesSelectedPeriod(deliveryDate)) return

          if (d.bags && d.sold_quantity > 0) {
            const mName = d.bags.model_name || 'Desconocido'
            const cBar = d.bags.code_bar || ''

            salesMap[mName] = (salesMap[mName] || 0) + Number(d.sold_quantity)

            if (cBar) {
              salesByCode[cBar] = (salesByCode[cBar] || 0) + Number(d.sold_quantity)
            }
          }
        })
        for (const [name, qty] of Object.entries(salesMap)) {
          if (qty > bestBag.qty) {
            bestBag = { name, qty }
          }
        }
      }
      setBestSellingBag(bestBag)

      // 6. Filtrar y procesar bolsos CA / Carla
      const caFiltered =
        bags?.filter((b) => {
          const code = (b.code_bar || '').toLowerCase().trim()
          const model = (b.model_name || '').toLowerCase().trim()
          const carlaWord = /\bcarla\b/
          return carlaWord.test(code) || carlaWord.test(model)
        }) || []

      const caBreakdown = []
      let totalCAInv = 0
      let totalCAProfit = 0
      let totalCASold = 0
      let totalCARealizedProfit = 0

      caFiltered.forEach((b) => {
        const tStock =
          b.total_stock !== undefined && b.total_stock !== null
            ? Number(b.total_stock)
            : Number(b.warehouse_stock || 0) + Number(b.consigned_stock || 0)

        const cost = Number(b.investment_cost) || 0
        const price = Number(b.sale_price) || 0

        const investment = cost * tStock
        const expectedProfit = (price - cost) * tStock

        const soldQty = salesByCode[b.code_bar] || 0
        const realizedProfit = soldQty * (price - cost)

        caBreakdown.push({
          model: b.model_name || 'N/A',
          code: b.code_bar || 'N/A',
          stock: tStock,
          sold: soldQty,
          investment: investment,
          expectedProfit: expectedProfit,
          realizedProfit: realizedProfit,
        })

        totalCAInv += investment
        totalCAProfit += expectedProfit
        totalCASold += soldQty
        totalCARealizedProfit += realizedProfit
      })

      setCaPage(1)
      setCaStats({
        breakdown: caBreakdown,
        totalInvestment: totalCAInv,
        totalExpectedProfit: totalCAProfit,
        totalSold: totalCASold,
        totalRealizedProfit: totalCARealizedProfit,
      })
    } catch (error) {
      setAlertData({ response: { message: error.message }, type: 'danger' })
    }
  }

  useEffect(() => {
    fetchDashboardData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, selectedYear])

  const exportGeneralStats = () => {
    const monthInt = parseInt(selectedMonth, 10)
    const yearInt = parseInt(selectedYear, 10)
    const fileName = `Estadisticas_${MONTH_NAMES[monthInt]}_${yearInt}.xlsx`

    const periodInvoices = (allInvoices || []).filter((inv) =>
      matchesSelectedPeriod(inv.date_billing),
    )

    let exportSales = 0
    let exportCash = 0
    let exportTransfer = 0

    periodInvoices.forEach((inv) => {
      const amount = Number(inv.amount_total) || 0
      exportSales += amount
      const method = (inv.payment_method || '').toLowerCase()
      if (method === 'cash' || method === 'efectivo') {
        exportCash += amount
      } else {
        exportTransfer += amount
      }
    })

    try {
      const spec = buildGeneralSheetSpec({
        title: `Estadísticas Generales - ${MONTH_NAMES[monthInt]} ${yearInt}`,
        sales: exportSales,
        cash: exportCash,
        transfer: exportTransfer,
        metrics,
        bestSellingBag,
      })
      downloadXlsx(spec, fileName)
    } catch (error) {
      setAlertData({ response: { message: error.message }, type: 'danger' })
    }
  }

  const exportCAStats = () => {
    const monthInt = parseInt(selectedMonth, 10)
    const yearInt = parseInt(selectedYear, 10)
    const fileName = `Estadisticas_CA_Carla_${MONTH_NAMES[monthInt]}_${yearInt}.xlsx`

    try {
      const spec = buildCASheetSpec({
        periodLabel: `${MONTH_NAMES[monthInt]} ${yearInt}`,
        caStats,
      })
      downloadXlsx(spec, fileName)
    } catch (error) {
      setAlertData({ response: { message: error.message }, type: 'danger' })
    }
  }

  const caTotalPages = Math.max(1, Math.ceil(caStats.breakdown.length / PAGE_SIZE))
  const currentCaPage = Math.min(caPage, caTotalPages)
  const paginatedCaBreakdown = caStats.breakdown.slice(
    (currentCaPage - 1) * PAGE_SIZE,
    currentCaPage * PAGE_SIZE,
  )

  const lowStockTotalPages = Math.max(1, Math.ceil(lowStockBags.length / PAGE_SIZE))
  const currentLowStockPage = Math.min(lowStockPage, lowStockTotalPages)
  const paginatedLowStock = lowStockBags.slice(
    (currentLowStockPage - 1) * PAGE_SIZE,
    currentLowStockPage * PAGE_SIZE,
  )

  return (
    <div className="p-3">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
        <h3 className="mb-0">Panel de Estadísticas y Control</h3>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <CFormSelect
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            style={{ width: 'auto', minWidth: '180px' }}
          >
            <option value="1">Enero</option>
            <option value="2">Febrero</option>
            <option value="3">Marzo</option>
            <option value="4">Abril</option>
            <option value="5">Mayo</option>
            <option value="6">Junio</option>
            <option value="7">Julio</option>
            <option value="8">Agosto</option>
            <option value="9">Septiembre</option>
            <option value="10">Octubre</option>
            <option value="11">Noviembre</option>
            <option value="12">Diciembre</option>
          </CFormSelect>

          <CFormSelect
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            style={{ width: 'auto', minWidth: '120px' }}
          >
            {availableYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </CFormSelect>

          <CButton color="primary" variant="outline" onClick={exportGeneralStats}>
            <CIcon icon={cilCloudDownload} className="me-2" />
            Descargar General
          </CButton>
          <CButton color="success" variant="outline" onClick={exportCAStats}>
            <CIcon icon={cilCloudDownload} className="me-2" />
            Línea CA/Carla
          </CButton>
        </div>
      </div>

      <CRow className="mb-4">
        <CCol sm={6} lg={3} className="mb-3">
          <CCard className="text-white bg-primary h-100 d-flex flex-column">
            <CCardBody className="d-flex flex-column justify-content-between">
              <div className="d-flex justify-content-between align-items-start mb-2">
                <div>
                  <div className="text-value-lg">COP {metrics.totalSalesAmount.toFixed(2)}</div>
                  <div>Facturación Total</div>
                </div>
                <CIcon icon={cilMoney} height={36} />
              </div>

              <div className="d-flex justify-content-between text-sm mt-3 pt-3 border-top border-light border-opacity-50">
                <div>
                  <small className="opacity-75 d-block">Efectivo</small>
                  <span className="fw-semibold">COP {metrics.totalCashSales.toFixed(2)}</span>
                </div>
                <div className="text-end">
                  <small className="opacity-75 d-block">Transferencia</small>
                  <span className="fw-semibold">COP {metrics.totalTransferSales.toFixed(2)}</span>
                </div>
              </div>
            </CCardBody>
          </CCard>
        </CCol>

        <CCol sm={6} lg={3} className="mb-3">
          <CCard className="text-white bg-warning h-100">
            <CCardBody className="d-flex justify-content-between align-items-center">
              <div>
                <div className="text-value-lg">{metrics.activeDeliveriesCount}</div>
                <div>Notas Registradas</div>
              </div>
              <CIcon icon={cilLayers} height={36} />
            </CCardBody>
          </CCard>
        </CCol>

        <CCol sm={6} lg={3} className="mb-3">
          <CCard className="text-white bg-info h-100">
            <CCardBody className="d-flex justify-content-between align-items-center">
              <div>
                <div className="text-value-lg">
                  {metrics.totalWarehouseStock} / {metrics.totalConsignedStock}
                </div>
                <div>Stock Almacén / Pendiente</div>
              </div>
              <CIcon icon={cilCart} height={36} />
            </CCardBody>
          </CCard>
        </CCol>

        <CCol sm={6} lg={3} className="mb-3">
          <CCard className="text-white bg-success h-100">
            <CCardBody className="d-flex justify-content-between align-items-center">
              <div>
                <div className="text-value-lg">{bestSellingBag.qty} vendidos</div>
                <div className="fw-bold">{bestSellingBag.name}</div>
                <div className="small opacity-75">Bolso más vendido</div>
              </div>
              <CIcon icon={cilStar} height={36} />
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      <CRow className="mb-4">
        <CCol xs={12}>
          <CCard className="shadow-sm">
            <CCardHeader className="bg-success text-white fw-semibold">
              Desglose Línea Especial (CA / Carla)
            </CCardHeader>
            <CCardBody>
              <CRow className="mb-3">
                <CCol sm={6} lg={3} className="mb-2">
                  <div className="border rounded p-3 bg-light text-center h-100">
                    <h6 className="text-muted mb-1">Inversión (Stock)</h6>
                    <h4 className="mb-0 text-dark">COP {caStats.totalInvestment.toFixed(2)}</h4>
                  </div>
                </CCol>
                <CCol sm={6} lg={3} className="mb-2">
                  <div className="border rounded p-3 bg-light text-center h-100">
                    <h6 className="text-muted mb-1">Ganancia Proyectada</h6>
                    <h4 className="mb-0 text-success">
                      COP {caStats.totalExpectedProfit.toFixed(2)}
                    </h4>
                  </div>
                </CCol>
                <CCol sm={6} lg={3} className="mb-2">
                  <div className="border rounded p-3 bg-light text-center h-100">
                    <h6 className="text-muted mb-1">Bolsos Vendidos</h6>
                    <h4 className="mb-0 text-primary">{caStats.totalSold} Unds</h4>
                  </div>
                </CCol>
                <CCol sm={6} lg={3} className="mb-2">
                  <div className="border rounded p-3 bg-light text-center h-100">
                    <h6 className="text-muted mb-1">Ganancia Realizada</h6>
                    <h4 className="mb-0 text-info">COP {caStats.totalRealizedProfit.toFixed(2)}</h4>
                  </div>
                </CCol>
              </CRow>
              <CTable hover responsive align="middle" className="mb-0 border">
                <CTableHead color="light">
                  <CTableRow>
                    <CTableHeaderCell>Modelo</CTableHeaderCell>
                    <CTableHeaderCell>Código</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">Stock Actual</CTableHeaderCell>
                    <CTableHeaderCell className="text-center">Vendidos</CTableHeaderCell>
                    <CTableHeaderCell className="text-end">Inversión</CTableHeaderCell>
                    <CTableHeaderCell className="text-end">G. Esperada</CTableHeaderCell>
                    <CTableHeaderCell className="text-end">G. Realizada</CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {caStats.breakdown.length === 0 ? (
                    <CTableRow key="ca-empty-row">
                      <CTableDataCell colSpan={7} className="text-center text-muted py-3">
                        No hay registros de esta línea.
                      </CTableDataCell>
                    </CTableRow>
                  ) : (
                    paginatedCaBreakdown.map((item, idx) => (
                      <CTableRow key={`${item.code || 'item'}-${(currentCaPage - 1) * PAGE_SIZE + idx}`}>
                        <CTableDataCell className="fw-semibold">{item.model}</CTableDataCell>
                        <CTableDataCell>
                          <CBadge color="secondary">{item.code}</CBadge>
                        </CTableDataCell>
                        <CTableDataCell className="text-center">{item.stock}</CTableDataCell>
                        <CTableDataCell className="text-center fw-bold text-primary">
                          {item.sold}
                        </CTableDataCell>
                        <CTableDataCell className="text-end text-danger">
                          COP {item.investment.toFixed(2)}
                        </CTableDataCell>
                        <CTableDataCell className="text-end text-success">
                          COP {item.expectedProfit.toFixed(2)}
                        </CTableDataCell>
                        <CTableDataCell className="text-end text-info fw-bold">
                          COP {item.realizedProfit.toFixed(2)}
                        </CTableDataCell>
                      </CTableRow>
                    ))
                  )}
                </CTableBody>
              </CTable>
              <TablePagination
                currentPage={currentCaPage}
                totalItems={caStats.breakdown.length}
                onPageChange={setCaPage}
              />
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      <CRow>
        <CCol md={6} className="mb-4">
          <CCard className="h-100 shadow-sm border-0">
            <CCardHeader className="bg-light">Últimas Facturas / Liquidaciones</CCardHeader>
            <CCardBody>
              <CTable hover responsive align="middle" className="mb-0">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>ID</CTableHeaderCell>
                    <CTableHeaderCell>Fecha</CTableHeaderCell>
                    <CTableHeaderCell>Método</CTableHeaderCell>
                    <CTableHeaderCell>Monto</CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {recentInvoices.map((inv, idx) => (
                    <CTableRow key={inv.invoice_id ? `${inv.invoice_id}-${idx}` : idx}>
                      <CTableDataCell>#{inv.invoice_id}</CTableDataCell>
                      <CTableDataCell>
                        {formatDate(inv.date_billing)}
                      </CTableDataCell>
                      <CTableDataCell>
                        <CBadge
                          color={
                            ['cash', 'efectivo'].includes((inv.payment_method || '').toLowerCase())
                              ? 'success'
                              : 'info'
                          }
                        >
                          {inv.payment_method}
                        </CBadge>
                      </CTableDataCell>
                      <CTableDataCell className="fw-semibold">
                        COP {Number(inv.amount_total).toFixed(2)}
                      </CTableDataCell>
                    </CTableRow>
                  ))}
                  {recentInvoices.length === 0 && (
                    <CTableRow key="recent-invoices-empty-row">
                      <CTableDataCell colSpan={4} className="text-center text-muted">
                        No hay facturas recientes
                      </CTableDataCell>
                    </CTableRow>
                  )}
                </CTableBody>
              </CTable>
            </CCardBody>
          </CCard>
        </CCol>

        <CCol md={6} className="mb-4">
          <CCard className="h-100 shadow-sm border-0">
            <CCardHeader className="text-danger fw-semibold bg-light">
              Alertas: Stock Bajo en Almacén (≤ 5)
            </CCardHeader>
            <CCardBody>
              <CTable hover responsive align="middle" className="mb-0">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>Modelo</CTableHeaderCell>
                    <CTableHeaderCell>Almacén</CTableHeaderCell>
                    <CTableHeaderCell>Pendiente</CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {paginatedLowStock.map((bag, idx) => (
                    <CTableRow key={bag.bag_id ? `${bag.bag_id}-${idx}` : idx}>
                      <CTableDataCell>{bag.model_name}</CTableDataCell>
                      <CTableDataCell>
                        <CBadge color="danger" shape="rounded-pill">
                          {bag.warehouse_stock}
                        </CBadge>
                      </CTableDataCell>
                      <CTableDataCell>{bag.consigned_stock}</CTableDataCell>
                    </CTableRow>
                  ))}
                  {lowStockBags.length === 0 && (
                    <CTableRow key="low-stock-empty-row">
                      <CTableDataCell colSpan={3} className="text-center text-muted">
                        No hay productos con stock bajo
                      </CTableDataCell>
                    </CTableRow>
                  )}
                </CTableBody>
              </CTable>
              <TablePagination
                currentPage={currentLowStockPage}
                totalItems={lowStockBags.length}
                onPageChange={setLowStockPage}
              />
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      {alertData && (
        <AlertMessage
          response={alertData.response}
          type={alertData.type}
          onClose={() => setAlertData(null)}
        />
      )}
    </div>
  )
}

export default Dashboard