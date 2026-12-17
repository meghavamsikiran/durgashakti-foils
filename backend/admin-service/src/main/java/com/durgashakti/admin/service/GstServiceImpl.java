package com.durgashakti.admin.service;

import com.durgashakti.common.entity.Order;
import com.durgashakti.admin.repository.AdminOrderRepository;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;

/**
 * GSTR-1 export for a tax period.
 *
 * Sheets follow the GSTR-1 offline-tool sections that apply to this B2C store:
 *  - B2CS: taxable value and tax by place of supply and rate (intra-state = CGST+SGST, inter-state = IGST)
 *  - HSN: HSN-wise summary
 *  - Invoices: invoice-level detail used to build the above (for reconciliation)
 *  - CDNUR: credit notes for refunds issued in the period
 * Only billable orders are included: cancelled/failed orders and unpaid online orders are excluded.
 * Amounts mirror the tax invoice: taxable value = item price x qty, tax = item CGST+SGST.
 */
@Service
public class GstServiceImpl implements GstService {

    static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final String SUPPLIER_STATE = "Telangana";
    private static final String DEFAULT_HSN = "76071991";
    private static final Set<String> EXCLUDED_ORDER_STATUSES = Set.of("cancelled", "failed", "payment_failed", "pending_payment");
    private static final Set<String> REFUNDED_PAYMENT = Set.of("refunded");

    private final AdminOrderRepository orderRepository;
    private final JdbcTemplate jdbcTemplate;

    public GstServiceImpl(AdminOrderRepository orderRepository, JdbcTemplate jdbcTemplate) {
        this.orderRepository = orderRepository;
        this.jdbcTemplate = jdbcTemplate;
    }

