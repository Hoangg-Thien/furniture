package furniture.repository;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import furniture.model.admin.promotion.CreateOrderDiscountRequest;
import furniture.model.admin.promotion.CreateProductDiscountRequest;
import furniture.model.admin.promotion.CreateProgramRequest;
import furniture.model.admin.promotion.CreateVoucherRequest;
import furniture.model.admin.promotion.OrderDiscountDto;
import furniture.model.admin.promotion.ProductDiscountDto;
import furniture.model.admin.promotion.ProgramResponse;
import furniture.model.admin.promotion.VoucherDto;
import jakarta.annotation.PostConstruct;

// SQL chương trình, các mức giảm và vòng đời voucher.
@Repository
public class AdminPromotionRepository {

    private static final Logger log = LoggerFactory.getLogger(AdminPromotionRepository.class);
    private final JdbcTemplate jdbcTemplate;

    public AdminPromotionRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // Đồng bộ bộ sinh mã chương trình và voucher với dữ liệu đã nạp.
    @PostConstruct
    public void syncSequences() {
        try {
            jdbcTemplate.execute("SELECT setval(pg_get_serial_sequence('public.promotion_programs', 'id'), COALESCE((SELECT MAX(id) FROM public.promotion_programs), 1))");
            jdbcTemplate.execute("SELECT setval(pg_get_serial_sequence('public.product_discounts', 'id'), COALESCE((SELECT MAX(id) FROM public.product_discounts), 1))");
            jdbcTemplate.execute("SELECT setval(pg_get_serial_sequence('public.order_discounts', 'id'), COALESCE((SELECT MAX(id) FROM public.order_discounts), 1))");
            jdbcTemplate.execute("SELECT setval(pg_get_serial_sequence('public.vouchers', 'id'), COALESCE((SELECT MAX(id) FROM public.vouchers), 1))");
            log.info("Đã đồng bộ sequences cho promotion_programs, product_discounts, order_discounts, vouchers");
        } catch (Exception e) {
            log.warn("Lưu ý khi đồng bộ sequence khuyến mãi: {}", e.getMessage());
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

    // Truy vấn chương trình theo tên và trạng thái.
    public List<ProgramResponse> findAllPrograms(String search, String status) {
        StringBuilder sql = new StringBuilder("""
                SELECT pp.id, pp.name, pp.description, pp.start_date, pp.end_date, pp.status,
                       (SELECT COUNT(*) FROM public.product_discounts pd WHERE pd.promotion_program_id = pp.id) AS product_discounts_count,
                       (SELECT COUNT(*) FROM public.order_discounts od WHERE od.promotion_program_id = pp.id) AS order_discounts_count,
                       (SELECT COUNT(*) FROM public.vouchers v WHERE v.promotion_program_id = pp.id) AS vouchers_count,
                       (pp.status = 'ACTIVE' AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pp.start_date AND pp.end_date) AS is_currently_running
                FROM public.promotion_programs pp
                WHERE 1=1
                """);

        List<Object> params = new ArrayList<>();
        if (search != null && !search.trim().isEmpty()) {
            sql.append(" AND (LOWER(pp.name) LIKE LOWER(?) OR LOWER(COALESCE(pp.description, '')) LIKE LOWER(?))");
            String p = "%" + search.trim() + "%";
            params.add(p);
            params.add(p);
        }

        if (status != null && !status.trim().isEmpty() && !"ALL".equalsIgnoreCase(status)) {
            sql.append(" AND pp.status = ?");
            params.add(status.trim().toUpperCase());
        }

        sql.append(" ORDER BY pp.id DESC");

        return jdbcTemplate.query(sql.toString(), (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new ProgramResponse(
                    rs.getLong("id"),
                    rs.getString("name"),
                    rs.getString("description"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null,
                    rs.getString("status"),
                    rs.getInt("product_discounts_count"),
                    rs.getInt("order_discounts_count"),
                    rs.getInt("vouchers_count"),
                    rs.getBoolean("is_currently_running")
            );
        }, params.toArray());
    }

    // Đọc một chương trình theo mã.
    public ProgramResponse findById(Long id) {
        String sql = """
                SELECT pp.id, pp.name, pp.description, pp.start_date, pp.end_date, pp.status,
                       (SELECT COUNT(*) FROM public.product_discounts pd WHERE pd.promotion_program_id = pp.id) AS product_discounts_count,
                       (SELECT COUNT(*) FROM public.order_discounts od WHERE od.promotion_program_id = pp.id) AS order_discounts_count,
                       (SELECT COUNT(*) FROM public.vouchers v WHERE v.promotion_program_id = pp.id) AS vouchers_count,
                       (pp.status = 'ACTIVE' AND CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) BETWEEN pp.start_date AND pp.end_date) AS is_currently_running
                FROM public.promotion_programs pp
                WHERE pp.id = ?
                """;

        List<ProgramResponse> list = jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new ProgramResponse(
                    rs.getLong("id"),
                    rs.getString("name"),
                    rs.getString("description"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null,
                    rs.getString("status"),
                    rs.getInt("product_discounts_count"),
                    rs.getInt("order_discounts_count"),
                    rs.getInt("vouchers_count"),
                    rs.getBoolean("is_currently_running")
            );
        }, id);

        return list.isEmpty() ? null : list.get(0);
    }

    // Kiểm tra tên chương trình đã được dùng.
    public boolean existsByName(String name) {
        if (name == null || name.trim().isEmpty()) return false;
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.promotion_programs WHERE LOWER(name) = LOWER(?)",
                Integer.class,
                name.trim()
        );
        return count != null && count > 0;
    }

    // Kiểm tra trùng tên ngoài chương trình đang sửa.
    public boolean existsByNameExcludingId(String name, Long id) {
        if (name == null || name.trim().isEmpty()) return false;
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.promotion_programs WHERE LOWER(name) = LOWER(?) AND id != ?",
                Integer.class,
                name.trim(),
                id
        );
        return count != null && count > 0;
    }

