package furniture.repository;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.util.List;
import java.util.Map;

import furniture.model.CustomerTierProgress;
import furniture.model.CustomerTier;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import jakarta.annotation.PostConstruct;

// SQL kiểm tra hiệu lực mã và tính tiến độ hạng thành viên.
@Repository
public class VoucherRepository {

    private final JdbcTemplate jdbcTemplate;

    public VoucherRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // Kiểm tra các mã mẫu và bổ sung những mã chưa có khi backend khởi động.
    @PostConstruct
    public void initDefaultVouchers() {
        try {
            // 1. Kiểm tra voucher FUNI500K / NEP500K (Giảm 500k cho đơn từ 5 triệu)
            Integer count500k = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM public.vouchers WHERE UPPER(code) IN ('FUNI500K', 'NEP500K')", Integer.class);
            if (count500k == null || count500k == 0) {
                Long progId = jdbcTemplate.queryForObject(
                        "INSERT INTO public.promotion_programs (name, description, start_date, end_date, status) " +
                        "VALUES ('Ưu đãi Đơn hàng lớn FuniStore', 'Giảm ngay 500.000₫ cho đơn hàng từ 5.000.000₫', '2026-01-01 00:00:00', '2026-12-31 23:59:59', 'ACTIVE') " +
                        "RETURNING id", Long.class);

                if (progId != null) {
                    jdbcTemplate.update(
                            "INSERT INTO public.vouchers (promotion_program_id, code, discount_percent, minimum_amount, maximum_discount, quantity, used_quantity, start_date, end_date, status) " +
                            "VALUES (?, 'FUNI500K', 10, 5000000, 500000, 200, 0, '2026-01-01 00:00:00', '2026-12-31 23:59:59', 'ACTIVE')",
                            progId);
                }
            }

            // 2. Kiểm tra voucher THANG10 (Voucher cửa hàng trong tháng)
            Integer countThang10 = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM public.vouchers WHERE UPPER(code) = 'THANG10'", Integer.class);
            if (countThang10 == null || countThang10 == 0) {
                Long progId = jdbcTemplate.queryForObject(
                        "INSERT INTO public.promotion_programs (name, description, start_date, end_date, status) " +
                        "VALUES ('Voucher Cửa Hàng Tháng 10', 'Voucher độc quyền tháng 10 của cửa hàng - Giảm 250.000₫ cho đơn từ 3.000.000₫ (Chờ Admin duyệt)', '2026-10-01 00:00:00', '2026-10-31 23:59:59', 'DRAFT') " +
                        "RETURNING id", Long.class);

                if (progId != null) {
                    jdbcTemplate.update(
                            "INSERT INTO public.vouchers (promotion_program_id, code, discount_percent, minimum_amount, maximum_discount, quantity, used_quantity, start_date, end_date, status) " +
                            "VALUES (?, 'THANG10', 8, 3000000, 250000, 100, 0, '2026-10-01 00:00:00', '2026-10-31 23:59:59', 'ACTIVE')",
                            progId);
                }
            }
        } catch (Exception ex) {
            System.err.println("Notice: initDefaultVouchers exception: " + ex.getMessage());
        }
    }

    // Lấy voucher thỏa điều kiện hiệu lực và còn lượt.
    public List<Map<String, Object>> findActiveVouchers() {
        String sql = """
                SELECT v.id, v.code, v.voucher_type, v.product_id, v.customer_tier, v.discount_percent, v.minimum_amount, v.maximum_discount,
                       v.quantity, v.used_quantity, (v.quantity - v.used_quantity) AS remaining_quantity,
                       to_char(v.start_date, 'YYYY-MM-DD HH24:MI:SS') AS start_date,
                       to_char(v.end_date, 'YYYY-MM-DD HH24:MI:SS') AS end_date,
                       v.status AS voucher_status, v.is_deleted,
                       pp.id AS program_id, pp.name AS program_name, pp.description AS program_description,
                       pp.status AS program_status
                FROM public.vouchers v
                JOIN public.promotion_programs pp ON pp.id = v.promotion_program_id
                WHERE v.is_deleted = FALSE AND v.status = 'ACTIVE' AND pp.status = 'ACTIVE'
                  AND v.start_date <= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                  AND v.end_date >= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                  AND pp.start_date <= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                  AND pp.end_date >= CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)
                  AND v.quantity > v.used_quantity
                ORDER BY v.minimum_amount ASC, v.id DESC
                """;
        return jdbcTemplate.queryForList(sql);
    }