    /** Resolves the UI filter (day / month / year / range) to a half-open [from, to) window in IST. */
    public static OffsetDateTime[] resolvePeriod(String filterType, String day, String month, String year,
                                                 String startDate, String endDate) {
        String type = filterType == null ? "month" : filterType.toLowerCase(Locale.ROOT);
        try {
            switch (type) {
                case "day": {
                    LocalDate d = LocalDate.parse(day);
                    return new OffsetDateTime[]{d.atStartOfDay(IST).toOffsetDateTime(), d.plusDays(1).atStartOfDay(IST).toOffsetDateTime()};
                }
                case "year": {
                    int y = Integer.parseInt(year);
                    return new OffsetDateTime[]{LocalDate.of(y, 1, 1).atStartOfDay(IST).toOffsetDateTime(),
                            LocalDate.of(y + 1, 1, 1).atStartOfDay(IST).toOffsetDateTime()};
                }
                case "range": {
                    OffsetDateTime from = parseFlexible(startDate, false);
                    OffsetDateTime to = parseFlexible(endDate, true);
                    if (!to.isAfter(from)) throw new IllegalArgumentException("End date must be after start date");
                    return new OffsetDateTime[]{from, to};
                }
                case "month":
                default: {
                    YearMonth ym = month != null && !month.isBlank() ? YearMonth.parse(month) : YearMonth.now(IST);
                    return new OffsetDateTime[]{ym.atDay(1).atStartOfDay(IST).toOffsetDateTime(),
                            ym.plusMonths(1).atDay(1).atStartOfDay(IST).toOffsetDateTime()};
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid tax period: " + e.getMessage());
        }
    }

    private static OffsetDateTime parseFlexible(String value, boolean endOfDay) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException("Start and end dates are required");
        if (value.length() <= 10) {
            LocalDate d = LocalDate.parse(value);
            return (endOfDay ? d.plusDays(1) : d).atStartOfDay(IST).toOffsetDateTime();
        }
        // datetime-local values ("2026-11-01T10:30") are IST wall-clock times
        OffsetDateTime t = java.time.LocalDateTime.parse(value.length() == 16 ? value + ":00" : value).atZone(IST).toOffsetDateTime();
        // An end time like 23:59 means "through that minute"; the window end is exclusive.
        return endOfDay && value.length() == 16 ? t.plusMinutes(1) : t;
    }

    @Override
    public byte[] exportGstReport(OffsetDateTime from, OffsetDateTime to, String format) throws IOException {
        List<Order> all = orderRepository.findAll();
        List<InvoiceRow> invoices = new ArrayList<>();
        List<InvoiceRow> creditNotes = new ArrayList<>();

        for (Order o : all) {
            String status = lower(o.getOrderStatus());
            if (o.getCreatedAt() != null && inPeriod(o.getCreatedAt(), from, to) && isBillable(o, status)) {
                invoices.add(toRow(o));
            }
            // Refunds are reported as credit notes in the period the refund was recorded.
            if (REFUNDED_PAYMENT.contains(lower(o.getPaymentStatus())) && o.getUpdatedAt() != null
                    && inPeriod(o.getUpdatedAt(), from, to) && !EXCLUDED_ORDER_STATUSES.contains(status)) {
                creditNotes.add(toRow(o));
            }
        }
        invoices.sort(Comparator.comparing(r -> r.date));

        if ("csv".equalsIgnoreCase(format)) {
            return invoicesCsv(invoices).getBytes(StandardCharsets.UTF_8);
        }

        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            CellStyle bold = wb.createCellStyle();
            Font f = wb.createFont();
            f.setBold(true);
            bold.setFont(f);

            Sheet summary = wb.createSheet("Summary");
            String gstin = supplierGstin();
            String[][] meta = {
                    {"Supplier GSTIN", gstin},
                    {"Supplier state", SUPPLIER_STATE + " (36)"},
                    {"Period from (IST)", from.atZoneSameInstant(IST).toLocalDateTime().toString()},
                    {"Period to (IST, exclusive)", to.atZoneSameInstant(IST).toLocalDateTime().toString()},
                    {"Invoices", String.valueOf(invoices.size())},
                    {"Taxable value", fmt(invoices.stream().mapToDouble(r -> r.taxable).sum())},
                    {"Total tax", fmt(invoices.stream().mapToDouble(r -> r.cgst + r.sgst + r.igst).sum())},
                    {"Credit notes", String.valueOf(creditNotes.size())},
                    {"Note", "Excludes cancelled, failed and unpaid online orders. Shipping charges are not taxed on the store's invoices; confirm treatment with your CA."}
            };
            for (int i = 0; i < meta.length; i++) {
                Row r = summary.createRow(i);
                Cell k = r.createCell(0);
                k.setCellValue(meta[i][0]);
                k.setCellStyle(bold);
                r.createCell(1).setCellValue(meta[i][1]);
            }

            // B2CS: grouped by place of supply and rate
            Map<String, double[]> b2cs = new TreeMap<>();
            for (InvoiceRow r : invoices) {
                String key = r.placeOfSupply + "|" + r.rate;
                double[] acc = b2cs.computeIfAbsent(key, k -> new double[4]);
                acc[0] += r.taxable; acc[1] += r.igst; acc[2] += r.cgst; acc[3] += r.sgst;
            }
            Sheet b2 = wb.createSheet("b2cs");
            header(b2, bold, "Type", "Place Of Supply", "Rate", "Applicable % of Tax Rate", "Taxable Value",
                    "Integrated Tax", "Central Tax", "State/UT Tax", "Cess Amount", "E-Commerce GSTIN");
            int i = 1;
            for (Map.Entry<String, double[]> e : b2cs.entrySet()) {
                String[] parts = e.getKey().split("\\|");
                double[] a = e.getValue();
                Row row = b2.createRow(i++);
                row.createCell(0).setCellValue("OE");
                row.createCell(1).setCellValue(parts[0]);
                row.createCell(2).setCellValue(Double.parseDouble(parts[1]));
                row.createCell(3).setCellValue("");
                row.createCell(4).setCellValue(round(a[0]));
                row.createCell(5).setCellValue(round(a[1]));
                row.createCell(6).setCellValue(round(a[2]));
                row.createCell(7).setCellValue(round(a[3]));
                row.createCell(8).setCellValue(0);
                row.createCell(9).setCellValue("");
            }

            // HSN summary
            Map<String, double[]> hsn = new TreeMap<>();
            for (InvoiceRow r : invoices) {
                for (ItemLine l : r.lines) {
                    double[] acc = hsn.computeIfAbsent(l.hsn, k -> new double[6]);
                    acc[0] += l.qty; acc[1] += l.taxable + l.tax; acc[2] += l.taxable;
                    if (r.interState) acc[3] += l.tax; else { acc[4] += l.tax / 2; acc[5] += l.tax / 2; }
                }
            }
            Sheet hs = wb.createSheet("hsn");
            header(hs, bold, "HSN", "Description", "UQC", "Total Quantity", "Total Value", "Taxable Value",
                    "Integrated Tax Amount", "Central Tax Amount", "State/UT Tax Amount", "Cess Amount");
            i = 1;
            for (Map.Entry<String, double[]> e : hsn.entrySet()) {
                double[] a = e.getValue();
                Row row = hs.createRow(i++);
                row.createCell(0).setCellValue(e.getKey());
                row.createCell(1).setCellValue(DEFAULT_HSN.equals(e.getKey()) ? "Aluminium foil" : "");
                row.createCell(2).setCellValue("ROL-ROLLS");
                row.createCell(3).setCellValue(a[0]);
                row.createCell(4).setCellValue(round(a[1]));
                row.createCell(5).setCellValue(round(a[2]));
                row.createCell(6).setCellValue(round(a[3]));
                row.createCell(7).setCellValue(round(a[4]));
                row.createCell(8).setCellValue(round(a[5]));
                row.createCell(9).setCellValue(0);
            }

            writeInvoiceSheet(wb.createSheet("invoices"), bold, invoices, "Invoice Number", "Invoice Date");
            writeInvoiceSheet(wb.createSheet("cdnur"), bold, creditNotes, "Original Invoice Number", "Refund Recorded On");

            wb.write(out);
            return out.toByteArray();
        }
    }

