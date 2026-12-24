package furniture.repository;

import furniture.util.AdvancedSearch;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import furniture.model.admin.supplier.CreateReceiptRequest;
import furniture.model.admin.supplier.PurchaseReceiptItemDto;
import furniture.model.admin.supplier.PurchaseReceiptSummaryDto;
import furniture.model.admin.supplier.SupplierRequest;
import furniture.model.admin.supplier.SupplierResponse;
import jakarta.annotation.PostConstruct;

// SQL nhà cung cấp, phiếu, chi tiết phiếu và tăng kho sau khi hoàn tất.
@Repository
public class AdminSupplierRepository {

    // Ô tìm kiếm nâng cao của trang (tham số adv_*) → biểu thức SQL cố định.
    private static final Map<String, AdvancedSearch.Field> ADV_FIELDS = Map.of(
            "adv_name", AdvancedSearch.text("s.name"),
            "adv_phone", AdvancedSearch.text("s.phone"),
            "adv_email", AdvancedSearch.text("s.email"),
            "adv_address", AdvancedSearch.text("s.address"));

    private static final Logger log = LoggerFactory.getLogger(AdminSupplierRepository.class);
    private final JdbcTemplate jdbcTemplate;

    public AdminSupplierRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // Đồng bộ bộ sinh ID với dữ liệu nhập sẵn để lượt ghi mới tránh trùng mã.
    @PostConstruct
    public void syncSequence() {
        try {
            jdbcTemplate.execute("SELECT setval(pg_get_serial_sequence('public.suppliers', 'id'), COALESCE((SELECT MAX(id) FROM public.suppliers), 1))");
            log.info("Đã đồng bộ sequence cho public.suppliers");
        } catch (Exception e) {
            log.warn("Lưu ý đồng bộ sequence public.suppliers: {}", e.getMessage());
        }
        try {
            jdbcTemplate.execute("SELECT setval(pg_get_serial_sequence('public.purchase_receipts', 'id'), COALESCE((SELECT MAX(id) FROM public.purchase_receipts), 1))");
            log.info("Đã đồng bộ sequence cho public.purchase_receipts");
        } catch (Exception e) {
            log.warn("Lưu ý đồng bộ sequence public.purchase_receipts: {}", e.getMessage());
        }
    }

    // Lấy ID được DB sinh sau câu INSERT qua KeyHolder.
    private Long extractId(KeyHolder keyHolder) {
        Map<String, Object> keys = keyHolder.getKeys();
        if (keys != null) {
            for (Map.Entry<String, Object> entry : keys.entrySet()) {
                if ("id".equalsIgnoreCase(entry.getKey()) && entry.getValue() instanceof Number num) {
                    return num.longValue();
                }
            }
        }
        try {
            Number key = keyHolder.getKey();
            return key != null ? key.longValue() : null;
        } catch (Exception e) {
            return null;
        }
    }

    // Lấy danh sách nhà cung cấp kèm số phiếu đã lập.
    public List<SupplierResponse> findAllWithReceiptCount(String search, Map<String, String> adv) {
        StringBuilder sql = new StringBuilder("""
                SELECT s.id, s.name, s.phone, s.email, s.address,
                       COUNT(pr.id) AS total_receipts_count,
                       COALESCE(SUM(pr.total_amount), 0) AS total_receipt_value
                FROM public.suppliers s
                LEFT JOIN public.purchase_receipts pr ON pr.supplier_id = s.id
                """);

        List<Object> params = new ArrayList<>();
        sql.append(" WHERE 1=1 ");
        if (search != null && !search.trim().isEmpty()) {
            sql.append("""
                     AND (LOWER(s.name) LIKE LOWER(?)
                       OR s.phone LIKE ?
                       OR LOWER(s.email) LIKE LOWER(?)
                       OR LOWER(s.address) LIKE LOWER(?))
                    """);
            String pattern = "%" + search.trim() + "%";
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
        }

        AdvancedSearch.append(sql, params, adv, ADV_FIELDS);
        sql.append("""
                GROUP BY s.id, s.name, s.phone, s.email, s.address
                ORDER BY s.id ASC
                """);

        return jdbcTemplate.query(sql.toString(), (rs, rowNum) -> new SupplierResponse(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("phone"),
                rs.getString("email"),
                rs.getString("address"),
                rs.getLong("total_receipts_count"),
                rs.getBigDecimal("total_receipt_value")
        ), params.toArray());
    }