    // Kiểm tra chương trình tồn tại trước khi thêm cấu hình.
    public boolean existsById(Long id) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.promotion_programs WHERE id = ?",
                Integer.class,
                id
        );
        return count != null && count > 0;
    }

    // Ghi chương trình mới và trả mã được cấp.
    public Long insertProgram(CreateProgramRequest req) {
        String status = req.status() != null && !req.status().trim().isEmpty()
                ? req.status().trim().toUpperCase()
                : "DRAFT";

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.promotion_programs (name, description, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)",
                    new String[]{"id"}
            );
            ps.setString(1, req.name().trim());
            ps.setString(2, req.description() != null && !req.description().trim().isEmpty() ? req.description().trim() : null);
            ps.setTimestamp(3, Timestamp.valueOf(req.startDate()));
            ps.setTimestamp(4, Timestamp.valueOf(req.endDate()));
            ps.setString(5, status);
            return ps;
        }, keyHolder);

        return extractId(keyHolder);
    }

    // Ghi tên, thời gian và các trường cấu hình của chương trình.
    public void updateProgram(Long id, CreateProgramRequest req) {
        String status = req.status() != null && !req.status().trim().isEmpty()
                ? req.status().trim().toUpperCase()
                : "DRAFT";

        jdbcTemplate.update("""
                UPDATE public.promotion_programs
                SET name = ?, description = ?, start_date = ?, end_date = ?, status = ?
                WHERE id = ?
                """,
                req.name().trim(),
                req.description() != null && !req.description().trim().isEmpty() ? req.description().trim() : null,
                Timestamp.valueOf(req.startDate()),
                Timestamp.valueOf(req.endDate()),
                status,
                id
        );
    }

    // Ghi trạng thái mới của chương trình.
    public void updateProgramStatus(Long id, String status) {
        String validStatus = status != null ? status.trim().toUpperCase() : "DRAFT";
        jdbcTemplate.update("UPDATE public.promotion_programs SET status = ? WHERE id = ?", validStatus, id);
    }

    // Tạm ngưng chiến dịch ACTIVE đã hết hạn; nếu không còn chiến dịch ACTIVE nào trong hạn thì giữ lại cái kết thúc muộn nhất.
    public int pauseExpiredPrograms() {
        return jdbcTemplate.update("""
                UPDATE public.promotion_programs p SET status = 'INACTIVE'
                WHERE p.status = 'ACTIVE'
                  AND p.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                  AND (EXISTS (SELECT 1 FROM public.promotion_programs a WHERE a.status = 'ACTIVE'
                               AND a.end_date >= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP))
                       OR p.id <> (SELECT a.id FROM public.promotion_programs a WHERE a.status = 'ACTIVE'
                                   ORDER BY a.end_date DESC, a.id DESC LIMIT 1))
                """);
    }

    // Xóa chương trình theo ID sau khi service kiểm tra ràng buộc.
    public int deleteProgram(Long id) {
        return jdbcTemplate.update("""
                DELETE FROM public.promotion_programs p WHERE p.id = ?
                AND NOT EXISTS (
                    SELECT 1 FROM public.vouchers v
                    WHERE v.promotion_program_id = p.id
                    AND (v.used_quantity > 0 OR EXISTS (SELECT 1 FROM public.orders o WHERE o.voucher_id = v.id))
                )
                """, id);
    }

    // -------------------------------------------------------------
    // Product Discounts
    // -------------------------------------------------------------
    public List<ProductDiscountDto> findProductDiscountsByProgramId(Long programId) {
        String sql = """
                SELECT pd.id, pd.promotion_program_id, pd.product_id,
                       p.name AS product_name, p.image_url, COALESCE(p.unit, 'cái') AS unit,
                       p.selling_price, pd.discount_percent,
                       p.selling_price - ROUND(p.selling_price * pd.discount_percent / 100, 0) AS discounted_price,
                       pd.start_date, pd.end_date
                FROM public.product_discounts pd
                JOIN public.products p ON p.id = pd.product_id
                WHERE pd.promotion_program_id = ?
                ORDER BY pd.id DESC
                """;

        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new ProductDiscountDto(
                    rs.getLong("id"),
                    rs.getLong("promotion_program_id"),
                    rs.getLong("product_id"),
                    rs.getString("product_name"),
                    rs.getString("image_url"),
                    rs.getString("unit"),
                    rs.getBigDecimal("selling_price"),
                    rs.getBigDecimal("discount_percent"),
                    rs.getBigDecimal("discounted_price"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null
            );
        }, programId);
    }

    // Kiểm tra sản phẩm đã có mức giảm trong cùng chương trình.
    public boolean existsProductDiscount(Long programId, Long productId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.product_discounts WHERE promotion_program_id = ? AND product_id = ?",
                Integer.class,
                programId,
                productId
        );
        return count != null && count > 0;
    }

    // Gắn mức giảm theo sản phẩm với chương trình.
    public Long insertProductDiscount(Long programId, CreateProductDiscountRequest req, LocalDateTime defaultStart, LocalDateTime defaultEnd) {
        LocalDateTime start = req.startDate() != null ? req.startDate() : defaultStart;
        LocalDateTime end = req.endDate() != null ? req.endDate() : defaultEnd;

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.product_discounts (promotion_program_id, product_id, discount_percent, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
                    new String[]{"id"}
            );
            ps.setLong(1, programId);
            ps.setLong(2, req.productId());
            ps.setBigDecimal(3, req.discountPercent());
            ps.setTimestamp(4, Timestamp.valueOf(start));
            ps.setTimestamp(5, Timestamp.valueOf(end));
            return ps;
        }, keyHolder);

        return extractId(keyHolder);
    }

    // Xóa một cấu hình giảm theo sản phẩm.
    public void deleteProductDiscount(Long discountId) {
        jdbcTemplate.update("DELETE FROM public.product_discounts WHERE id = ?", discountId);
    }

    // -------------------------------------------------------------
    // Order Discounts
    // -------------------------------------------------------------
    public List<OrderDiscountDto> findOrderDiscountsByProgramId(Long programId) {
        String sql = """
                SELECT od.id, od.promotion_program_id, od.minimum_amount, od.discount_percent,
                       od.start_date, od.end_date
                FROM public.order_discounts od
                WHERE od.promotion_program_id = ?
                ORDER BY od.minimum_amount ASC
                """;

        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new OrderDiscountDto(
                    rs.getLong("id"),
                    rs.getLong("promotion_program_id"),
                    rs.getBigDecimal("minimum_amount"),
                    rs.getBigDecimal("discount_percent"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null
            );
        }, programId);
    }

    // Thêm điều kiện giảm theo giá trị đơn.
    public Long insertOrderDiscount(Long programId, CreateOrderDiscountRequest req, LocalDateTime defaultStart, LocalDateTime defaultEnd) {
        LocalDateTime start = req.startDate() != null ? req.startDate() : defaultStart;
        LocalDateTime end = req.endDate() != null ? req.endDate() : defaultEnd;

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.order_discounts (promotion_program_id, minimum_amount, discount_percent, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
                    new String[]{"id"}
            );
            ps.setLong(1, programId);
            ps.setBigDecimal(2, req.minimumAmount());
            ps.setBigDecimal(3, req.discountPercent());
            ps.setTimestamp(4, Timestamp.valueOf(start));
            ps.setTimestamp(5, Timestamp.valueOf(end));
            return ps;
        }, keyHolder);

        return extractId(keyHolder);
    }

    // Xóa một cấu hình giảm theo đơn.
    public void deleteOrderDiscount(Long discountId) {
        jdbcTemplate.update("DELETE FROM public.order_discounts WHERE id = ?", discountId);
    }

    // -------------------------------------------------------------
    // Vouchers
    // -------------------------------------------------------------
    public List<VoucherDto> findVouchersByProgramId(Long programId) {
        String sql = """
                SELECT v.id, v.promotion_program_id, pp.name AS program_name, v.code,
                       v.discount_percent, v.minimum_amount, v.maximum_discount, v.voucher_type, v.product_id, v.customer_tier,
                       v.quantity, v.used_quantity, (v.quantity - v.used_quantity) AS remaining_quantity,
                       v.start_date, v.end_date, v.status, v.is_deleted,
                       (SELECT COUNT(*) FROM public.orders o WHERE o.voucher_id = v.id) AS orders_count,
                       (v.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                        OR pp.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)) AS is_expired
                FROM public.vouchers v
                JOIN public.promotion_programs pp ON pp.id = v.promotion_program_id
                WHERE v.promotion_program_id = ?
                ORDER BY v.id DESC
                """;

        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new VoucherDto(
                    rs.getLong("id"),
                    rs.getLong("promotion_program_id"),
                    rs.getString("program_name"),
                    rs.getString("code"),
                    rs.getBigDecimal("discount_percent"),
                    rs.getBigDecimal("minimum_amount"),
                    rs.getBigDecimal("maximum_discount"),
                    rs.getInt("quantity"),
                    rs.getInt("used_quantity"),
                    rs.getInt("remaining_quantity"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null,
                    rs.getString("status"),
                    rs.getBoolean("is_expired"),
                    rs.getString("voucher_type"),
                    rs.getObject("product_id", Long.class),
                    rs.getBoolean("is_deleted"), rs.getInt("orders_count"), rs.getString("customer_tier")
            );
        }, programId);
    }

    // Lấy danh sách voucher kèm thông tin chương trình để quản trị.
    public List<VoucherDto> findAllVouchers(String search, String status) {
        StringBuilder sql = new StringBuilder("""
                SELECT v.id, v.promotion_program_id, pp.name AS program_name, v.code,
                       v.discount_percent, v.minimum_amount, v.maximum_discount, v.voucher_type, v.product_id, v.customer_tier,
                       v.quantity, v.used_quantity, (v.quantity - v.used_quantity) AS remaining_quantity,
                       v.start_date, v.end_date, v.status, v.is_deleted,
                       (SELECT COUNT(*) FROM public.orders o WHERE o.voucher_id = v.id) AS orders_count,
                       (v.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                        OR pp.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)) AS is_expired
                FROM public.vouchers v
                JOIN public.promotion_programs pp ON pp.id = v.promotion_program_id
                WHERE 1=1
                """);

        List<Object> params = new ArrayList<>();
        if (search != null && !search.trim().isEmpty()) {
            sql.append(" AND (LOWER(v.code) LIKE LOWER(?) OR LOWER(pp.name) LIKE LOWER(?))");
            String p = "%" + search.trim() + "%";
            params.add(p);
            params.add(p);
        }

        if (status != null && !status.trim().isEmpty() && !"ALL".equalsIgnoreCase(status)) {
            String normalizedStatus = status.trim().toUpperCase();
            String vnNow = "CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)";
            if ("ARCHIVED".equals(normalizedStatus)) {
                sql.append(" AND v.is_deleted = TRUE");
            } else if ("EXHAUSTED".equals(normalizedStatus)) {
                sql.append(" AND v.is_deleted = FALSE AND v.quantity > 0 AND v.used_quantity >= v.quantity");
            } else if ("EXPIRED".equals(normalizedStatus)) {
                sql.append(" AND v.is_deleted = FALSE AND v.used_quantity < v.quantity AND (v.end_date < " + vnNow + " OR pp.end_date < " + vnNow + ")");
            } else {
                sql.append(" AND v.is_deleted = FALSE AND v.used_quantity < v.quantity AND v.end_date >= " + vnNow + " AND pp.end_date >= " + vnNow + " AND v.status = ?");
                params.add(normalizedStatus);
            }
        }

        sql.append(" ORDER BY v.id DESC");

        return jdbcTemplate.query(sql.toString(), (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new VoucherDto(
                    rs.getLong("id"),
                    rs.getLong("promotion_program_id"),
                    rs.getString("program_name"),
                    rs.getString("code"),
                    rs.getBigDecimal("discount_percent"),
                    rs.getBigDecimal("minimum_amount"),
                    rs.getBigDecimal("maximum_discount"),
                    rs.getInt("quantity"),
                    rs.getInt("used_quantity"),
                    rs.getInt("remaining_quantity"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null,
                    rs.getString("status"),
                    rs.getBoolean("is_expired"),
                    rs.getString("voucher_type"),
                    rs.getObject("product_id", Long.class),
                    rs.getBoolean("is_deleted"), rs.getInt("orders_count"), rs.getString("customer_tier")
            );
        }, params.toArray());
    }

    // Kiểm tra mã voucher đã tồn tại trước khi thêm.
    public boolean existsVoucherCode(String code) {
        if (code == null || code.trim().isEmpty()) return false;
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.vouchers WHERE UPPER(code) = UPPER(?)",
                Integer.class,
                code.trim()
        );
        return count != null && count > 0;
    }

    // Kiểm tra trùng mã ngoài voucher đang sửa.
    public boolean existsVoucherCodeExcludingId(String code, Long id) {
        if (code == null || code.trim().isEmpty()) return false;
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.vouchers WHERE UPPER(code) = UPPER(?) AND id != ?",
                Integer.class,
                code.trim(),
                id
        );
        return count != null && count > 0;
    }

    // Kiểm tra có voucher ứng với ID.
    public boolean existsVoucherById(Long id) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.vouchers WHERE id = ?",
                Integer.class,
                id
        );
        return count != null && count > 0;
    }

    // Đọc thông tin và trạng thái voucher để kiểm tra nghiệp vụ.
    public VoucherDto findVoucherById(Long id) {
        String sql = """
                SELECT v.id, v.promotion_program_id, pp.name AS program_name, v.code,
                       v.discount_percent, v.minimum_amount, v.maximum_discount, v.voucher_type, v.product_id, v.customer_tier,
                       v.quantity, v.used_quantity, (v.quantity - v.used_quantity) AS remaining_quantity,
                       v.start_date, v.end_date, v.status, v.is_deleted,
                       (SELECT COUNT(*) FROM public.orders o WHERE o.voucher_id = v.id) AS orders_count,
                       (v.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                        OR pp.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)) AS is_expired
                FROM public.vouchers v
                JOIN public.promotion_programs pp ON pp.id = v.promotion_program_id
                WHERE v.id = ?
                """;

        List<VoucherDto> list = jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp startTs = rs.getTimestamp("start_date");
            Timestamp endTs = rs.getTimestamp("end_date");
            return new VoucherDto(
                    rs.getLong("id"),
                    rs.getLong("promotion_program_id"),
                    rs.getString("program_name"),
                    rs.getString("code"),
                    rs.getBigDecimal("discount_percent"),
                    rs.getBigDecimal("minimum_amount"),
                    rs.getBigDecimal("maximum_discount"),
                    rs.getInt("quantity"),
                    rs.getInt("used_quantity"),
                    rs.getInt("remaining_quantity"),
                    startTs != null ? startTs.toLocalDateTime() : null,
                    endTs != null ? endTs.toLocalDateTime() : null,
                    rs.getString("status"),
                    rs.getBoolean("is_expired"),
                    rs.getString("voucher_type"),
                    rs.getObject("product_id", Long.class),
                    rs.getBoolean("is_deleted"), rs.getInt("orders_count"), rs.getString("customer_tier")
            );
        }, id);

        return list.isEmpty() ? null : list.get(0);
    }

    // Ghi cấu hình voucher và lấy ID vừa tạo.
    public Long insertVoucher(Long programId, CreateVoucherRequest req, LocalDateTime defaultStart, LocalDateTime defaultEnd) {
        LocalDateTime start = req.startDate() != null ? req.startDate() : defaultStart;
        LocalDateTime end = req.endDate() != null ? req.endDate() : defaultEnd;
        String status = "INACTIVE";
        BigDecimal minAmt = "VIP".equals(req.voucherType()) ? BigDecimal.ZERO
                : (req.minimumAmount() != null ? req.minimumAmount() : BigDecimal.ZERO);

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement("""
                    INSERT INTO public.vouchers (
                        promotion_program_id, code, discount_percent, minimum_amount,
                        maximum_discount, quantity, used_quantity, start_date, end_date, status, voucher_type, product_id, customer_tier
                    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
                    """, new String[]{"id"});
            ps.setLong(1, programId);
            ps.setString(2, req.code().trim().toUpperCase());
            ps.setBigDecimal(3, req.discountPercent());
            ps.setBigDecimal(4, minAmt);
            if (req.maximumDiscount() != null) {
                ps.setBigDecimal(5, req.maximumDiscount());
            } else {
                ps.setNull(5, java.sql.Types.NUMERIC);
            }
            ps.setInt(6, req.quantity());
            ps.setTimestamp(7, Timestamp.valueOf(start));
            ps.setTimestamp(8, Timestamp.valueOf(end));
            ps.setString(9, status);
            ps.setString(10, req.voucherType());
            ps.setObject(11, req.productId(), java.sql.Types.BIGINT);
            ps.setString(12, req.customerTier());
            return ps;
        }, keyHolder);

        return extractId(keyHolder);
    }

    // Khóa dòng chương trình trước thao tác cập nhật liên quan.
    public void lockProgram(Long id) {
        jdbcTemplate.queryForList("SELECT id FROM public.promotion_programs WHERE id = ? FOR UPDATE", Long.class, id);
    }

    // Khóa dòng voucher để cập nhật đồng thời không làm sai cấu hình và lượt dùng.
    public void lockVoucher(Long id) {
        jdbcTemplate.queryForList("SELECT id FROM public.vouchers WHERE id = ? FOR UPDATE", Long.class, id);
    }

    // Ghi cấu hình mới vào voucher hiện tại.
    public void updateVoucher(Long id, CreateVoucherRequest req, LocalDateTime start, LocalDateTime end) {
        BigDecimal minAmt = "VIP".equals(req.voucherType()) ? BigDecimal.ZERO
                : (req.minimumAmount() == null ? BigDecimal.ZERO : req.minimumAmount());
        jdbcTemplate.update("""
                UPDATE public.vouchers SET code = ?, discount_percent = ?, minimum_amount = ?,
                    maximum_discount = ?, quantity = ?, start_date = ?, end_date = ?, status = ?, customer_tier = ?
                WHERE id = ? AND is_deleted = FALSE
                """, req.code().trim().toUpperCase(), req.discountPercent(),
                minAmt, req.maximumDiscount(),
                req.quantity(), start, end, "INACTIVE", req.customerTier(), id);
    }

    // Tra các đơn liên kết để hiển thị lịch sử dùng voucher.
    public List<Map<String, Object>> findVoucherOrders(Long id) {
        return jdbcTemplate.queryForList("SELECT id, order_date, status, total_amount, discount_amount FROM public.orders WHERE voucher_id = ? ORDER BY id DESC", id);
    }

    // Ghi trạng thái mới của voucher theo ID.
    public void updateVoucherStatus(Long voucherId, String status) {
        String validStatus = status != null ? status.trim().toUpperCase() : "ACTIVE";
        jdbcTemplate.update("UPDATE public.vouchers SET status = ? WHERE id = ?", validStatus, voucherId);
    }

    // Đếm các đơn liên kết để quyết định cách xử lý xóa.
    public int countOrdersUsingVoucher(Long voucherId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.orders WHERE voucher_id = ?",
                Integer.class,
                voucherId
        );
        return count != null ? count : 0;
    }

    // Chỉ xóa hẳn nếu voucher đủ điều kiện và chưa bị tham chiếu.
    public int deleteUnusedVoucher(Long voucherId) {
        return jdbcTemplate.update("""
                DELETE FROM public.vouchers WHERE id = ? AND used_quantity = 0
                  AND NOT EXISTS (SELECT 1 FROM public.orders WHERE voucher_id = ?)
                """, voucherId, voucherId);
    }

    // Đánh dấu xóa để giữ lịch sử cho voucher cần lưu tham chiếu.
    public void deleteVoucher(Long voucherId) {
        jdbcTemplate.update("UPDATE public.vouchers SET status = 'INACTIVE', is_deleted = TRUE WHERE id = ?", voucherId);
    }
}