    private void writeInvoiceSheet(Sheet s, CellStyle bold, List<InvoiceRow> rows, String noLabel, String dateLabel) {
        header(s, bold, noLabel, dateLabel, "Customer", "Place Of Supply", "Rate", "Taxable Value",
                "Integrated Tax", "Central Tax", "State/UT Tax", "Shipping (untaxed)", "Invoice Value", "Payment Status", "Order Status");
        int i = 1;
        for (InvoiceRow r : rows) {
            Row row = s.createRow(i++);
            row.createCell(0).setCellValue(r.number);
            row.createCell(1).setCellValue(r.date.atZoneSameInstant(IST).toLocalDate().toString());
            row.createCell(2).setCellValue(r.customer);
            row.createCell(3).setCellValue(r.placeOfSupply);
            row.createCell(4).setCellValue(r.rate);
            row.createCell(5).setCellValue(round(r.taxable));
            row.createCell(6).setCellValue(round(r.igst));
            row.createCell(7).setCellValue(round(r.cgst));
            row.createCell(8).setCellValue(round(r.sgst));
            row.createCell(9).setCellValue(round(r.shipping));
            row.createCell(10).setCellValue(round(r.total));
            row.createCell(11).setCellValue(r.paymentStatus);
            row.createCell(12).setCellValue(r.orderStatus);
        }
    }

    private String invoicesCsv(List<InvoiceRow> rows) {
        StringBuilder sb = new StringBuilder("Invoice Number,Invoice Date,Customer,Place Of Supply,Rate,Taxable Value,Integrated Tax,Central Tax,State/UT Tax,Shipping (untaxed),Invoice Value,Payment Status,Order Status\n");
        for (InvoiceRow r : rows) {
            sb.append(csv(r.number)).append(',').append(r.date.atZoneSameInstant(IST).toLocalDate()).append(',')
              .append(csv(r.customer)).append(',').append(csv(r.placeOfSupply)).append(',').append(r.rate).append(',')
              .append(fmt(r.taxable)).append(',').append(fmt(r.igst)).append(',').append(fmt(r.cgst)).append(',')
              .append(fmt(r.sgst)).append(',').append(fmt(r.shipping)).append(',').append(fmt(r.total)).append(',')
              .append(csv(r.paymentStatus)).append(',').append(csv(r.orderStatus)).append('\n');
        }
        return sb.toString();
    }

    static boolean isBillable(Order o, String orderStatus) {
        if (EXCLUDED_ORDER_STATUSES.contains(orderStatus)) return false;
        String pay = lower(o.getPaymentStatus());
        String method = lower(o.getPaymentMethod());
        if ("cod".equals(method)) {
            // Cash on delivery is only a completed supply once delivered (or later in the flow).
            return Set.of("delivered", "return_requested", "return_approved", "return_rejected", "return_expired", "refunded").contains(orderStatus);
        }
        return !(pay.isEmpty() || pay.equals("pending") || pay.equals("failed") || pay.equals("unpaid") || pay.equals("pending_payment"));
    }