    // Đọc danh sách mã và chương trình cho luồng quản trị voucher.
    public List<Map<String, Object>> findAllVouchersForAdmin() {
        String sql = """
                SELECT v.id, v.code, v.voucher_type, v.product_id, v.customer_tier, v.discount_percent, v.minimum_amount, v.maximum_discount,
                       v.quantity, v.used_quantity, (v.quantity - v.used_quantity) AS remaining_quantity,
                       to_char(v.start_date, 'YYYY-MM-DD HH24:MI:SS') AS start_date,
                       to_char(v.end_date, 'YYYY-MM-DD HH24:MI:SS') AS end_date,
                       v.status AS voucher_status, v.is_deleted,
                       pp.id AS program_id, pp.name AS program_name, pp.description AS program_description,
                       pp.status AS program_status,
                       CASE
                         WHEN v.is_deleted = TRUE THEN 'ARCHIVED'
                         WHEN pp.status = 'DRAFT' THEN 'PENDING_APPROVAL'
                         WHEN v.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) OR pp.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) THEN 'EXPIRED'
                         WHEN v.used_quantity >= v.quantity THEN 'EXHAUSTED'
                         WHEN pp.status = 'ACTIVE' AND v.status = 'ACTIVE'
                           AND (v.start_date > CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) OR pp.start_date > CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)) THEN 'SCHEDULED'
                         WHEN pp.status = 'ACTIVE' AND v.status = 'ACTIVE' AND v.quantity > v.used_quantity THEN 'ACTIVE'
                         ELSE 'INACTIVE'
                       END AS approval_state
                FROM public.vouchers v
                JOIN public.promotion_programs pp ON pp.id = v.promotion_program_id
                ORDER BY (CASE WHEN pp.status = 'DRAFT' THEN 0 ELSE 1 END), v.id DESC
                """;
        return jdbcTemplate.queryForList(sql);
    }

    // Cập nhật chương trình liên kết khi duyệt voucher.
    public int approveProgramByVoucherId(Long voucherId) {
        return jdbcTemplate.update("""
                UPDATE public.promotion_programs
                SET status = 'ACTIVE'
                WHERE id = (SELECT promotion_program_id FROM public.vouchers WHERE id = ? AND is_deleted = FALSE)
                """, voucherId);
    }

    // Đổi trạng thái của voucher sau khi được duyệt.
    public int approveVoucher(Long voucherId) {
        return jdbcTemplate.update("""
                UPDATE public.vouchers
                SET status = 'ACTIVE'
                WHERE id = ? AND is_deleted = FALSE
                """, voucherId);
    }

    // Cập nhật chương trình liên kết khi từ chối voucher.
    public int rejectProgramByVoucherId(Long voucherId) {
        return jdbcTemplate.update("""
                UPDATE public.promotion_programs
                SET status = 'INACTIVE'
                WHERE id = (SELECT promotion_program_id FROM public.vouchers WHERE id = ? AND is_deleted = FALSE)
                """, voucherId);
    }

    // Đổi trạng thái của voucher sau khi bị từ chối.
    public int rejectVoucher(Long voucherId) {
        return jdbcTemplate.update("""
                UPDATE public.vouchers
                SET status = 'INACTIVE'
                WHERE id = ?
                """, voucherId);
    }