    // Đọc thông tin và số liệu liên quan của một nhà cung cấp.
    public SupplierResponse findById(Long id) {
        String sql = """
                SELECT s.id, s.name, s.phone, s.email, s.address,
                       COUNT(pr.id) AS total_receipts_count,
                       COALESCE(SUM(pr.total_amount), 0) AS total_receipt_value
                FROM public.suppliers s
                LEFT JOIN public.purchase_receipts pr ON pr.supplier_id = s.id
                WHERE s.id = ?
                GROUP BY s.id, s.name, s.phone, s.email, s.address
                """;

        List<SupplierResponse> list = jdbcTemplate.query(sql, (rs, rowNum) -> new SupplierResponse(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("phone"),
                rs.getString("email"),
                rs.getString("address"),
                rs.getLong("total_receipts_count"),
                rs.getBigDecimal("total_receipt_value")
        ), id);

        return list.isEmpty() ? null : list.get(0);
    }

    // Kiểm tra trùng tên nhà cung cấp trước khi tạo.
    public boolean existsByName(String name) {
        if (name == null || name.trim().isEmpty()) return false;
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.suppliers WHERE LOWER(name) = LOWER(?)",
                Integer.class,
                name.trim()
        );
        return count != null && count > 0;
    }

    // Kiểm tra trùng tên khi bỏ qua hồ sơ đang sửa.
    public boolean existsByNameExcludingId(String name, Long id) {
        if (name == null || name.trim().isEmpty()) return false;
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.suppliers WHERE LOWER(name) = LOWER(?) AND id != ?",
                Integer.class,
                name.trim(),
                id
        );
        return count != null && count > 0;
    }

    // Kiểm tra ID nhà cung cấp còn tồn tại.
    public boolean existsById(Long id) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.suppliers WHERE id = ?",
                Integer.class,
                id
        );
        return count != null && count > 0;
    }

    // Đếm phiếu đã liên kết trước khi cho phép xóa nhà cung cấp.
    public Long countReceiptsBySupplierId(Long supplierId) {
        Long count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.purchase_receipts WHERE supplier_id = ?",
                Long.class,
                supplierId
        );
        return count != null ? count : 0L;
    }

    // Ghi hồ sơ nhà cung cấp và trả mã mới.
    public Long insertSupplier(SupplierRequest req) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.suppliers (name, phone, email, address) VALUES (?, ?, ?, ?)",
                    new String[]{"id"}
            );
            ps.setString(1, req.name().trim());
            ps.setString(2, req.phone() != null && !req.phone().trim().isEmpty() ? req.phone().trim() : null);
            ps.setString(3, req.email() != null && !req.email().trim().isEmpty() ? req.email().trim() : null);
            ps.setString(4, req.address() != null && !req.address().trim().isEmpty() ? req.address().trim() : null);
            return ps;
        }, keyHolder);

        return extractId(keyHolder);
    }

    // Lưu thông tin liên hệ và tên đã được kiểm tra.
    public void updateSupplier(Long id, SupplierRequest req) {
        jdbcTemplate.update(
                "UPDATE public.suppliers SET name = ?, phone = ?, email = ?, address = ? WHERE id = ?",
                req.name().trim(),
                req.phone() != null && !req.phone().trim().isEmpty() ? req.phone().trim() : null,
                req.email() != null && !req.email().trim().isEmpty() ? req.email().trim() : null,
                req.address() != null && !req.address().trim().isEmpty() ? req.address().trim() : null,
                id
        );
    }

    // Xóa bản ghi sau khi tầng nghiệp vụ kiểm tra dữ liệu liên quan.
    public void deleteSupplier(Long id) {
        jdbcTemplate.update("DELETE FROM public.suppliers WHERE id = ?", id);
    }

    // Liệt kê các phiếu thuộc một nhà cung cấp.
    public List<PurchaseReceiptSummaryDto> findReceiptsBySupplierId(Long supplierId) {
        String sql = """
                SELECT pr.id, pr.supplier_id, pr.staff_id,
                       COALESCE(creator.username, st.full_name, u.username, 'Nhân viên #' || pr.staff_id) AS staff_name,
                       pr.receipt_date, pr.status, pr.total_amount,
                       COUNT(pri.product_id) AS total_items_count
                FROM public.purchase_receipts pr
                LEFT JOIN public.staff st ON st.id = pr.staff_id
                LEFT JOIN public.users u ON u.id = st.user_id
                LEFT JOIN public.users creator ON creator.id = pr.created_by
                LEFT JOIN public.purchase_receipt_items pri ON pri.purchase_receipt_id = pr.id
                WHERE pr.supplier_id = ?
                GROUP BY pr.id, pr.supplier_id, pr.staff_id, st.full_name, u.username, creator.username, pr.receipt_date, pr.status, pr.total_amount
                ORDER BY pr.receipt_date DESC, pr.id DESC
                """;

        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp ts = rs.getTimestamp("receipt_date");
            LocalDateTime date = ts != null ? ts.toLocalDateTime() : null;
            return new PurchaseReceiptSummaryDto(
                    rs.getLong("id"),
                    rs.getLong("supplier_id"),
                    rs.getLong("staff_id"),
                    rs.getString("staff_name"),
                    date,
                    rs.getString("status"),
                    rs.getBigDecimal("total_amount"),
                    rs.getInt("total_items_count")
            );
        }, supplierId);
    }

    // Đọc các sản phẩm, số lượng và giá nhập đã ghi cho phiếu.
    public List<PurchaseReceiptItemDto> findReceiptItemsByReceiptId(Long receiptId) {
        String sql = """
                SELECT pri.purchase_receipt_id, pri.product_id,
                       COALESCE(p.name, 'Sản phẩm #' || pri.product_id) AS product_name,
                       COALESCE(p.unit, 'cái') AS unit,
                       pri.quantity, pri.unit_price, pri.amount
                FROM public.purchase_receipt_items pri
                LEFT JOIN public.products p ON p.id = pri.product_id
                WHERE pri.purchase_receipt_id = ?
                ORDER BY pri.product_id ASC
                """;

        return jdbcTemplate.query(sql, (rs, rowNum) -> new PurchaseReceiptItemDto(
                rs.getLong("purchase_receipt_id"),
                rs.getLong("product_id"),
                rs.getString("product_name"),
                rs.getString("unit"),
                rs.getInt("quantity"),
                rs.getBigDecimal("unit_price"),
                rs.getBigDecimal("amount")
        ), receiptId);
    }

    // Tạo bản ghi phiếu và các dòng hàng dùng khi kiểm đếm.
    public Long insertPurchaseReceipt(Long supplierId, Long staffId, String status, List<CreateReceiptRequest.ReceiptItemRequest> items) {
        String receiptStatus = status != null && !status.trim().isEmpty() ? status.trim().toUpperCase() : "PENDING";
        if (!List.of("PENDING", "COMPLETED", "CANCELLED").contains(receiptStatus)) {
            receiptStatus = "PENDING";
        }

        BigDecimal calculatedTotal = BigDecimal.ZERO;
        if (items != null) {
            for (CreateReceiptRequest.ReceiptItemRequest item : items) {
                if (item.quantity() != null && item.unitPrice() != null) {
                    calculatedTotal = calculatedTotal.add(item.unitPrice().multiply(BigDecimal.valueOf(item.quantity())));
                }
            }
        }

        final BigDecimal finalTotal = calculatedTotal;
        final String finalStatus = receiptStatus;

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.purchase_receipts (supplier_id, staff_id, receipt_date, status, total_amount) VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?)",
                    new String[]{"id"}
            );
            ps.setLong(1, supplierId);
            ps.setLong(2, staffId);
            ps.setString(3, finalStatus);
            ps.setBigDecimal(4, finalTotal);
            return ps;
        }, keyHolder);

        Long receiptId = extractId(keyHolder);
        if (receiptId == null) {
            throw new IllegalStateException("Không thể tạo phiếu nhập kho: không lấy được mã sinh tự động.");
        }

        if (items != null) {
            for (CreateReceiptRequest.ReceiptItemRequest item : items) {
                if (item.productId() != null && item.quantity() != null && item.quantity() > 0) {
                    BigDecimal unitPrice = item.unitPrice() != null ? item.unitPrice() : BigDecimal.ZERO;
                    BigDecimal amount = unitPrice.multiply(BigDecimal.valueOf(item.quantity()));
                    jdbcTemplate.update(
                            "INSERT INTO public.purchase_receipt_items (purchase_receipt_id, product_id, quantity, unit_price, amount) VALUES (?, ?, ?, ?, ?)",
                            receiptId,
                            item.productId(),
                            item.quantity(),
                            unitPrice,
                            amount
                    );

                    // Nếu trạng thái là COMPLETED, tự động cộng tồn kho sản phẩm
                    if ("COMPLETED".equals(finalStatus)) {
                        jdbcTemplate.update(
                                "UPDATE public.products SET quantity = quantity + ? WHERE id = ?",
                                item.quantity(),
                                item.productId()
                        );
                    }
                }
            }
        }

        return receiptId;
    }

    // Lưu tài khoản đã tạo phiếu để xác định người phụ trách kiểm đếm.
    public void recordReceiptCreator(Long receiptId, Long userId) {
        jdbcTemplate.update("UPDATE public.purchase_receipts SET created_by = ? WHERE id = ?", userId, receiptId);
    }

    // Kiểm tra mã sản phẩm của dòng nhập có trong kho dữ liệu.
    public boolean productExists(Long id) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject("SELECT EXISTS (SELECT 1 FROM public.products WHERE id = ?)", Boolean.class, id));
    }

    // Kiểm tra hồ sơ nhân viên được gắn vào phiếu.
    public boolean staffExists(Long id) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject("SELECT EXISTS (SELECT 1 FROM public.staff WHERE id = ?)", Boolean.class, id));
    }

    // Đọc trạng thái phiếu theo nhà cung cấp và khóa dòng khi được yêu cầu.
    public String getReceiptStatus(Long supplierId, Long receiptId, boolean lock) throws IllegalArgumentException {
        var statuses = jdbcTemplate.queryForList(
                "SELECT status FROM public.purchase_receipts WHERE supplier_id = ? AND id = ?" + (lock ? " FOR UPDATE" : ""),
                String.class, supplierId, receiptId);
        if (statuses.isEmpty()) {
            throw new IllegalArgumentException("Không tìm thấy phiếu nhập kho của nhà cung cấp này.");
        }
        return statuses.get(0);
    }

    // Đổi trạng thái phiếu hợp lệ và cộng tồn khi chuyển sang COMPLETED.
    public void updateReceiptStatus(Long supplierId, Long receiptId, String newStatus) throws IllegalArgumentException {
        String status = newStatus != null ? newStatus.trim().toUpperCase(Locale.ROOT) : "";
        if (!List.of("PENDING", "COMPLETED", "CANCELLED").contains(status)) {
            throw new IllegalArgumentException("Trạng thái không hợp lệ: " + newStatus);
        }

        // Khóa phiếu đến cuối transaction để hai yêu cầu duyệt không cùng cộng kho.
        String currentStatus = getReceiptStatus(supplierId, receiptId, true);

        if (currentStatus.equals(status)) {
            return;
        }
        if (!"PENDING".equals(currentStatus)) {
            throw new IllegalArgumentException("Phiếu đã hoàn tất hoặc đã hủy không được thay đổi trạng thái.");
        }

        // Cập nhật trạng thái
        jdbcTemplate.update("UPDATE public.purchase_receipts SET status = ? WHERE id = ?", status, receiptId);

        // Nếu chuyển từ PENDING -> COMPLETED, cộng dồn vào kho
        if ("PENDING".equals(currentStatus) && "COMPLETED".equals(status)) {
            List<PurchaseReceiptItemDto> items = findReceiptItemsByReceiptId(receiptId);
            for (PurchaseReceiptItemDto item : items) {
                jdbcTemplate.update(
                        "UPDATE public.products SET quantity = quantity + ? WHERE id = ?",
                        item.quantity(),
                        item.productId()
                );
            }
        }
    }
}