    @SuppressWarnings("unchecked")
    private InvoiceRow toRow(Order o) {
        InvoiceRow r = new InvoiceRow();
        r.number = o.getOrderNumber();
        r.date = o.getCreatedAt() != null ? o.getCreatedAt() : OffsetDateTime.now();
        r.customer = o.getCustomerName() != null ? o.getCustomerName() : "";
        Map<String, Object> addr = o.getShippingAddress();
        String state = addr != null && addr.get("state") != null ? String.valueOf(addr.get("state")).trim() : SUPPLIER_STATE;
        r.placeOfSupply = state.isEmpty() ? SUPPLIER_STATE : state;
        r.interState = !SUPPLIER_STATE.equalsIgnoreCase(r.placeOfSupply);
        double tax = 0, taxable = 0;
        if (o.getItems() != null) {
            for (Map<String, Object> it : o.getItems()) {
                double price = num(it.get("price"));
                double qty = num(it.getOrDefault("quantity", 1));
                double lineTax = num(it.get("cgst")) + num(it.get("sgst"));
                ItemLine l = new ItemLine();
                l.hsn = it.get("hsn") != null && !String.valueOf(it.get("hsn")).isBlank() ? String.valueOf(it.get("hsn")) : DEFAULT_HSN;
                l.qty = qty;
                l.taxable = price * qty;
                l.tax = lineTax;
                r.lines.add(l);
                taxable += l.taxable;
                tax += lineTax;
            }
        }
        double discount = o.getDiscountAmount() != null ? o.getDiscountAmount().doubleValue() : 0;
        r.taxable = Math.max(0, taxable - discount);
        if (r.interState) { r.igst = tax; } else { r.cgst = tax / 2; r.sgst = tax / 2; }
        r.total = o.getTotalAmount() != null ? o.getTotalAmount().doubleValue() : r.taxable + tax;
        r.shipping = Math.max(0, round(r.total - r.taxable - tax));
        r.rate = r.taxable > 0 ? Math.round(tax / r.taxable * 100) : 18;
        r.paymentStatus = o.getPaymentStatus() != null ? o.getPaymentStatus() : "";
        r.orderStatus = o.getOrderStatus() != null ? o.getOrderStatus() : "";
        return r;
    }

    private String supplierGstin() {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList("SELECT value FROM settings WHERE key = 'company_profile'");
            if (!rows.isEmpty() && rows.get(0).get("value") != null) {
                String v = String.valueOf(rows.get(0).get("value"));
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"gstNumber\"\\s*:\\s*\"([^\"]+)\"").matcher(v);
                if (m.find()) return m.group(1);
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static void header(Sheet s, CellStyle bold, String... cols) {
        Row h = s.createRow(0);
        for (int i = 0; i < cols.length; i++) {
            Cell c = h.createCell(i);
            c.setCellValue(cols[i]);
            c.setCellStyle(bold);
        }
    }

    private static boolean inPeriod(OffsetDateTime t, OffsetDateTime from, OffsetDateTime to) {
        return !t.isBefore(from) && t.isBefore(to);
    }

    private static String lower(String s) { return s == null ? "" : s.trim().toLowerCase(Locale.ROOT); }
    private static double num(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try { return o == null ? 0 : Double.parseDouble(o.toString()); } catch (NumberFormatException e) { return 0; }
    }
    private static double round(double v) { return Math.round(v * 100.0) / 100.0; }
    private static String fmt(double v) { return String.format(Locale.ROOT, "%.2f", round(v)); }
    private static String csv(String v) {
        if (v == null) return "";
        return v.contains(",") || v.contains("\"") ? "\"" + v.replace("\"", "\"\"") + "\"" : v;
    }

    static final class ItemLine { String hsn; double qty, taxable, tax; }

    static final class InvoiceRow {
        String number, customer, placeOfSupply, paymentStatus, orderStatus;
        OffsetDateTime date;
        boolean interState;
        double taxable, cgst, sgst, igst, shipping, total;
        long rate;
        final List<ItemLine> lines = new ArrayList<>();
    }
}