    // Đếm bản ghi có cùng mã để kiểm tra trùng.
    public int countByCode(String code) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM public.vouchers WHERE UPPER(code) = UPPER(?)", Integer.class, code);
        return count != null ? count : 0;
    }

    // Tạo bản ghi chương trình cần gắn với voucher.
    public Long insertProgram(String name, String description, String startDate, String endDate, String status) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO public.promotion_programs (name, description, start_date, end_date, status) " +
                    "VALUES (?, ?, ?::timestamp, ?::timestamp, ?) RETURNING id",
                    new String[] { "id" });
            ps.setString(1, name);
            ps.setString(2, description);
            ps.setString(3, startDate);
            ps.setString(4, endDate);
            ps.setString(5, status);
            return ps;
        }, keyHolder);

        Number num = keyHolder.getKey();
        return num != null ? num.longValue() : null;
    }

    // Lưu mã voucher và các điều kiện áp dụng.
    public void insertVoucher(Long progId, String code, BigDecimal discountPercent, BigDecimal minAmt,
                              BigDecimal maxDisc, int quantity, String startDate, String endDate, String customerTier) {
        jdbcTemplate.update(
                "INSERT INTO public.vouchers (promotion_program_id, code, discount_percent, minimum_amount, maximum_discount, quantity, used_quantity, start_date, end_date, status, voucher_type, customer_tier) " +
                "VALUES (?, ?, ?, ?, ?, ?, 0, ?::timestamp, ?::timestamp, 'INACTIVE', 'VIP', ?)",
                progId, code, discountPercent, minAmt, maxDisc, quantity, startDate, endDate, customerTier);
    }

    // Đọc mã và thông tin chương trình cùng lúc để xác thực.
    public List<Map<String, Object>> findVoucherWithProgramByCode(String code) {
        String sql = """
                SELECT v.id, v.code, v.voucher_type, v.product_id, v.customer_tier, v.discount_percent, v.minimum_amount, v.maximum_discount,
                       v.quantity, v.used_quantity,
                       pp.name AS program_name, pp.status AS program_status, v.status AS voucher_status, v.is_deleted,
                       (v.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) OR pp.end_date < CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)) AS is_expired,
                       (v.start_date > CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP) OR pp.start_date > CAST(CURRENT_TIMESTAMP AT TIME ZONE INTERVAL '7' HOUR AS TIMESTAMP)) AS is_not_started
                FROM public.vouchers v
                JOIN public.promotion_programs pp ON pp.id = v.promotion_program_id
                WHERE v.is_deleted = FALSE AND UPPER(v.code) = UPPER(?)
                LIMIT 1
                """;
        return jdbcTemplate.queryForList(sql, code.trim());
    }
    // Lấy giá bán DB dùng khi tính ưu đãi cho một sản phẩm.
    public BigDecimal findProductPrice(Long productId) {
        var prices = jdbcTemplate.queryForList("SELECT selling_price FROM public.products WHERE id = ? AND is_active = TRUE", BigDecimal.class, productId);
        if (prices.isEmpty()) throw new IllegalArgumentException("Sản phẩm không tồn tại hoặc đã ngừng bán");
        return prices.get(0);
    }

    // Kiểm tra hạng khách có đạt VIP_DIAMOND.
    public boolean isVipCustomer(Long customerId) {
        return "VIP_DIAMOND".equals(findCustomerTier(customerId));
    }

    // Lấy hạng từ tiến độ mua hàng của khách.
    public String findCustomerTier(Long customerId) {
        if (customerId == null) return "NEW";
        return findCustomerTierProgress(customerId).tier();
    }

    // Tính mốc hạng từ tổng tiền và số đơn COMPLETED.
    public CustomerTierProgress findCustomerTierProgress(long customerId) {
        return jdbcTemplate.queryForObject("SELECT COALESCE(SUM(total_amount), 0) AS spent, COUNT(*) AS completed FROM public.orders WHERE customer_id = ? AND status = 'COMPLETED'",
                (rs, row) -> {
                    var spent = rs.getBigDecimal("spent");
                    long completed = rs.getLong("completed");
                    var tier = CustomerTier.forSpend(spent);
                    var next = tier.next();
                    return new CustomerTierProgress(tier.name(), spent, completed,
                            next == null ? null : next.name(), next == null ? null : next.minimumSpend());
                }, customerId);
    }

}

